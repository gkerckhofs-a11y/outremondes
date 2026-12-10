import { audit, one, requireThat, rows, type Actor, type Db } from './db'
import { personalAccount, post } from './economy-ledger'
import { accountLegalStatus } from './legal-access'

type Wallet = { total: number; reserved: number; available: number; closed: boolean }
const positive = (n: number) => {
  requireThat(Number.isSafeInteger(n) && n > 0 && n <= 1_000_000, 'aura_montant', 'Indiquez un montant entier positif.')
  return n
}
const reference = (ref: string) => {
  requireThat(ref.length > 0 && ref.length <= 160 && /^[\p{L}\p{N}_:./-]+$/u.test(ref), 'aura_référence', 'Référence incorrecte.')
  return ref
}

export async function auraEnabled(db: Db) {
  return Boolean((await one(db, 'SELECT enabled FROM aura_settings WHERE singleton'))?.enabled)
}

async function activePerson(db: Db, person: string) {
  const found = await one(db, `SELECT p.id,p.account FROM people p JOIN accounts a ON a.id=p.account
    WHERE p.id=$1 AND p.state='actif' AND a.verified AND NOT a.suspended FOR SHARE OF p`, [person])
  requireThat(found, 'aura_personnage', 'Le personnage doit être actif et disponible.')
  requireThat(await accountLegalStatus(db,found.account)==='admis','majorité',
    'Le compte du personnage doit être admissible au jeu en ligne.')
  requireThat(!(await one(db, 'SELECT 1 FROM aura_wallets WHERE person=$1 AND closed_at IS NOT NULL', [person])),
    'aura_clôturée', 'Le Nexus de ce personnage est clos.')
  return found
}

export async function ownAura(db: Db, actor: Actor, person: string) {
  const found = await activePerson(db, person)
  requireThat(found.account === actor.id, 'aura_accès', 'Ce portefeuille appartient à un autre personnage.')
  return found
}

export async function auraBalance(db: Db, actor: Actor, person: string): Promise<Wallet | null> {
  if (!await auraEnabled(db)) return null
  await ownAura(db, actor, person)
  const position = await one(db, `SELECT total,reserved,available FROM eco_positions
    WHERE owner=$1 AND resource='I' AND fief IS NULL`, [personalAccount(person)])
  return { total: Number(position?.total ?? 0), reserved: Number(position?.reserved ?? 0),
    available: Number(position?.available ?? 0), closed: false }
}

export async function auraHistory(db: Db, actor: Actor, person: string) {
  if (!await auraEnabled(db)) return []
  const owner=await one(db, 'SELECT account FROM people WHERE id=$1', [person])
  requireThat(owner?.account===actor.id, 'aura_accès', 'Cet historique appartient à un autre personnage.')
  return rows(db, `SELECT o.id,o.label,o.kind,o.created_at,m.quantity,
    CASE WHEN m.credit=$1 THEN m.quantity ELSE -m.quantity END AS delta
    FROM eco_moves m JOIN eco_operations o ON o.id=m.operation
    WHERE m.resource='I' AND (m.credit=$1 OR m.debit=$1)
    ORDER BY o.created_at DESC,o.id DESC LIMIT 100`, [personalAccount(person)])
}

export async function ownAuraReservations(db: Db, actor: Actor, person: string) {
  if (!await auraEnabled(db)) return []
  await ownAura(db, actor, person)
  return rows(db, `SELECT reference,amount,created_at FROM aura_reservations
    WHERE person=$1 AND state='reserved' ORDER BY created_at DESC,reference LIMIT 100`, [person])
}

// Trusted campaign jobs call this inside transaction. A stable event key is mandatory.
export async function awardAura(db: Db, person: string, units: number, event: string,
  label: string, cycle: number | null = null) {
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  await activePerson(db, person)
  positive(units)
  reference(event)
  const id = 'aura/attribution/' + event
  const prior = await one(db, 'SELECT detail FROM eco_operations WHERE id=$1', [id])
  requireThat(!prior || prior.detail.person === person && prior.detail.units === units && prior.detail.label === label,
    'aura_référence', 'Cet événement a déjà une attribution différente.')
  if (prior) return
  await db.query('INSERT INTO aura_wallets(person) VALUES($1) ON CONFLICT DO NOTHING', [person])
  await post(db, { id, cycle, kind: 'aura-attribution', label, detail: { person, units, label, event, rules: 'V5.1-recette' } },
    [{ asset: 'I', units, from: 'source:aura', to: personalAccount(person) }])
}

