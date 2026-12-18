import { freightOrder, checkFreight, resolveFreight } from '../lib/economy-freight'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { startCluster, closeTestPool } from './cluster'
import { migrate } from '../lib/setup'
import { seedAtlasReview } from '../lib/welcome-catalogue'
import { snapshot, restore } from '../lib/backup'
import { one, pool, rows, transaction, type Actor, type Fields } from '../lib/db'
import { forecast, staffEconomy, type CycleStep } from '../lib/economy-cycle'
import { authority, available, checkBooks, houseAccount, personalAccount, post, storage } from '../lib/economy-ledger'
import { localOffers, marketOrder, reliefUsed, supplyOrProject } from '../lib/economy-orders'
import { profiles, yieldLabel } from '../lib/economy-rules'

let cluster: Awaited<ReturnType<typeof startCluster>>
type Member = Actor & { person: string; home: string }
let steward: Member, deputy: Member, outsider: Member, second: Member, regular: Member
const food = 'acc-aulneve', first = houseAccount('valdrenn')
async function member(home: string, mandate: boolean, trade = true): Promise<Member> {
  const id = randomUUID(), person = randomUUID()
  await pool().query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,'Test','-','test',true)", [id, id + '@example.test'])
  await pool().query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')", [id, home])
  await pool().query("INSERT INTO people(id,account,house,state,skills) VALUES($1,$2,$3,'actif',$4)", [person, id, home, trade ? ['NEGOCE'] : []])
  if (mandate) await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)", [id, home])
  await pool().query("INSERT INTO grants VALUES('personnage',$1,$2,'activation de recette')", [person, { crédits: 3 }])
  return { id, elevated: false, person, home }
}
async function invest(h: string, w: string) {
  await pool().query('UPDATE fiefs SET holder=$1,controller=$1,ancestral=$1 WHERE id=$2', [h, w])
  const act = await one(pool(), "INSERT INTO acts(house,kind,actor,details) VALUES($1,'investiture',$2,$3) RETURNING id", [h, steward.id, { planète: w }])
  await pool().query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('premier-fief',$1,$2,$3)", [h, { vivres: 4, alliages: 2, Nacre: 1, légion: 1 }, act!.id])
}
async function localInit(h: string) {
  const act = await one(pool(), "INSERT INTO acts(house,kind,actor,details) VALUES($1,'reconnaissance',$2,'{}') RETURNING id", [h, steward.id])
  await pool().query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('trésor',$1,$2,$3)", [h, { crédits: 6 }, act!.id])
}
const preview = (n: number, s: CycleStep) => transaction(db => forecast(db, n, s))
const staff = (n: number, s: string, hash = '') => transaction(db => staffEconomy(db, steward, { operation: s, cycle: String(n), empreinte: hash }))
const order = (a: Actor, f: Fields) => transaction(db => supplyOrProject(db, a, f))
const trade = (a: Actor, f: Fields) => transaction(db => marketOrder(db, a, f))
const money = (owner: string) => available(pool(), owner, 'C')
const stock = (owner: string, asset: 'V' | 'A' | 'N', fief = food) => available(pool(), owner, asset, fief)
const reliefOrder = (asset: string, qty = '1', fief = food) => ({ cycle: '1', id: randomUUID(), operation: 'secours', matière: asset, quantité: qty, fief })
const amount = async (q: string, args: unknown[] = []) => Number((await one(pool(), q, args))!.n)
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
  // This scenario starts before three fictional investitures and measures their deposits.
  await pool().query("UPDATE fiefs SET holder=NULL,ancestral=NULL,controller=NULL WHERE ancestral IN ('valdrenn','varkhan','sereim')")
  await transaction(seedAtlasReview)
  steward = await member('valdrenn', true); steward.elevated = true
  deputy = await member('valdrenn', true, false); regular = await member('valdrenn', false)
  outsider = await member('varkhan', true); second = await member('sereim', true)
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [steward.id])
  await pool().query("INSERT INTO houses(id,name,state) VALUES('attente','Accueil de recette','reconnu')")
  for (const h of ['valdrenn', 'varkhan', 'sereim', 'attente']) await localInit(h)
  const others = await rows(pool(), "SELECT DISTINCT ON (banner) fief,banner FROM welcome_worlds WHERE banner IN ('varkhan','sereim') AND opening='ouvert' ORDER BY banner,profile,fief")
  await invest('valdrenn', food)
  for (const w of others) await invest(w.banner, w.fief)
  await pool().query("INSERT INTO welcome_waitlist(house,banner,protected) VALUES('attente','valdrenn',true)")
  // Separate, sourced test records, including an occupation of property held by another House.
  for (const [id, profile, controller] of [['ronce', 'Industriel', 'valdrenn'], ['marn', 'Mixte', 'sereim'], ['tessyr', 'Stratégique stérile', 'valdrenn']]) {
    await pool().query("UPDATE fiefs SET holder='valdrenn',controller=$2 WHERE id=$1", [id, controller])
    await pool().query("INSERT INTO eco_world_records VALUES($1,'valdrenn',now()+interval '1 day','Dossier de recette',$2)", [id, profile])
  }
  await pool().query("INSERT INTO eco_buildings(fief,kind,active_from,damaged,source) VALUES($1,'fortification',1,true,'Test')", [food])
})
after(async () => { if (cluster) { await closeTestPool(pool()); await cluster.stop() } })

