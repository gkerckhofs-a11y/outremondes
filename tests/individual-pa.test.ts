import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { activate } from '../lib/characters'
import { one, pool, rows, transaction } from '../lib/db'
import { configureIndividualModule, defaultActivityCosts } from '../lib/individual-modules'
import { activityPoints, activityPointPrices, openIndividualPoints } from '../lib/individual-pa'
import { finishSlots, reserveSlot } from '../lib/professional'
import { migrate } from '../lib/setup'
import { amber, freeze, landFixture, makeFixtureActor, publishStep, simulate } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  fixture = await landFixture()
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

const reserve = (cycle: number, people: string[], kind: Parameters<typeof reserveSlot>[3], ref: string) =>
  transaction(db => reserveSlot(db, cycle, people, kind, ref))
const finish = (cycle: number, kind: string, ref: string, completed: boolean) =>
  transaction(db => finishSlots(db, cycle, kind, ref, completed))
const balance = (cycle: number, person: string) => activityPoints(pool(), cycle, person)
const reviewCycle = async (cycle: number) => {
  await freeze(fixture.staff, cycle)
  await publishStep(fixture.staff, cycle, 'publier')
}
const selectPA = (enabled: boolean, dotation = 14) => transaction(db => configureIndividualModule(db, fixture.staff, {
  module: 'pa', actif: enabled ? 'oui' : 'non', dotation: String(dotation),
  ...Object.fromEntries(Object.entries(defaultActivityCosts).map(([kind, cost]) => ['cout_' + kind, String(cost)])),
}))

test('La campagne d’essai conserve l’ancien créneau jusqu’à l’ouverture du cycle configuré', async () => {
  const { member, staff } = fixture
  await publishStep(staff, 1, 'ouvrir')
  const legacy = randomUUID()
  await reserve(1, [member.person], 'analyse', legacy)
  await selectPA(true)
  assert.equal(await balance(1, member.person), null)
  await assert.rejects(reserve(1, [member.person], 'commande', randomUUID()), { code: 'créneau' })
  await finish(1, 'analyse', legacy, true)
  assert.deepEqual(await one(pool(), 'SELECT state,pa_cost FROM pro_slots WHERE ref=$1', [legacy]),
    { state: 'effectuée', pa_cost: null })

  await reviewCycle(1)
  const forecast = await simulate(2, 'ouvrir')
  assert.equal((await simulate(2, 'ouvrir')).hash, forecast.hash)
  assert.equal(await one(pool(), 'SELECT 1 FROM individual_pa_budgets WHERE cycle=2'), undefined)
  await publishStep(staff, 2, 'ouvrir')
  assert.deepEqual(await balance(2, member.person), { dotation: 14, reserved: 0, spent: 0, available: 14 })
  const before = await rows(pool(), 'SELECT * FROM individual_pa_budgets WHERE cycle=2 ORDER BY person')
  const opened = await transaction(db => openIndividualPoints(db, 2))
  assert.equal(opened?.personnages, before.length)
  assert.deepEqual(await rows(pool(), 'SELECT * FROM individual_pa_budgets WHERE cycle=2 ORDER BY person'), before)
  assert.deepEqual(await activityPointPrices(pool(), 2), defaultActivityCosts)
})

test('Réservations indépendantes et journal idempotent, attribution du pilote à une arrivée tardive', async () => {
  const joining = await makeFixtureActor(amber, 'Nouveau personnage du cycle')
  await pool().query("UPDATE people SET state='approuvé',sheet=$2 WHERE id=$1", [joining.person,
    { nom: 'Nouveau personnage du cycle', métier: 'CHRONIQUEUR', complément: 'ARTS' }])
  await pool().query("UPDATE seats SET state='préparatoire' WHERE account=$1", [joining.id])
  await transaction(db => activate(db, joining.id, amber, joining.person))
  const grants = () => rows(pool(), 'SELECT * FROM individual_pa_budgets WHERE cycle=2 AND person=$1', [joining.person])
  const posted = await grants()
  assert.equal(posted.length, 1)
  assert.equal(posted[0].dotation, 14)
  await transaction(db => activate(db, joining.id, amber, joining.person))
  assert.deepEqual(await grants(), posted)

  const late = await makeFixtureActor(amber, 'Arrivée au milieu du cycle')
  const artwork = randomUUID(), analysis = randomUUID()
  assert.deepEqual(await balance(2, late.person), { dotation: 14, reserved: 0, spent: 0, available: 14 })
  assert.equal(await one(pool(), 'SELECT 1 FROM individual_pa_budgets WHERE cycle=2 AND person=$1', [late.person]), undefined)
  await reserve(2, [late.person], 'œuvre', artwork)
  await reserve(2, [late.person], 'œuvre', artwork)
  await reserve(2, [late.person], 'analyse', analysis)
  assert.deepEqual(await balance(2, late.person), { dotation: 14, reserved: 5, spent: 0, available: 9 })
  await finish(2, 'analyse', analysis, false)
  await finish(2, 'analyse', analysis, false)
  await finish(2, 'œuvre', artwork, true)
  await finish(2, 'œuvre', artwork, true)
  assert.deepEqual(await balance(2, late.person), { dotation: 14, reserved: 0, spent: 3, available: 11 })
  assert.deepEqual(await rows(pool(), `SELECT kind,step,points FROM individual_pa_events
    WHERE person=$1 AND cycle=2 ORDER BY kind,step`, [late.person]), await rows(pool(), `SELECT * FROM (VALUES
    ('analyse','réserver',2),('analyse','restituer',2),('œuvre','réserver',3),('œuvre','dépenser',3))
    AS expected(kind,step,points) ORDER BY kind,step`))
})

