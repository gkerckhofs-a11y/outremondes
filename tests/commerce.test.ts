import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHmac } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { forecast } from '../lib/economy-cycle'
import { migrate } from '../lib/setup'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { commerce, commercialStaff } from '../lib/pass-actions'
import { receive, authentic, type Movement } from '../lib/pass-receipts'
import {
  boundary,
  conditions,
  projectModes,
  quotation,
  settlePass,
  versionOffre,
} from '../lib/pass-mode'
import { snapshot, restore } from '../lib/backup'
import { amber, opal, landFixture, makeFixtureActor, publishStep } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'
let cl: Awaited<ReturnType<typeof startCluster>>,
  f: Awaited<ReturnType<typeof landFixture>>,
  finance: Actor,
  payer: Actor,
  order: string
const decision = randomUUID()
const command = (a: Actor, op: string, fields: Fields = {}) =>
  transaction((db) => commerce(db, a, { operation: op, id: randomUUID(), ...fields }))
const admin = (a: Actor, op: string, fields: Fields = {}) =>
  transaction((db) =>
    commercialStaff(db, a, { operation: op, id: randomUUID(), motif: 'Scénario de recette', ...fields })
  )
const get = (sql: string, p: unknown[] = []) => one(pool(), sql, p)
const take = (e: Movement) => transaction((db) => receive(db, e))
const msg = (fields: Partial<Movement> = {}): Movement => ({
  event: randomUUID(),
  order,
  house: amber,
  kind: 'confirmation',
  serial: 1,
  installment: 1,
  currency: 'EUR',
  cents: 900,
  ...fields,
})
const count = async (table: string) => (await get('SELECT count(*)::int n FROM ' + table))!.n
const query = async () => {
  const q = (await quotation(pool(), amber))!
  return {
    maison: amber,
    decision,
    offre: versionOffre,
    conditions,
    montant: '900',
    devise: 'EUR',
    accord: 'oui',
    debut: q.start.toISOString(),
    fin: q.end.toISOString(),
    cycle: String(q.cycle),
  }
}
before(async () => {
  cl = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cl.url })
  await migrate()
  f = await landFixture()
  finance = { ...f.other, elevated: true }
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'finance')", [finance.id])
  await admin(finance, 'ventes', { choix: 'ouvrir' })
  const opened = await publishStep(f.staff, 1, 'ouvrir')
  assert.equal((await transaction((db) => forecast(db, 1, 'ouvrir'))).hash, opened.hash)
})
after(async () => {
  await closeTestPool(pool())
  await cl.stop()
})
test('M08–10 · électorat fixé, scrutin de trois jours, abstention et quorum, aucun engagement financier', async () => {
  await assert.rejects(command(f.member, 'proposer', { mode: 'Expansion' }))
  await command(f.lord, 'proposer', { id: decision, mode: 'Expansion' })
  assert.equal(
    (await get('SELECT extract(epoch FROM closes-proposed) seconds FROM pass_decisions WHERE id=$1', [
      decision,
    ]))!.seconds,
    '259200.000000'
  )
  const late = await makeFixtureActor(amber, 'Arrivée après convocation')
  await assert.rejects(command(late, 'voter', { id: decision, choix: 'pour' }))
  for (const [a, choix] of [
    [f.lord, 'pour'],
    [f.member, 'abstention'],
  ] as const)
    await command(a, 'voter', { id: decision, choix })
  assert.equal(await count('pass_orders'), 0)
  await pool().query("UPDATE pass_decisions SET closes=now()-interval '1 second' WHERE id=$1", [
    decision,
  ])
  await transaction(settlePass)
  assert.equal(
    (await get('SELECT result FROM pass_decisions WHERE id=$1', [decision]))!.result,
    'adopté'
  )
  assert.equal(
    (await get('SELECT mode FROM eco_modes WHERE cycle=1 AND house=$1', [amber]))!.mode,
    'Conservation'
  )
})
test('M09–17, M45 · devis serveur, consentement et concurrence de deux payeurs, aucun droit au retour navigateur', async () => {
  const quote = await query()
  for (const fields of [
    { montant: '90' },
    { devise: 'USD' },
    { maison: opal },
    { conditions: 'autre' },
    { accord: '' },
    { debut: new Date().toISOString() },
    { payeur: f.lord.id },
  ] as Fields[])
    await assert.rejects(command(f.member, 'souscrire', { ...quote, ...fields }))
  const race = await Promise.allSettled([f.member, f.officer].map((a) => command(a, 'souscrire', quote)))
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1)
  const o = (await get('SELECT * FROM pass_orders'))!
  order = o.id
  payer = o.payer === f.member.id ? f.member : f.officer
  await command(payer, 'souscrire', { ...quote, id: order })
  assert.equal(await count('pass_orders'), 1)
  assert.equal(await count('pass_periods'), 0)
  assert.equal(o.target_cycle, 2)
})
test('M34–36, M43, M73 · signature, fenêtre, avis incohérents, environnement et mandats indépendants', async () => {
  const stamp = String(Math.floor(Date.now() / 1000)),
    secret = 'x'.repeat(32),
    raw = JSON.stringify(msg()),
    signature = createHmac('sha256', secret)
      .update(stamp + '.' + raw)
      .digest('hex')
  assert.ok(authentic(raw, stamp, signature, secret))
  assert.ok(!authentic(raw + ' ', stamp, signature, secret))
  assert.ok(!authentic(raw, stamp, signature, secret, Date.now() + 310000))
  for (const data of [{ house: opal }, { currency: 'USD' }, { cents: 99 }, { order: randomUUID() }])
    assert.match(await take(msg(data)), /vérifier/)
  await assert.rejects(admin(f.staff, 'ventes', { choix: 'suspendre' }))
  await assert.rejects(admin({ ...finance, elevated: false }, 'ventes', { choix: 'suspendre' }))
  process.env.CAMPAIGN_KIND = 'production'
  try {
    await assert.rejects(take(msg()))
  } finally {
    process.env.CAMPAIGN_KIND = 'test'
  }
  assert.equal(await count('pass_periods'), 0)
})
test('M14, M34–39 · rapprochement, rejouabilité et avis dans le désordre, aucune double période', async () => {
  const first = msg(),
    next = msg({ serial: 2, kind: 'contestation' })
  assert.equal(await take(next), 'séquence manquante')
  assert.equal(await take(first), 'rapproché')
  assert.equal(await take(first), 'rapproché')
  assert.equal(await take({ ...first, cents: 1 }), 'référence contradictoire')
  await admin(finance, 'rejouer', { id: next.event })
  assert.equal(await take(next), 'suivi financier')
  assert.equal(await take(msg({ serial: 3 })), 'période déjà traitée')
  assert.equal(await count('pass_periods'), 1)
  assert.equal((await get('SELECT seq FROM pass_orders WHERE id=$1', [order]))!.seq, 3)
})
test('M19–21, M69 · quatre ouvertures et un seul mois civil, bornes exclusives, aucune facturation à l’ouverture', async () => {
  const db = pool(),
    jan = new Date('2027-01-01T10:00:00Z'),
    feb = await boundary(db, jan, 1)
  assert.equal(feb.toISOString(), '2027-02-01T10:00:00.000Z')
  assert.equal(
    (await boundary(db, new Date('2028-01-31T12:00:00Z'), 1)).toISOString(),
    '2028-02-29T12:00:00.000Z'
  )
  assert.equal(
    (await boundary(db, new Date('2027-01-31T12:00:00Z'), 2)).toISOString(),
    '2027-03-31T11:00:00.000Z'
  )
  // A separate synthetic timeline exercises the real projection without touching the ongoing campaign.
  const c = await db.connect()
  await c.query('BEGIN')
  try {
    await c.query('UPDATE pass_periods SET starts=$1,ends=$2,recorded=$1 WHERE subscription=$3', [
      jan,
      feb,
      order,
    ])
    await c.query("UPDATE pass_decisions SET closes=$1::timestamptz-interval '2 days' WHERE id=$2", [
      jan,
      decision,
    ])
    for (const [i, day, expected] of [
      [101, '2027-01-01', 'Expansion'],
      [102, '2027-01-15', 'Expansion'],
      [103, '2027-01-29', 'Expansion'],
      [104, '2027-02-12', 'Conservation'],
      [105, '2027-02-01', 'Conservation'],
    ] as const) {
      const at = day + 'T10:00:00Z'
      await c.query(
        "INSERT INTO eco_cycles(number,state,starts,ends) VALUES($1,'publié',$2,$2::timestamptz+interval '14 days')",
        [i, at]
      )
      await projectModes(c, i)
      assert.equal(
        (await one(c, 'SELECT mode FROM eco_modes WHERE cycle=$1 AND house=$2', [i, amber]))!.mode,
        expected
      )
    }
    assert.equal((await one(c, 'SELECT count(*)::int n FROM pass_periods'))!.n, 1)
  } finally {
    await c.query('ROLLBACK')
    c.release()
  }
})
test('M22–23, M29–30, M37 · arrêt par le payeur seul, relais sans chevauchement, remboursement sans modification du mode publié', async () => {
  await assert.rejects(command(f.lord, 'résilier', { id: order }))
  await command(payer, 'résilier', { id: order })
  assert.equal(
    (await get('SELECT revoked FROM pass_periods WHERE subscription=$1', [order]))!.revoked,
    null
  )
  const end = (await get('SELECT ends FROM pass_periods WHERE subscription=$1', [order]))!.ends
  assert.ok((await quotation(pool(), amber))!.start >= end)
  // The opened cycle is immutable even if a full refund is recorded afterwards.
  const before = await get('SELECT * FROM eco_modes WHERE cycle=1 AND house=$1', [amber]),
    grants = await count('grants')
  assert.equal(await take(msg({ serial: 4, kind: 'remboursement' })), 'rapproché')
  assert.ok((await get('SELECT revoked FROM pass_periods WHERE subscription=$1', [order]))!.revoked)
  assert.deepEqual(await get('SELECT * FROM eco_modes WHERE cycle=1 AND house=$1', [amber]), before)
  assert.equal(await count('grants'), grants)
})
test('M18, M32, M44 · confirmation tardive, arrêt des sessions ouvertes et droit pilote sans abonnement', async () => {
  const id = randomUUID()
  await command(f.lord, 'souscrire', { ...(await query()), id })
  await pool().query("UPDATE pass_orders SET expires=now()-interval '1 second' WHERE id=$1", [id])
  assert.equal(await take(msg({ order: id })), 'confirmation à vérifier')
  const pending = randomUUID()
  await command(f.lord, 'souscrire', { ...(await query()), id: pending })
  await admin(finance, 'ventes', { choix: 'suspendre' })
  assert.equal(await take(msg({ order: pending })), 'confirmation à vérifier')
  await assert.rejects(command(f.lord, 'souscrire', await query()))
  const pilot = randomUUID()
  await admin(finance, 'pilote', { id: pilot, maison: opal })
  await admin(finance, 'pilote', { id: pilot, maison: opal })
  const p = await get('SELECT * FROM pass_periods WHERE id=$1', [pilot])
  assert.equal(p!.subscription, null)
  assert.ok(p!.ends > p!.starts)
})
test('M39 · sauvegarde et restauration des droits, consentements, votes et avis sans nouvel effet', async () => {
  const copy = await snapshot(pool()),
    target = await startCluster(),
    dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query(
      'CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())'
    )
    for (const n of (await readdir('migrations')).filter((n) => n.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + n, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [n])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const restored = await snapshot(dest)
    for (const k of Object.keys(copy.data).filter((k) => k.startsWith('pass_')))
      assert.deepEqual(restored.data[k], copy.data[k], k)
  } finally {
    await closeTestPool(dest)
    await target.stop()
  }
})
test('M24–25, M28–30, M38 · renouvellement mensuel, incident partiel et fin de siège du volontaire', async () => {
  const c = await pool().connect()
  await c.query('BEGIN')
  try {
    await c.query('UPDATE pass_control SET sales=true')
    await c.query(
      "UPDATE pass_orders SET state='actif',cancelled=NULL,seq=1,anchor=(date_trunc('month',now() AT TIME ZONE 'Europe/Brussels')-interval '1 month') AT TIME ZONE 'Europe/Brussels' WHERE id=$1",
      [order]
    )
    await c.query(
      "UPDATE pass_periods p SET starts=o.anchor,ends=((o.anchor AT TIME ZONE 'Europe/Brussels')+interval '1 month') AT TIME ZONE 'Europe/Brussels',revoked=NULL FROM pass_orders o WHERE o.id=$1 AND p.subscription=o.id",
      [order]
    )
    assert.equal(await receive(c, msg({ serial: 2, installment: 2 })), 'rapproché')
    assert.equal(
      await receive(c, msg({ serial: 3, kind: 'remboursement partiel', installment: 2, cents: 250 })),
      'suivi financier'
    )
    assert.equal(
      await receive(c, msg({ serial: 4, kind: 'échec', installment: 99 })),
      'échéance à vérifier'
    )
    assert.equal(await receive(c, msg({ serial: 4, kind: 'échec', installment: 3 })), 'rapproché')
    assert.equal((await one(c, 'SELECT state FROM pass_orders WHERE id=$1', [order]))!.state, 'arrêté')
    assert.equal(
      (await one(
        c,
        'SELECT count(*)::int n FROM pass_periods WHERE subscription=$1 AND revoked IS NULL',
        [order]
      ))!.n,
      2
    )
    await c.query("UPDATE pass_orders SET state='actif' WHERE id=$1", [order])
    await c.query('DELETE FROM seats WHERE account=$1', [payer.id])
    await settlePass(c)
    assert.match(
      (await one(c, 'SELECT stop_reason FROM pass_orders WHERE id=$1', [order]))!.stop_reason,
      /siège/
    )
  } finally {
    await c.query('ROLLBACK')
    c.release()
  }
})
test('M08, M24 · égalité rejetée et Conservation adoptée avec arrêt personnel expliqué', async () => {
  const c = await pool().connect()
  await c.query('BEGIN')
  try {
    for (const [second, result] of [
      ['contre', 'rejeté'],
      ['abstention', 'adopté'],
    ]) {
      const id = randomUUID()
      await commerce(c, f.lord, { operation: 'proposer', id, mode: 'Conservation' })
      for (const [a, choix] of [
        [f.lord, 'pour'],
        [f.member, second],
        [f.officer, 'abstention'],
      ] as const)
        await commerce(c, a, { operation: 'voter', id, choix })
      await c.query("UPDATE pass_orders SET state='actif' WHERE id=$1", [order])
      await c.query("UPDATE pass_decisions SET closes=now()-interval '1 second' WHERE id=$1", [id])
      await settlePass(c)
      assert.equal((await one(c, 'SELECT result FROM pass_decisions WHERE id=$1', [id]))!.result, result)
      assert.equal(
        (await one(c, 'SELECT state FROM pass_orders WHERE id=$1', [order]))!.state,
        result === 'adopté' ? 'arrêté' : 'actif'
      )
    }
  } finally {
    await c.query('ROLLBACK')
    c.release()
  }
})
test('M46–55, M73 · publication et retrait du catalogue, accès indépendant au support', async () => {
  const catalog = { ...f.officer, elevated: true },
    support = { ...f.deputy, elevated: true },
    id = randomUUID(),
    ticket = randomUUID()
  await pool().query(
    "INSERT INTO mandates(account,role) VALUES($1,'catalogue-marchand'),($2,'assistance-achats')",
    [catalog.id, support.id]
  )
  const site = 'https://edition.example',
    listing = {
      id,
      nom: 'Livre d’essai',
      categorie: 'Livre imprimé',
      vendeur: 'Édition fictive',
      site,
      conditions: site + '/conditions',
      contact: site + '/aide',
      prix: 'Prix à vérifier',
    }
  await assert.rejects(admin(finance, 'fiche', listing))
  await assert.rejects(admin(catalog, 'fiche', { ...listing, site: site + '/?client=1' }))
  await admin(catalog, 'fiche', listing)
  assert.ok((await get('SELECT available FROM pass_partners WHERE id=$1', [id]))!.available)
  await admin(catalog, 'retirer', { id })
  assert.equal((await get('SELECT available FROM pass_partners WHERE id=$1', [id]))!.available, false)
  await command(payer, 'assistance', { id: ticket, objet: 'Période', message: 'Demande de recette' })
  await assert.rejects(admin(catalog, 'répondre', { id: ticket, reponse: '...' }))
  await admin(support, 'répondre', { id: ticket, reponse: 'Consultez les dates de votre échéance.' })
  assert.equal(
    (await get('SELECT handler FROM pass_tickets WHERE id=$1', [ticket]))!.handler,
    support.id
  )
})
