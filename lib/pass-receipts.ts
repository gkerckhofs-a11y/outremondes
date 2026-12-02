import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { one, requireThat, type Db } from './db'
import { economyTest } from './economy-ledger'
import { uuid } from './politics'
import { settlePass, settings, boundary } from './pass-mode'

export const kinds = [
  'confirmation',
  'échec',
  'annulation',
  'remboursement',
  'remboursement partiel',
  'contestation',
] as const
export type Movement = {
  event: string
  order: string
  house: string
  kind: (typeof kinds)[number]
  serial: number
  installment: number
  currency: string
  cents: number
}
export function authentic(
  raw: string,
  stamp: string,
  signature: string,
  secret: string,
  now = Date.now()
) {
  if (
    secret.length < 32 ||
    !/^\d{10}$/.test(stamp) ||
    Math.abs(now / 1000 - Number(stamp)) > 300 ||
    !/^\w{64}$/.test(signature)
  )
    return false
  const expected = createHmac('sha256', secret)
    .update(stamp + '.' + raw)
    .digest()
  const given = Buffer.from(signature, 'hex')
  return given.length === expected.length && timingSafeEqual(expected, given)
}
export function validate(x: unknown): asserts x is Movement {
  const e = x as Movement | undefined
  requireThat(
    e &&
      typeof e === 'object' &&
      typeof e.event === 'string' &&
      uuid(e.event) &&
      typeof e.order === 'string' &&
      uuid(e.order) &&
      typeof e.house === 'string' &&
      e.house.length <= 100 &&
      typeof e.currency === 'string' &&
      e.currency.length <= 10 &&
      kinds.includes(e.kind) &&
      [e.serial, e.installment].every((n) => Number.isSafeInteger(n) && n >= 1 && n <= 10000) &&
      Number.isSafeInteger(e.cents) &&
      e.cents >= 0 &&
      e.cents <= 1000000,
    'avis',
    'Avis d’essai invalide.'
  )
}
export async function receive(db: Db, e: Movement) {
  requireThat(await economyTest(db), 'essai', 'Campagne d’essai requise.')
  validate(e)
  const digest = createHash('sha256')
    .update(JSON.stringify([e.order, e.house, e.kind, e.serial, e.installment, e.currency, e.cents]))
    .digest('hex')
  const seen = await one(db, 'SELECT digest,outcome FROM pass_receipts WHERE event_id=$1', [e.event])
  if (seen && seen.digest !== digest) {
    await db.query(
      'INSERT INTO pass_receipt_conflicts(event_id,digest) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [e.event, digest]
    )
    return 'référence contradictoire'
  }
  if (seen && seen.outcome !== 'séquence manquante') return seen.outcome as string
  await settlePass(db)
  const order = await one(db, 'SELECT * FROM pass_orders WHERE id=$1 FOR UPDATE', [e.order])
  async function apply(): Promise<string> {
    if (!order || order.house !== e.house || order.currency !== e.currency) return 'référence à vérifier'
    const valueOK =
      e.kind === 'remboursement partiel' ? e.cents > 0 && e.cents < order.cents : e.cents === order.cents
    if (!valueOK) return 'montant à vérifier'
    if (e.serial <= order.seq) return 'avis antérieur'
    if (e.serial !== order.seq + 1) return 'séquence manquante'
    const period = await one(db, 'SELECT * FROM pass_periods WHERE subscription=$1 AND installment=$2', [
      e.order,
      e.installment,
    ])
    if (e.kind === 'confirmation') {
      if (period) {
        await db.query('UPDATE pass_orders SET seq=$2 WHERE id=$1', [e.order, e.serial])
        return 'période déjà traitée'
      }
      if (!['en attente', 'actif'].includes(order.state) || !(await settings(db))?.sales)
        return 'confirmation à vérifier'
      const latest = await one(db, 'SELECT max(installment) n FROM pass_periods WHERE subscription=$1', [
        e.order,
      ])
      if (e.installment !== (latest?.n || 0) + 1) return 'échéance à vérifier'
      const start = await boundary(db, order.anchor, e.installment - 1),
        end = await boundary(db, order.anchor, e.installment)
      const date = await one(
        db,
        'SELECT now() t, EXISTS(SELECT FROM eco_cycles WHERE number >= $1) opened',
        [order.target_cycle]
      )
      if (
        (e.installment === 1 && (date!.opened || date!.t >= start)) ||
        date!.t >= end ||
        (e.installment > 1 && date!.t < start)
      )
        return 'date à vérifier'
      if (
        await one(
          db,
          'SELECT 1 FROM pass_periods WHERE house=$1 AND revoked IS NULL AND starts<$3 AND ends>$2',
          [order.house, start, end]
        )
      )
        return 'période déjà couverte'
      await db.query(
        'INSERT INTO pass_periods(house,subscription,installment,starts,ends) VALUES($1,$2,$3,$4,$5)',
        [e.house, e.order, e.installment, start, end]
      )
      await db.query("UPDATE pass_orders SET state='actif' WHERE id=$1", [e.order])
    } else if (e.kind === 'remboursement') {
      if (!period || period.revoked) return 'remboursement à vérifier'
      await db.query('UPDATE pass_periods SET revoked=now() WHERE id=$1', [period.id])
      await db.query(
        "UPDATE pass_orders SET state='arrêté',cancelled=coalesce(cancelled,now()),stop_reason='Remboursement intégral confirmé' WHERE id=$1",
        [e.order]
      )
    } else if (e.kind === 'échec' || e.kind === 'annulation') {
      if (e.kind === 'échec') {
        const latest = await one(
          db,
          'SELECT coalesce(max(installment),0)+1 n FROM pass_periods WHERE subscription=$1',
          [e.order]
        )
        if (period || e.installment !== latest!.n) return 'échéance à vérifier'
      }
      await db.query(
        "UPDATE pass_orders SET state='arrêté',cancelled=coalesce(cancelled,now()),stop_reason=$2 WHERE id=$1",
        [e.order, e.kind === 'échec' ? 'Échec de l’échéance simulée' : 'Annulation confirmée']
      )
    } else if (!period) return 'échéance à vérifier'
    await db.query('UPDATE pass_orders SET seq=$2 WHERE id=$1', [e.order, e.serial])
    return ['remboursement partiel', 'contestation'].includes(e.kind) ? 'suivi financier' : 'rapproché'
  }
  const outcome = await apply()
  await db.query(
    `INSERT INTO pass_receipts(event_id,subscription,digest,serial,kind,outcome,house_ref,currency,cents,installment)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(event_id) DO UPDATE SET outcome=excluded.outcome`,
    [e.event, e.order, digest, e.serial, e.kind, outcome, e.house, e.currency, e.cents, e.installment]
  )
  return outcome
}
