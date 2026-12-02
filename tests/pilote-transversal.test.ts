import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { transaction, one, pool, type Actor, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { snapshot, restore } from '../lib/backup'
import { pilotAction, readings, reviews } from '../lib/pilot-observation'
import { resultsWithHistory, csvResults } from '../lib/pilot-results'
import { staffEconomy } from '../lib/economy-cycle'
import { freightOrder } from '../lib/economy-freight'
import { closeTestPool, startCluster } from './cluster'
import { professionFixture, play, commissionFields } from './campagne-professions'
import {
  amber,
  opal,
  a0,
  a1,
  b1,
  freeze,
  simulate,
  warrant,
  order,
  publishStep,
} from './campagne-terrestre'
let id = randomUUID()
const third = 'essai-jaspe',
  fourth = 'essai-corail',
  houses = [amber, opal, third, fourth]
let cluster: Awaited<ReturnType<typeof startCluster>>, f: Awaited<ReturnType<typeof professionFixture>>
const form = (a: Actor, operation: string, fields: Fields) =>
  transaction((db) => pilotAction(db, a, { operation, ...fields }))
const enroll = { id, premier: '2', maisons: houses.join(',') }
const history = async () => resultsWithHistory(await readings(pool(), id))
const roll = async (n: number) => {
  await freeze(f.staff, n)
  await publishStep(f.staff, n, 'publier')
}
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  f = await professionFixture()
  await pool().query(
    "INSERT INTO houses(id,name,state,mode) VALUES($1,'Maison de Jaspe','reconnu','Conservation'),($2,'Maison de Corail','reconnu','Conservation')",
    [third, fourth]
  )
  // Jaspe owns just this non-ancestral fief. Corail starts with no land title.
  await pool().query('UPDATE fiefs SET holder=$1,controller=$1 WHERE id=$2', [third, b1])
})
after(async () => {
  if (cluster) {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
test('Régie et calendrier · sélection reconnue, démarrage prospectif, double clic et préparation concurrente', async () => {
  await assert.rejects(form(f.lord, 'préparer', enroll), /mandat/)
  await assert.rejects(form({ ...f.staff, elevated: false }, 'préparer', enroll), /mandat/)
  for (const data of [
    { premier: '1' },
    { maisons: amber + ',' + opal },
    { maisons: [amber, opal, opal].join() },
    { maisons: [amber, opal, 'valdrenn'].join() },
  ])
    await assert.rejects(form(f.staff, 'préparer', { ...enroll, ...data }))
  const both = await Promise.allSettled([
    form(f.staff, 'préparer', enroll),
    form(f.staff, 'préparer', { ...enroll, id: randomUUID() }),
  ])
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1)
  // Do not assume which worker acquired the campaign lock first.
  const winner = (await one(pool(), 'SELECT id FROM pilot_sessions'))!.id
  id = winner
  enroll.id = winner
  await form(f.staff, 'préparer', enroll)
  await assert.rejects(form(f.staff, 'préparer', { ...enroll, maisons: houses.slice(0, 3).join() }))
  await roll(1)
  assert.equal((await history()).length, 0)
})
test('Observation intégrée · clôture réelle du fret, de la commande professionnelle et du changement de contrôle territorial', async () => {
  await simulate(2, 'ouvrir')
  assert.equal((await history()).length, 0)
  await publishStep(f.staff, 2, 'ouvrir')
  const contract = randomUUID()
  await play(f.scholar, commissionFields(contract, f.listing, '2'))
  await play(f.artist, { operation: 'signer-commande', id: contract, cycle: '2', version: '1' })
  await play(f.artist, {
    operation: 'livrer',
    id: contract,
    cycle: '2',
    version: '2',
    preuve: 'Remise du manuscrit des Verrières',
  })
  await play(f.scholar, { operation: 'recevoir', id: contract, cycle: '2', version: '3' })
  await transaction((db) =>
    freightOrder(db, f.lord, {
      id: randomUUID(),
      operation: 'préparer',
      cycle: '2',
      origine: a0,
      destination: a1,
      v: '1',
      a: '0',
      n: '0',
    })
  )
  await warrant(f.staff, amber, 2)
  await order(f.lord, { cycle: '2', cible: b1 })
  await freeze(f.staff, 2)
  const preview = await simulate(2, 'publier')
  assert.equal((await history()).length, 4)
  // Roll back the actual publication after it has written game state AND monitoring.
  await assert.rejects(
    transaction(async (db) => {
      await staffEconomy(db, f.staff, { operation: 'publier', cycle: '2', empreinte: preview.hash })
      throw Error('interruption de recette')
    }),
    /interruption/
  )
  assert.equal((await history()).length, 4)
  assert.equal((await one(pool(), 'SELECT controller FROM fiefs WHERE id=$1', [b1]))!.controller, third)
  await Promise.all([publishStep(f.staff, 2, 'publier'), publishStep(f.staff, 2, 'publier')])
  const all = await history(),
    final = all.filter((r) => r.phase === 'clôture')
  assert.equal(all.length, 8)
  assert.ok(final.every((r) => r.report_hash === preview.hash))
  const jaspe = final.find((r) => r.house === third)!,
    corail = final.find((r) => r.house === fourth)!,
    ambre = final.find((r) => r.house === amber)!
  assert.equal(jaspe.titled, 1)
  assert.equal(jaspe.held_titles, 0)
  assert.equal(jaspe.without_title, false)
  assert.equal(jaspe.streak, 1)
  assert.equal(corail.without_title, true)
  assert.equal(corail.without_control, true)
  assert.equal(ambre.contracts, 1)
  assert.equal(ambre.slots, 1)
  assert.equal(ambre.deliveries, 1)
})
test('Quatre cycles · conservation des noms et des relevés, reprise, exclusion du cinquième cycle et export versionné', async () => {
  await publishStep(f.staff, 3, 'ouvrir')
  // Fixture of a recognized return of control. The prior closed snapshot must stay unchanged.
  await pool().query('UPDATE fiefs SET controller=$1 WHERE id=$2', [third, b1])
  await pool().query("UPDATE houses SET name='Maison de Jaspe restaurée' WHERE id=$1", [third])
  // An existing group at b1 still occupies it in the war engine. Relocate it on the test map for this start state.
  await pool().query('UPDATE war_groups SET place=$1 WHERE house=$2 AND place=$3', [a0, amber, b1])
  await roll(3)
  for (const n of [4, 5]) {
    await publishStep(f.staff, n, 'ouvrir')
    await roll(n)
  }
  await publishStep(f.staff, 6, 'ouvrir')
  await roll(6)
  const r = await history()
  assert.equal(r.length, 32)
  assert.ok(r.every((x) => x.cycle >= 2 && x.cycle <= 5))
  assert.deepEqual(
    r.filter((x) => x.house === third && x.phase === 'clôture').map((x) => x.streak),
    [1, 0, 0, 0]
  )
  assert.deepEqual(
    r.filter((x) => x.house === fourth && x.phase === 'clôture').map((x) => x.streak),
    [1, 2, 3, 4]
  )
  assert.equal(r.find((x) => x.house === third && x.cycle === 2)!.house_name, 'Maison de Jaspe')
  const csv = csvResults(await readings(pool(), id))
  assert.equal(csv.trimEnd().split('\r\n').length, 33)
  assert.match(csv, /maison_sans_titre_foncier/)
  assert.match(csv, /maison_sans_contrôle_de_ses_fiefs_titrés/)
  assert.doesNotMatch(csv, /example.test|Remise du manuscrit|consentement|payeur/i)
  assert.match(csvResults([{ cycle: 1, phase: 'clôture', house: 'x', house_name: '=1+1' }]), /"'=1\+1"/)
})
test('Retour humain · zéro mesuré, donnée absente, correction versionnée et séparation des droits', async () => {
  const review = {
    id: randomUUID(),
    suivi: id,
    cycle: '2',
    revision: '0',
    minutes: '0',
    participants: '',
    observations: 'Revoir les besoins des Maisons occupées.',
    decision: 'corriger',
  }
  await assert.rejects(form(f.lord, 'bilan', review), /mandat/)
  await assert.rejects(form(f.staff, 'bilan', { ...review, cycle: '6' }), /clôture/)
  await form(f.staff, 'bilan', review)
  await form(f.staff, 'bilan', review)
  await assert.rejects(form(f.staff, 'bilan', { ...review, id: randomUUID() }), /dernière version/)
  await form(f.staff, 'bilan', {
    ...review,
    id: randomUUID(),
    revision: '1',
    minutes: '25',
    participants: '0',
    decision: 'poursuivre',
  })
  const [updated, old] = await reviews(pool(), id)
  assert.equal(old.minutes, 0)
  assert.equal(old.participants, null)
  assert.equal(updated.participants, 0)
  assert.equal(updated.minutes, 25)
})
test('Restauration · campagne, relevés et bilans identiques sur une base indépendante', async () => {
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
    assert.equal(csvResults(await readings(dest, id)), csvResults(await readings(pool(), id)))
    assert.deepEqual(await reviews(dest, id), await reviews(pool(), id))
  } finally {
    await closeTestPool(dest)
    await target.stop()
  }
})
