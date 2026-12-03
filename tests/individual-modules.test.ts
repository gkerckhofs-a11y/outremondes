import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { snapshot, restore } from '../lib/backup'
import { one, pool, transaction } from '../lib/db'
import { latestCycle } from '../lib/economy-ledger'
import { staffEconomy } from '../lib/economy-cycle'
import { activityPoints } from '../lib/individual-pa'
import { configureIndividualModule, individualModule } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { freeze, landFixture, publishStep, simulate } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>
const points = {
  module: 'pa', actif: 'oui', dotation: '14', cout_commande: '1', 'cout_étude': '2',
  cout_analyse: '2', 'cout_œuvre': '3', cout_recherche: '7',
}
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

test('Le réglage de la régie est prospectif et le bilan de cycle se rejoue sans seconde dotation', async () => {
  const { staff, lord } = fixture
  const set = (f: typeof points, actor = staff) => transaction(db => configureIndividualModule(db, actor, f))
  assert.equal(await individualModule(pool(), 'pa'), null)
  await assert.rejects(set(points, lord), /mandat/)
  await assert.rejects(set({ ...points, dotation: '-1' }), { code: 'barème' })
  await set(points)
  const report = await simulate(1, 'ouvrir')
  assert.equal(await latestCycle(pool()), undefined)
  assert.equal(await one(pool(), 'SELECT 1 FROM individual_pa_budgets'), undefined)
  const post = () => transaction(db => staffEconomy(db, staff, { operation: 'ouvrir', cycle: '1', empreinte: report.hash }))
  await Promise.all([post(), post()])
  assert.deepEqual(await activityPoints(pool(), 1, lord.person), { dotation: 14, reserved: 0, spent: 0, available: 14 })
  const opened = await one(pool(), 'SELECT report FROM eco_published_reports WHERE cycle=1 AND step=\'ouvrir\'')
  assert.equal(opened?.report.hash, report.hash)
  assert.equal(opened?.report.individus.dotation, 14)
  assert.equal(JSON.stringify(opened?.report).includes(lord.person), false)
  const afterReplay = await one(pool(), "SELECT count(*)::int AS n FROM eco_operations WHERE kind='production' AND cycle=1")
  assert.equal(afterReplay?.n, report.production.filter(line => 'gross' in line).length)
  await set({ ...points, actif: 'non', dotation: '18' })
  assert.equal((await individualModule(pool(), 'pa', 1))?.parameters.dotation, 14)
  await freeze(staff, 1)
  await publishStep(staff, 1, 'publier')
  await publishStep(staff, 2, 'ouvrir')
  assert.equal(await individualModule(pool(), 'pa', 2), null)
  assert.equal(await activityPoints(pool(), 2, lord.person), null)
  assert.equal((await activityPoints(pool(), 1, lord.person))?.dotation, 14)
})

test('La restauration conserve les réglages, instantanés de cycle et dotations historiques', async () => {
  const data = await snapshot(pool())
  const target = await startCluster()
  const dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const migration of (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + migration, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [migration])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, data)
    const restored = await snapshot(dest)
    for (const table of ['individual_module_settings', 'individual_cycle_modules', 'individual_pa_budgets', 'eco_moves', 'edition_coauthors'])
      assert.deepEqual(restored.data[table], data.data[table])
  } finally {
    await closeTestPool(dest)
    await target.stop()
  }
})