test('Acceptations concurrentes et réservation à deux sans reliquat en cas de budget insuffisant', async () => {
  const order = [fixture.deputy.person, fixture.officer.person].sort()
  const depleted = order[1]
  const qualified = await Promise.allSettled(Array.from({ length: 3 }, () => reserve(2, [depleted], 'recherche', randomUUID())))
  assert.equal(qualified.filter(result => result.status === 'fulfilled').length, 2)
  assert.equal(qualified.filter(result => result.status === 'rejected' && result.reason.code === 'pa_insuffisants').length, 1)
  assert.deepEqual(await balance(2, depleted), { dotation: 14, reserved: 14, spent: 0, available: 0 })

  const study = randomUUID()
  await assert.rejects(reserve(2, order, 'étude', study), { code: 'pa_insuffisants' })
  assert.equal(await one(pool(), 'SELECT 1 FROM pro_slots WHERE ref=$1', [study]), undefined)
  assert.equal(await one(pool(), 'SELECT 1 FROM individual_pa_events WHERE ref=$1', [study]), undefined)
  assert.deepEqual(await balance(2, order[0]), { dotation: 14, reserved: 0, spent: 0, available: 14 })
})

test('Coûts figés, aucun report de points et recherche en cours poursuivie sans nouveau débit', async () => {
  const person = fixture.lord.person, research = randomUUID(), crossing = randomUUID()
  await reserve(2, [person], 'recherche', research)
  await finish(2, 'recherche', research, true)
  await selectPA(true, 16)
  assert.deepEqual(await balance(2, person), { dotation: 14, reserved: 0, spent: 7, available: 7 })
  await reviewCycle(2)
  await assert.rejects(reserve(2, [person], 'analyse', randomUUID()), { code: 'pa_cycle' })
  await publishStep(fixture.staff, 3, 'ouvrir')
  await reserve(3, [person], 'recherche', research)
  assert.deepEqual(await one(pool(), 'SELECT pa_cost FROM pro_slots WHERE ref=$1 AND cycle=3', [research]), { pa_cost: 0 })
  assert.deepEqual(await balance(3, person), { dotation: 16, reserved: 0, spent: 0, available: 16 })
  await finish(3, 'recherche', research, true)

  await reserve(3, [person], 'recherche', crossing)
  await finish(3, 'recherche', crossing, true)
  await selectPA(false)
  await reviewCycle(3)
  await publishStep(fixture.staff, 4, 'ouvrir')
  await reserve(4, [person], 'recherche', crossing)
  await finish(4, 'recherche', crossing, true)
  assert.deepEqual(await one(pool(), 'SELECT state,pa_cost FROM pro_slots WHERE ref=$1 AND cycle=4', [crossing]),
    { state: 'effectuée', pa_cost: 0 })
  assert.equal(await balance(4, person), null)
  await reserve(4, [person], 'commande', randomUUID())
  await assert.rejects(reserve(4, [person], 'commande', randomUUID()), { code: 'créneau' })
  assert.deepEqual(await balance(3, person), { dotation: 16, reserved: 0, spent: 7, available: 9 })
})

test('La restauration conserve dotations, engagements et journal de PA sur une base indépendante', async () => {
  const copy = await snapshot(pool())
  const restored = await startCluster()
  const dest = new pg.Pool({ connectionString: restored.url })
  try {
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const name of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + name, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [name])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const reloaded = await snapshot(dest)
    for (const table of ['individual_pa_budgets', 'individual_pa_events', 'pro_slots']) {
      assert.ok(copy.data[table].length > 0)
      assert.deepEqual(reloaded.data[table], copy.data[table], table)
    }
    assert.deepEqual(await activityPoints(dest, 3, fixture.lord.person),
      { dotation: 16, reserved: 0, spent: 7, available: 9 })
  } finally {
    await closeTestPool(dest)
    await restored.stop()
  }
})