export async function awardInitialAura(db: Db, person: string) {
  if (await auraEnabled(db)) await awardAura(db, person, 5, 'personnage/' + person, 'Ouverture du Nexus')
}

export async function awardCycleAura(db: Db, cycle: number) {
  if (!await auraEnabled(db)) return 0
  const eligible = await rows<{ id: string; account: string }>(db, `SELECT p.id,p.account FROM people p JOIN accounts a ON a.id=p.account
    WHERE p.state='actif' AND a.verified AND NOT a.suspended AND
      NOT EXISTS(SELECT 1 FROM aura_wallets w WHERE w.person=p.id AND w.closed_at IS NOT NULL)
    ORDER BY p.id`)
  let count=0
  for (const p of eligible) {
    if(await accountLegalStatus(db,p.account)!=='admis')continue
    await awardAura(db, p.id, 1, 'cycle/' + cycle + '/' + p.id, 'Dotation du cycle', cycle)
    count++
  }
  return count
}

export async function transferAura(db: Db, actor: Actor, from: string, to: string, units: number, event: string) {
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  await ownAura(db, actor, from)
  await activePerson(db, to)
  requireThat(from !== to, 'aura_destinataire', 'Choisissez un autre personnage.')
  positive(units); reference(event)
  const id = 'aura/transfert/' + event
  const prior = await one(db, 'SELECT detail FROM eco_operations WHERE id=$1', [id])
  requireThat(!prior || prior.detail.from === from && prior.detail.to === to && prior.detail.units === units,
    'aura_référence', 'Ce transfert existe avec un autre destinataire ou montant.')
  if (prior) return
  const balance = await auraBalance(db, actor, from)
  requireThat(balance && balance.available >= units, 'aura_insuffisante', 'Aura disponible insuffisante.')
  await db.query('INSERT INTO aura_wallets(person) VALUES($1) ON CONFLICT DO NOTHING', [to])
  await post(db, { id, cycle: null, kind: 'aura-transfert', label: 'Transmission d’Aura', actor: actor.id,
    detail: { from, to, units, rules: 'V5.1-recette' } },
  [{ asset: 'I', units, from: personalAccount(from), to: personalAccount(to) }])
  await audit(db, actor.id, 'aura-transfert', id, `personnage ${from} vers ${to} : ${units} I`)
}

export async function reserveAura(db: Db, actor: Actor, person: string, units: number,
  actionCode: string, event: string) {
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  await ownAura(db, actor, person)
  positive(units); reference(event); reference(actionCode)
  const prior = await one(db, 'SELECT person,amount,action_code,state FROM aura_reservations WHERE reference=$1', [event])
  requireThat(!prior || prior.person === person && prior.amount === units && prior.action_code === actionCode,
    'aura_référence', 'Cette réservation désigne une autre action.')
  if (prior) return prior.state
  const balance = await auraBalance(db, actor, person)
  requireThat(balance && balance.available >= units, 'aura_insuffisante', 'Aura disponible insuffisante.')
  await db.query('INSERT INTO aura_wallets(person) VALUES($1) ON CONFLICT DO NOTHING', [person])
  await db.query('INSERT INTO aura_reservations(reference,person,amount,action_code) VALUES($1,$2,$3,$4)',
    [event, person, units, actionCode])
  await audit(db, actor.id, 'aura-réservation', event, actionCode)
  return 'reserved'
}

