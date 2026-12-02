import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { startCluster, closeTestPool } from './cluster'
import { migrate } from '../lib/setup'
import { one, pool, rows, transaction } from '../lib/db'
import { available, houseAccount } from '../lib/economy-ledger'
import { supplyOrProject } from '../lib/economy-orders'
import { staffEconomy } from '../lib/economy-cycle'
import { staffWar } from '../lib/war-command'
import { snapshot, restore } from '../lib/backup'
import { amber, opal, a0, b0, a1, b1, landFixture, firstArmy, simulate, publishStep, freeze, warrant, order, appoint, can } from './campagne-terrestre'

let cluster: Awaited<ReturnType<typeof startCluster>>, f: Awaited<ReturnType<typeof landFixture>>
const count = async (q: string, args: unknown[] = []) => Number((await one(pool(), q, args))!.n)
const world = (id: string) => one(pool(), 'SELECT holder,controller,ancestral FROM fiefs WHERE id=$1', [id])
const entry = (kind: string, n: number) => rows(pool(), 'SELECT * FROM eco_operations WHERE kind=$1 AND cycle=$2 ORDER BY id', [kind, n])
const money = (h: string) => available(pool(), houseAccount(h), 'C')
before(async () => { cluster = await startCluster(); Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url }); await migrate(); f = await landFixture() })
after(async () => { if (cluster) { await closeTestPool(pool()); await cluster.stop() } })
test('Ouverture · essai à blanc, dotations uniques, groupe enregistré, mandats et ordres privés versionnés', async () => {
  const dry = await simulate(1, 'ouvrir')
  assert.equal(await count('SELECT count(*) n FROM war_units'), 0); assert.equal(dry.hash, (await simulate(1, 'ouvrir')).hash)
  await publishStep(f.staff, 1, 'ouvrir')
  assert.equal(await count('SELECT count(*) n FROM war_units'), 2)
  await assert.rejects(order(f.lord), /mandat/); await warrant(f.staff, amber, 1); await warrant(f.staff, opal, 1)
  await assert.rejects(order(f.officer), /mandat/); await appoint(f.lord, f.officer, f.deputy)
  assert.ok(await can(f.deputy, firstArmy(amber), 1)); assert.equal(await can(f.other, firstArmy(amber), 1), undefined)
  await assert.rejects(order(f.other), /mandat/); await assert.rejects(order(f.member), /mandat/)
  await assert.rejects(order(f.other, { groupe: firstArmy(opal), cible: a1, depot: b0 }), /Conservation/)
  await assert.rejects(order(f.lord, { cible: 'arche-inconnue' }), /même système/)
  await assert.rejects(order(f.lord, { repli1: b1 }), /repli|lieux amis/)
  await order(f.officer, { ordre: 'défendre' })
  const concurrent = await Promise.allSettled([order(f.officer, { version: '1' }), order(f.deputy, { version: '1' })])
  assert.equal(concurrent.filter(x => x.status === 'fulfilled').length, 1)
  assert.match(String((concurrent.find(x => x.status === 'rejected') as PromiseRejectedResult).reason), /plus récente/)
  await assert.rejects(transaction(db => staffWar(db, f.member, { operation: 'site', fief: b0, source: 'Essai' })), /mandat/)
})
test('Clôture · réception simultanée, entretien réel, récolte protégée, prise, journal propre et reprise idempotente', async () => {
  const beforeMoney = await money(amber), stored = await available(pool(), houseAccount(opal), 'V', b1)
  const project = randomUUID()
  await transaction(db => supplyOrProject(db, f.lord, { operation: 'projet', cycle: '1', id: project, fief: a0, modèle: 'légion/légion' }))
  await assert.rejects(transaction(db => supplyOrProject(db, f.lord, { operation: 'projet', cycle: '1', id: randomUUID(), fief: a0, modèle: 'fortification/fortification' })), /créneau/)
  await freeze(f.staff, 1); await assert.rejects(order(f.officer, { version: '2' }), /cycle/)
  const preview = await simulate(1, 'publier')
  assert.equal(preview.hash, (await simulate(1, 'publier')).hash)
  assert.equal((await world(b1))?.controller, opal); assert.equal(await count('SELECT count(*) n FROM war_reports'), 0)
  assert.equal(await money(amber), beforeMoney)
  await assert.rejects(transaction(db => staffEconomy(db, f.staff, { operation: 'publier', cycle: '1', empreinte: 'erronée' })), /bilan a changé/)
  await Promise.all([publishStep(f.staff, 1, 'publier'), transaction(db => staffEconomy(db, f.staff, { operation: 'publier', cycle: '1', empreinte: preview.hash }))])
  assert.deepEqual(await world(b1), { holder: opal, controller: amber, ancestral: null })
  assert.equal(await money(amber), beforeMoney - 5)
  assert.equal(await available(pool(), houseAccount(opal), 'V', b1), stored)
  assert.equal((await entry('entretien', 1)).length, 2)
  assert.equal((await entry('entretien', 1)).filter(x => x.detail.ration).length, 1)
  assert.equal((await entry('occupation', 1)).length, 1)
  assert.equal(await count('SELECT count(*) n FROM war_units'), 2)
  const report = await one(pool(), 'SELECT result FROM war_reports WHERE cycle=1 AND house=$1', [amber])
  assert.equal(report!.result.position, b1); assert.equal(report!.result.bataille.issue, 'victoire')
  assert.equal(await count("SELECT count(*) n FROM eco_projects WHERE id=$1 AND state='exécuté'", [project]), 1)
})
test('Deuxième cycle · renfort différé, production occupée, ordre révoqué transformé en Tenir et maintien payé une seule fois', async () => {
  await publishStep(f.staff, 2, 'ouvrir')
  assert.equal(await count('SELECT count(*) n FROM war_units'), 3)
  const p = (await entry('production', 2)).find(x => x.detail.fief === b1)!.detail
  assert.deepEqual([p.house, p.gross, p.received], [amber, 2, { A: 0, N: 0, V: 0 }])
  await warrant(f.staff, amber, 2); await warrant(f.staff, opal, 2)
  await appoint(f.lord, f.officer, f.deputy, 2)
  await order(f.officer, { cycle: '2', ordre: 'défendre' })
  await transaction(db => db.query("UPDATE people SET skills='{}' WHERE id=$1", [f.officer.person]))
  await freeze(f.staff, 2); await publishStep(f.staff, 2, 'publier')
  const r = await one(pool(), 'SELECT result FROM war_reports WHERE cycle=2 AND army=$1', [firstArmy(amber)])
  assert.equal(r!.result.ordre, 'tenir'); assert.match(r!.result.motif, /mandat/)
  assert.equal((await entry('occupation', 2)).length, 1)
})
test('Défaut d’entretien · paiement atomique, restitution, deux impayés, dotation acquise une seule fois', async () => {
  await publishStep(f.staff, 3, 'ouvrir')
  await transaction(async db => {
    const { post } = await import('../lib/economy-ledger')
    const n = await available(db, houseAccount(opal), 'C')
    await post(db, { id: 'charge-du-scénario', cycle: 3, kind: 'scénario', label: 'Obligation documentée', detail: {} }, [{ asset: 'C', units: n, from: houseAccount(opal), to: 'puits:scénario' }])
  })
  const food = await available(pool(), houseAccount(opal), 'V', b0)
  await freeze(f.staff, 3); await publishStep(f.staff, 3, 'publier')
  assert.equal(await available(pool(), houseAccount(opal), 'V', b0), food)
  assert.equal((await one(pool(), 'SELECT arrears FROM war_units WHERE army=$1', [firstArmy(opal)]))!.arrears, 1)
  await publishStep(f.staff, 4, 'ouvrir')
  await transaction(async db => {
    const { post } = await import('../lib/economy-ledger')
    for (const h of [amber, opal]) {
      const n = await available(db, houseAccount(h), 'C')
      await post(db, { id: 'charge-du-scénario-4/' + h, cycle: 4, kind: 'scénario', label: 'Obligation documentée', detail: {} }, [{ asset: 'C', units: n, from: houseAccount(h), to: 'puits:scénario' }])
    }
  })
  await freeze(f.staff, 4); await publishStep(f.staff, 4, 'publier')
  assert.equal((await world(b1))!.controller, opal)
  assert.equal((await one(pool(), 'SELECT retired FROM war_units WHERE army=$1', [firstArmy(opal)]))!.retired, 'deux impayés')
  await publishStep(f.staff, 5, 'ouvrir')
  assert.equal(await count("SELECT count(*) n FROM war_units WHERE source=$1", ['dotation-' + opal]), 1)
})
test('Sauvegarde · restaurer les positions, mandats, rapports et ordre scellé dans une base neuve', async () => {
  const copy = await snapshot(pool()), target = await startCluster()
  const dest = new pg.Pool({ connectionString: target.url })
  try {
    const { readFile, readdir } = await import('node:fs/promises')
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const m of (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + m, 'utf8')); await dest.query('INSERT INTO migrations(name) VALUES($1)', [m])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const recovered = await snapshot(dest)
    for (const key of ['war_sites', 'war_caps', 'war_groups', 'war_units', 'war_warrants', 'war_commands', 'war_orders', 'war_freezes', 'war_reports'])
      assert.deepEqual(recovered.data[key], copy.data[key])
  } finally { await closeTestPool(dest); await target.stop() }
})
test('Remplacements et ouvrages · créneau partagé, droit du cycle et plafond après l’Expansion', async () => {
  await warrant(f.staff, amber, 5)
  const g = await one(pool(), 'SELECT id FROM war_groups WHERE house=$1 AND place=$2', [amber, a0]); assert.ok(g)
  await order(f.lord, { cycle: '5', groupe: g.id, ordre: 'défendre' })
  await transaction(db => staffWar(db, f.staff, { operation: 'retirer-mandat', cycle: '5', house: amber }))
  await warrant(f.staff, amber, 5)
  const project = (actor: typeof f.lord, site: string, task: string) => transaction(db => supplyOrProject(db, actor,
    { operation: 'projet', cycle: '5', id: randomUUID(), fief: site, modèle: task + '/' + task }))
  await project(f.other, b0, 'légion')
  await project(f.lord, a1, 'fortification')
  await freeze(f.staff, 5); await publishStep(f.staff, 5, 'publier')
  const stale = await one(pool(), 'SELECT result FROM war_reports WHERE cycle=5 AND army=$1', [g.id])
  assert.equal(stale!.result.ordre, 'tenir'); assert.match(stale!.result.motif, /mandat/)
  assert.equal(await count("SELECT count(*) n FROM eco_buildings WHERE kind='fortification' AND fief=$1", [a1]), 0)
  await pool().query("UPDATE houses SET mode='Conservation' WHERE id=$1", [amber])
  await publishStep(f.staff, 6, 'ouvrir')
  assert.equal(await count("SELECT count(*) n FROM eco_buildings WHERE kind='fortification' AND fief=$1 AND active_from=6", [a1]), 1)
  assert.equal(await count('SELECT count(*) n FROM war_units u JOIN war_groups g ON g.id=u.army WHERE g.house=$1 AND u.retired IS NULL', [opal]), 1)
  assert.equal((await one(pool(), 'SELECT maximum FROM war_caps WHERE house=$1', [amber]))!.maximum,
    await count('SELECT count(*) n FROM war_units u JOIN war_groups g ON g.id=u.army WHERE g.house=$1 AND u.retired IS NULL', [amber]))
  await assert.rejects(transaction(db => supplyOrProject(db, f.other, { operation: 'projet', cycle: '6', id: randomUUID(), fief: b0, modèle: 'légion/légion' })), /plafond/)
  await warrant(f.staff, amber, 6)
  await pool().query("UPDATE houses SET mode='Expansion' WHERE id=$1", [amber])
  await assert.rejects(order(f.lord, { cycle: '6', groupe: g.id, ordre: 'attaquer', cible: b1 }), /Conservation/)
  await order(f.lord, { cycle: '6', groupe: g.id, ordre: 'marcher', cible: a1 })
  await freeze(f.staff, 6)
  await pool().query('UPDATE accounts SET suspended=true WHERE id=$1', [f.lord.id])
  await publishStep(f.staff, 6, 'publier')
  const locked = await one(pool(), 'SELECT result FROM war_reports WHERE cycle=6 AND army=$1', [g.id])
  assert.equal(locked!.result.ordre, 'marcher'); assert.equal(locked!.result.position, a1)
})
test('Campagne publique · les opérations d’essai sont inaccessibles même à la régie', async () => {
  const { warEnabled } = await import('../lib/war-command')
  process.env.CAMPAIGN_KIND = 'pilote'
  try {
    assert.equal(await warEnabled(pool()), false)
    await assert.rejects(transaction(db => staffWar(db, f.staff, { operation: 'site', source: 'Essai', fief: a1 })), /campagne d’essai/)
  } finally { process.env.CAMPAIGN_KIND = 'test' }
})