test('E08, E09, E12, E14, E16, E25, E68–E69 · reprise des actes, profil, référence et simulation', async () => {
  assert.equal(yieldLabel('Mixte'), '4 C · 2 V · 1 A')
  assert.deepEqual(profiles['Minier rare'], { C: 4, V: 0, A: 0, N: 4 })
  const sim = await preview(1, 'ouvrir')
  assert.equal((await preview(1, 'ouvrir')).hash, sim.hash)
  assert.equal(await amount('SELECT count(*) n FROM eco_cycles'), 0)
  assert.equal(await amount('SELECT count(*) n FROM eco_moves'), 0)
  await assert.rejects(staff(1, 'ouvrir', 'périmé'), /bilan a changé/)
  assert.equal(await amount('SELECT count(*) n FROM eco_operations'), 0)
  await Promise.all([staff(1, 'ouvrir', sim.hash), staff(1, 'ouvrir', sim.hash)])
  assert.equal(await money(first), 13) // 6 grant + 4 reference + 3 industry; occupation goes to Sereim.
  assert.equal(await money(personalAccount(steward.person)), 3)
  assert.equal(await money(houseAccount('attente')), 9)
  assert.equal(await stock(first, 'V'), 10)
  assert.equal(await stock(first, 'A', 'ronce'), 4)
  assert.equal(await stock(first, 'A', 'marn'), 0)
  const occupied = await one(pool(), "SELECT detail FROM eco_operations WHERE id='production/1/marn'")
  assert.deepEqual(occupied!.detail.received, { V: 0, A: 0, N: 0 })
  assert.equal(occupied!.detail.gross, 2)
  assert.equal(await amount("SELECT count(*) n FROM eco_operations WHERE kind='production'"), 6)
  assert.equal(await amount("SELECT count(*) n FROM eco_operations WHERE id LIKE 'production/%/solance'"), 0)
  assert.equal(await amount("SELECT count(*) n FROM eco_operations WHERE kind='dotation'"), 12)
  await migrate()
  assert.equal(await money(first), 13)
})
test('E09, E32, E70–E71 · secours, habilitations, doubles clics et plafonds entre fiefs', async () => {
  const purchase = reliefOrder('V')
  await assert.rejects(order(regular, purchase), /mandat/)
  await assert.rejects(order(outsider, purchase), /fief titré/)
  await assert.rejects(order(steward, reliefOrder('N')), /vivres et des alliages/)
  await assert.rejects(order(steward, reliefOrder('A', '-1')), /entier positif/)
  await Promise.all([order(steward, purchase), order(steward, purchase)])
  assert.equal(await money(first), 10); assert.equal(await stock(first, 'V'), 11)
  await assert.rejects(order(steward, { ...purchase, quantité: '2' }), /autre opération/)
  const competing = await Promise.allSettled([order(deputy, reliefOrder('V', '1', 'ronce')), order(steward, reliefOrder('V'))])
  assert.equal(competing.filter(x => x.status === 'fulfilled').length, 1)
  assert.deepEqual(await reliefUsed(pool(), 'valdrenn', 1), { V: 2, A: 0 })
  assert.equal(await money(first), 7)
  const failed = reliefOrder('A')
  await assert.rejects(transaction(async db => { await supplyOrProject(db, steward, failed); throw Error('interruption simulée') }), /interruption simulée/)
  assert.equal(await money(first), 7); assert.equal(await stock(first, 'A'), 2)
  assert.equal(await amount('SELECT count(*) n FROM eco_operations WHERE id=$1', ['secours/' + failed.id]), 0)
})
test('E26–E29 · offre ferme locale, stock réservé, vente concurrente et mandats révocables', async () => {
  const put = { cycle: '1', id: randomUUID(), operation: 'offrir', compte: 'maison', fief: 'ronce', matière: 'A', quantité: '4', prix: '8' }
  await assert.rejects(trade(regular, put), /mandat/)
  await assert.rejects(trade(deputy, put), /Négoce/)
  await Promise.all([trade(steward, put), trade(steward, put)])
  assert.equal(await stock(first, 'A', 'ronce'), 0)
  assert.equal((await localOffers(pool(), 1)).length, 1)
  const accept = { cycle: '1', id: put.id, operation: 'acheter', compte: 'maison' }
  const attempts = await Promise.allSettled([trade(outsider, accept), trade(second, accept)])
  assert.equal(attempts.filter(x => x.status === 'fulfilled').length, 1)
  const buyer = attempts[0].status === 'fulfilled' ? outsider : second
  await trade(buyer, accept)
  assert.equal(await stock(houseAccount(buyer.home), 'A', 'ronce'), 4)
  assert.equal(await money(first), 15)
  assert.equal(await amount("SELECT count(*) n FROM eco_moves WHERE operation=$1", ['vente/' + put.id]), 2)
  const another = { ...put, id: randomUUID(), fief: food, matière: 'V', quantité: '1', prix: '2' }
  await trade(steward, another)
  await pool().query("DELETE FROM mandates WHERE account=$1 AND role='intendance'", [steward.id])
  await assert.rejects(trade(buyer, { ...accept, id: another.id }), /renouveler son mandat/)
  await pool().query("INSERT INTO mandates VALUES($1,'intendance','valdrenn')", [steward.id])
  await trade(steward, { ...another, operation: 'retirer-offre' })
  // Personal holdings can be bought and reoffered without Négoce or a collective mandate.
  const small = { ...another, id: randomUUID(), prix: '1' }
  await trade(steward, small)
  await trade(regular, { ...accept, id: small.id, compte: 'personnage' })
  assert.equal(await stock(personalAccount(regular.person), 'V'), 1)
  await pool().query("UPDATE people SET skills='{}' WHERE id=$1", [regular.person])
  await trade(regular, { ...small, id: randomUUID(), compte: 'personnage' })
  assert.equal(await stock(personalAccount(regular.person), 'V'), 0)
  assert.equal(await money(personalAccount(regular.person)), 2)
})
test('E19, E22, E68–E70 · créneau, Conservation, gel, clôture, publication et réparation différée', async () => {
  const prepare = { cycle: '1', operation: 'projet', id: randomUUID(), fief: food, modèle: 'réparer/fortification' }
  await assert.rejects(order(steward, { ...prepare, modèle: 'entrepôt/entrepôt' }), /Expansion/)
  await assert.rejects(order(steward, { ...prepare, modèle: 'réparer/entrepôt' }), /endommagé/)
  const projects = await Promise.allSettled([order(steward, prepare), order(deputy, { ...prepare, id: randomUUID() })])
  assert.equal(projects.filter(x => x.status === 'fulfilled').length, 1)
  const before = await money(first)
  await staff(1, 'geler')
  await assert.rejects(order(steward, reliefOrder('A')), /cycle/)
  const sim = await preview(1, 'publier')
  assert.equal(sim.hash, (await preview(1, 'publier')).hash)
  assert.equal(await money(first), before)
  assert.equal(await amount("SELECT count(*) n FROM eco_projects WHERE state='préparé'"), 1)
  await Promise.all([staff(1, 'publier', sim.hash), staff(1, 'publier', sim.hash)])
  assert.equal(await money(first), before - 3) // 1 C for the extra sterile world + 2 C repair.
  assert.equal(await stock(first, 'A'), 1)
  assert.equal((await one(pool(), "SELECT damaged FROM eco_buildings WHERE fief=$1", [food]))!.damaged, true)
  const prev = await preview(2, 'ouvrir')
  await staff(2, 'ouvrir', prev.hash)
  assert.equal((await one(pool(), "SELECT damaged FROM eco_buildings WHERE fief=$1", [food]))!.damaged, false)
  assert.equal(await money(houseAccount('attente')), 12)
  const newPerson = await member('valdrenn', false)
  assert.equal(await money(personalAccount(newPerson.person)), 3)
  await assert.rejects(pool().query("UPDATE eco_moves SET quantity=7"), /immuable/)
})
test('E08, E17, E72, E74 · capacité partagée, aide bornée, investiture tardive et séparation de campagne', async () => {
  await transaction(async db => {
    const { used, cap } = await storage(db, food, 2)
    if (used.V < 18) await post(db, { id: 'fixture/stock', cycle: 2, kind: 'essai', label: 'Fixture', detail: {} }, [{ asset: 'V', units: 18 - used.V, from: 'source:essai', to: first, fief: food }])
    else if (used.V > 18) await post(db, { id: 'fixture/stock', cycle: 2, kind: 'essai', label: 'Fixture', detail: {} }, [{ asset: 'V', units: used.V - 18, from: first, to: 'puits:essai', fief: food }])
    assert.equal(cap.V, 20)
  })
  await staff(2, 'geler'); await staff(2, 'publier', (await preview(2, 'publier')).hash)
  await staff(3, 'ouvrir', (await preview(3, 'ouvrir')).hash)
  const flow = (await one(pool(), 'SELECT detail FROM eco_operations WHERE id=$1', ['production/3/' + food]))!.detail
  assert.equal(flow.received.V, 2); assert.equal(flow.lost.V, 4)
  assert.equal((await storage(pool(), food, 3)).used.V, 20)
  await assert.rejects(order(steward, { ...reliefOrder('V'), cycle: '3' }), /tout le lot/)
  assert.equal(await money(houseAccount('attente')), 12)
  const next = await one(pool(), "SELECT fief FROM welcome_worlds WHERE banner='ordan' AND opening='ouvert' ORDER BY fief LIMIT 1")
  await invest('attente', next!.fief)
  assert.equal(await money(houseAccount('attente')), 12)
  assert.equal(await stock(houseAccount('attente'), 'V', next!.fief), 4)
  await assert.rejects(transaction(async db => {
    await post(db, { id: 'fixture/immobilisation', cycle: 3, kind: 'essai', label: 'Écart volontaire', detail: {} }, [{ asset: 'C', units: 999, from: first, to: 'puits:essai' }])
    await checkBooks(db, 3)
  }), /sans couverture/)
  await assert.rejects(transaction(async db => {
    await db.query("UPDATE campaign SET kind='production'")
    await staffEconomy(db, steward, { operation: 'geler', cycle: '3' })
  }), /campagne d’essai/)
  await assert.rejects(transaction(async db => {
    await db.query("UPDATE campaign SET kind='production'")
    await supplyOrProject(db, steward, { ...reliefOrder('A'), cycle: '3' })
  }), /Les opérations économiques ne sont pas ouvertes pour cette campagne/)
  assert.equal((await authority(pool(), regular, 'varkhan')).read, false)
})
test('E39–E40, E43–E45, E71 · fret local, séquestre, dépôt plein et déchargement groupé', async () => {
  const send = (a: Actor, f: Fields) => transaction(db => freightOrder(db, a, f))
  const f = { id: randomUUID(), cycle: '3', operation: 'préparer', origine: 'ronce', destination: food, v: '3', a: '5', n: '0' }
  await transaction(db => post(db, { id: 'fixture/livraison', kind: 'essai', cycle: 3, label: 'Stock de recette', detail: {} },
    [{ asset: 'V', units: 3, from: 'source:essai', to: first, fief: 'ronce' }]))
  const occupancy = (await storage(pool(), 'ronce', 3)).used.A
  const originA = await stock(first, 'A', 'ronce'), destinationA = await stock(first, 'A'), before = await money(first)
  await assert.rejects(send(regular, f), /mandat/)
  await assert.rejects(send(steward, { ...f, n: '1' }), /huit unités/)
  await assert.rejects(send(steward, { ...f, destination: 'tessyr' }), /même système/)
  await Promise.all([send(steward, f), send(steward, f)])
  assert.equal(await money(first), before - 1)
  assert.equal(await stock(first, 'A', 'ronce'), originA - 5)
  assert.equal((await storage(pool(), 'ronce', 3)).used.A, occupancy)
  await checkFreight(pool())
  await send(deputy, { ...f, operation: 'retirer' })
  assert.equal(await stock(first, 'A', 'ronce'), originA)
  assert.equal(await money(first), before)
  const id = randomUUID()
  await send(steward, { ...f, id })
  await staff(3, 'geler')
  const late = await member('sereim', false)
  assert.equal(await money(personalAccount(late.person)), 0)
  const simulated = await preview(3, 'publier')
  assert.match(simulated.convois[0].résultat, /attente de place/)
  assert.equal((await one(pool(), 'SELECT state FROM eco_freight WHERE id=$1', [id]))!.state, 'préparé')
  await staff(3, 'publier', simulated.hash)
  assert.equal((await one(pool(), 'SELECT state FROM eco_freight WHERE id=$1', [id]))!.state, 'en transit')
  assert.equal(await stock(first, 'A'), destinationA)
  assert.equal(Number((await one(pool(), "SELECT total FROM eco_balances WHERE owner=$1 AND fief='ronce' AND resource='A'", ['transit:' + id]))!.total), 5)
  await staff(4, 'ouvrir', (await preview(4, 'ouvrir')).hash)
  assert.equal(await money(personalAccount(late.person)), 3)
  await transaction(db => post(db, { id: 'fixture/place', kind: 'essai', cycle: 4, label: 'Retrait de recette', detail: {} },
    [{ asset: 'V', units: 3, from: first, to: 'puits:essai', fief: food }]))
  await staff(4, 'geler')
  await transaction(async db=>{
    await db.query('SAVEPOINT essai_course')
    await db.query("INSERT INTO ransom_settings(enabled) VALUES(true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
    await db.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(4,'corsaires','{}') ON CONFLICT DO NOTHING")
    await db.query("UPDATE eco_freight SET protection=1,raid_seed='00000000-0000-4000-8000-000000000007' WHERE id=$1",[id])
    await db.query('SAVEPOINT simulation_course')
    const result=await resolveFreight(db,4)
    assert.match(result[0].résultat,/Attaque pirate/)
    await checkFreight(db)
    await db.query('ROLLBACK TO simulation_course')
    assert.deepEqual(await resolveFreight(db,4),result)
    assert.deepEqual(await resolveFreight(db,4),[])
    await db.query('ROLLBACK TO essai_course')
  })
  const rep = await preview(4, 'publier')
  assert.equal(rep.convois[0].résultat, 'livré')
  await Promise.all([staff(4, 'publier', rep.hash), staff(4, 'publier', rep.hash)])
  assert.equal(await stock(first, 'A'), destinationA + 5)
  assert.equal(await amount("SELECT count(*) n FROM eco_moves WHERE credit='puits:fret-local'"), 1)
  assert.equal(await amount("SELECT count(*) n FROM eco_moves WHERE operation=$1 AND resource='N'", ['fret/départ/' + id]), 0)
  await checkFreight(pool())
})
test('E18, E20, E24 · entrepôt en Expansion et conservation de sa capacité au changement de mode', async () => {
  await pool().query("UPDATE houses SET mode='Expansion' WHERE id='valdrenn'")
  await staff(5, 'ouvrir', (await preview(5, 'ouvrir')).hash)
  await order(steward, { cycle: '5', operation: 'projet', id: randomUUID(), fief: food, modèle: 'entrepôt/entrepôt' })
  assert.deepEqual((await storage(pool(), food, 5)).cap, { V: 20, A: 20, N: 10 })
  await staff(5, 'geler'); await staff(5, 'publier', (await preview(5, 'publier')).hash)
  assert.deepEqual((await storage(pool(), food, 5)).cap, { V: 20, A: 20, N: 10 })
  await pool().query("UPDATE houses SET mode='Conservation' WHERE id='valdrenn'")
  const sim = await preview(6, 'ouvrir')
  await Promise.all([staff(6, 'ouvrir', sim.hash), staff(6, 'ouvrir', sim.hash)])
  assert.deepEqual((await storage(pool(), food, 6)).cap, { V: 30, A: 30, N: 20 })
  assert.equal(await amount("SELECT count(*) n FROM eco_buildings WHERE fief=$1 AND kind='entrepôt'", [food]), 1)
})
test('Sauvegarde avec fonds, projets et offres puis restauration sur une base distincte', async () => {
  const copy = await snapshot(pool())
  assert.ok(copy.data.eco_moves.length > 20)
  await cluster.pg.createDatabase('restauration_economie')
  const target = new pg.Pool({ connectionString: cluster.url.replace(/\/postgres$/, '/restauration_economie') })
  try {
    await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const name of copy.migrations) {
      await target.query(await readFile('migrations/' + name, 'utf8'))
      await target.query('INSERT INTO migrations(name) VALUES($1)', [name])
    }
    await target.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(target, copy)
    assert.deepEqual(await snapshot(target), copy)
    await checkBooks(target, 6)
    await checkFreight(target)
  } finally { await closeTestPool(target) }
})