export async function resolveAura(db: Db, actor: Actor, person: string, event: string,
  decision: 'committed' | 'released') {
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  await ownAura(db, actor, person)
  const reservation = await one(db, 'SELECT * FROM aura_reservations WHERE reference=$1 AND person=$2', [event, person])
  requireThat(reservation, 'aura_réservation', 'Réservation introuvable.')
  requireThat(reservation.state === 'reserved' || reservation.state === decision,
    'aura_engagée', 'La réservation a déjà été résolue autrement.')
  if (reservation.state === decision) return
  if (decision === 'committed') {
    await post(db, { id: 'aura/engagement/' + event, cycle: null, kind: 'aura-engagement',
      label: 'Engagement d’Aura', actor: actor.id,
      detail: { person, amount: reservation.amount, actionCode: reservation.action_code, rules: 'V5.1-recette' } },
    [{ asset: 'I', units: reservation.amount, from: personalAccount(person), to: 'puits:aura' }])
  }
  await db.query('UPDATE aura_reservations SET state=$2,resolved_at=now() WHERE reference=$1', [event, decision])
  await audit(db, actor.id, 'aura-' + decision, event, reservation.action_code)
}

export async function offerAuraGift(db: Db, actor: Actor, sender: string, recipient: string,
  message: string, amount: number) {
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  await ownAura(db, actor, sender)
  const receiver = await activePerson(db, recipient)
  positive(amount); reference(message)
  const letter = await one(db, 'SELECT author,recipient FROM political_messages WHERE id=$1', [message])
  requireThat(letter?.author === actor.id && letter.recipient === receiver.account,
    'aura_missive', 'Cette missive ne correspond pas au destinataire.')
  await reserveAura(db, actor, sender, amount, 'don-missive', 'missive/' + message)
  await db.query('INSERT INTO aura_gifts(message,sender,recipient,amount) VALUES($1,$2,$3,$4) ON CONFLICT(message) DO NOTHING',
    [message, sender, recipient, amount])
  await audit(db, actor.id, 'aura-don-proposé', message)
}

export async function decideAuraGift(db: Db, actor: Actor, message: string,
  choice: 'accepted' | 'refused' | 'cancelled') {
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  reference(message)
  const gift = await one(db, 'SELECT * FROM aura_gifts WHERE message=$1', [message])
  requireThat(gift, 'aura_missive', 'Don introuvable.')
  const participant = choice === 'cancelled' ? gift.sender : gift.recipient
  await ownAura(db, actor, participant)
  requireThat(gift.state === 'offered' || gift.state === choice,
    'aura_don_résolu', 'Ce don a déjà été résolu.')
  if (gift.state === choice) return
  if (choice === 'accepted') {
    const accessible = await one(db, `SELECT 1 FROM political_messages msg
      JOIN people sender ON sender.id=$2 JOIN people recipient ON recipient.id=$3
      WHERE msg.id=$1 AND NOT msg.hidden AND msg.author=sender.account AND msg.recipient=recipient.account
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
        (b.owner=sender.account AND b.contact=recipient.account) OR
        (b.owner=recipient.account AND b.contact=sender.account))`,
      [message, gift.sender, gift.recipient])
    requireThat(accessible, 'aura_missive', 'Cette missive ne peut plus être acceptée.')
  }
  const ref = 'missive/' + message
  const held = await one(db, 'SELECT * FROM aura_reservations WHERE reference=$1 AND person=$2', [ref, gift.sender])
  requireThat(held?.state === 'reserved' && held.amount === gift.amount,
    'aura_réservation', 'La réserve de cette missive est indisponible.')
  if (choice === 'accepted') {
    await activePerson(db, gift.sender)
    await post(db, { id: 'aura/don/' + message, cycle: null, kind: 'aura-don', label: 'Don d’Aura accepté',
      actor: actor.id, detail: { sender: gift.sender, recipient: gift.recipient, amount: gift.amount,
        message, rules: 'V5.1-recette' } },
    [{ asset: 'I', units: gift.amount, from: personalAccount(gift.sender), to: personalAccount(gift.recipient) }])
  }
  await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1", [ref])
  await db.query('UPDATE aura_gifts SET state=$2,decided_at=now() WHERE message=$1', [message, choice])
  await audit(db, actor.id, 'aura-don-' + choice, message)
}
