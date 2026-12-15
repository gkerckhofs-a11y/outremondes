import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { civilPresence, civilTravelAction, civilTravelDesk, civilTravelPreview, civilTravelMap, civilLocationSummary, settleOwnCivilArrival, type TravelPreview, resolveCivilJourneys } from '../lib/civil-travel'
import { one, pool, transaction, type Actor, type Db, type Fields } from '../lib/db'
import { available, checkBooks, houseAccount, personalAccount, post } from '../lib/economy-ledger'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let staff: Actor
const porters = 'guilde:passeurs'
const play = (actor: Actor, f: Fields, cycle = 1) =>
  transaction((db) => civilTravelAction(db, actor, { ...f, cycle: String(cycle) }))
const desk = (actor: Actor, destination?: string) => civilTravelDesk(pool(), actor, destination)
const money = (owner: string) => available(pool(), owner, 'C')
const localize = (actor: Actor, monde = 'ilyne') => play(actor, { operation: 'se-localiser', monde })
const quote = (destination = 'ronce', itineraire = 'meros', compte = 'personnel') =>
  ({ operation: 'préparer', id: randomUUID(), destination, itineraire, compte })
const confirm = (actor: Actor, id: string, cycle = 1) => play(actor, { operation: 'confirmer', id }, cycle)
const cancel = (actor: Actor, id: string, cycle = 1) => play(actor, { operation: 'annuler', id }, cycle)

async function fund(db: Db, owner: string, credits: number) {
  await post(db, {
    id: 'dotation-voyage/' + randomUUID(), cycle: 1, kind: 'dotation', label: 'Soutien de recette', detail: { owner },
  }, [{ asset: 'C', units: credits, from: 'source:recette', to: owner }])
}

async function member(db: Db, house: string, name: string, credits = 0) {
  const id = randomUUID(), person = randomUUID()
  await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,$3,'essai','pilote',true)",
    [id, id + '@example.test', name])
  await db.query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')", [id, house])
  await db.query("INSERT INTO people(id,account,house,state,sheet) VALUES($1,$2,$3,'actif',$4)", [person, id, house, { nom: name }])
  if (credits) await fund(db, personalAccount(person), credits)
  return { id, person, elevated: false }
}

const player = (name: string, credits = 10) => transaction((db) => member(db, 'valdrenn', name, credits))

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
  await transaction(async (db) => {
    staff = { ...await member(db, 'valdrenn', 'Régie des Portes'), elevated: true }
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
    const noCycle=await civilTravelMap(db,staff)
    assert.ok(noCycle, 'La consultation personnelle reste ouverte avant le premier cycle')
    assert.equal(noCycle.cycle,0)
    assert.equal(noCycle.enabled,false)
    assert.equal(noCycle.canBook,false)
    assert.equal(noCycle.origin,null)
    assert.ok(noCycle.worlds.some(w=>w.id==='ilyne'))
    assert.ok(noCycle.worlds.every(w=>w.routes.length===0))
    assert.deepEqual(noCycle.quotes,[])
    assert.deepEqual(noCycle.finance,[])
    await assert.rejects(civilTravelAction(db,staff,{operation:'se-localiser',cycle:'0',monde:'ilyne'}),{code:'cycle'})
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    await configureIndividualModule(db, staff, { module: 'voyages', actif: 'oui' })
    await snapshotIndividualModules(db, 1)
  })
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

test('La carte privée reprend les tarifs du bureau sans devis, paiement ni historique', async () => {
  const p = await player('Voyageuse de l’Observatoire')
  const before = await civilTravelPreview(pool(), p)
  assert.ok(before?.worlds.some(w => w.id === 'ilyne'))
  assert.equal(before?.origin, null)
  assert.ok(before?.worlds.every(w => !w.routes.length))
  await localize(p)
  const preview = await civilTravelPreview(pool(), p)
  assert.equal(preview?.origin?.id, 'ilyne')
  assert.deepEqual(Object.keys(preview!).sort(), ['origin', 'worlds'])
  assert.deepEqual(preview?.worlds.find(w => w.id === 'ilyne')?.routes, [])
  for (const id of ['ronce', 'asterne']) {
    const target: TravelPreview['worlds'][number] | undefined = preview?.worlds.find(w => w.id === id)
    const office = await desk(p, id)
    assert.ok(target && target.routes.length > 0)
    assert.deepEqual(target.routes, office?.routes.map(({ systems, kind, fare, minutes }) => ({ systems, kind, fare, minutes })))
    assert.equal(office?.journeys.length, 0)
  }
  assert.equal(await money(personalAccount(p.person)), 10)
})

test('Mon Nexus et la carte privée reflètent la position réelle et la réservation', async () => {
  const p = await player('Voyageur du Nexus')
  const other = await player('Voyageur indépendant')
  assert.equal(await civilLocationSummary(pool(),p),null)
  assert.equal((await civilTravelMap(pool(),p))?.origin,null)
  await localize(p)
  assert.equal((await civilLocationSummary(pool(),p))?.world,'ilyne')
  assert.equal((await civilTravelMap(pool(),other))?.origin,null)
  const f=quote()
  await play(p,f)
  assert.equal((await civilTravelMap(pool(),p))?.quotes[0].id,f.id)
  assert.equal((await civilTravelMap(pool(),other))?.quotes.length,0)
  await confirm(p,f.id)
  const location=await civilLocationSummary(pool(),p)
  assert.equal(location?.tripId,f.id)
  assert.ok(location?.departedAt && location?.arrivalAt)
  const active=await civilTravelMap(pool(),p)
  assert.equal(active?.current?.id,f.id)
  assert.equal(active?.canBook,false)
  assert.equal((await civilPresence(pool(),p.person)).world,null)
  await cancel(p,f.id)
  assert.equal((await civilTravelMap(pool(),p))?.origin?.id,'ilyne')
  assert.equal((await civilTravelMap(pool(),p))?.history[0].state,'annulé')
})

test('La première localisation est unique et les devis suivent les itinéraires connus de l’Atlas', async () => {
  const p = await player('Voyageuse des Portes')
  assert.equal((await desk(p))?.canBook, true)
  assert.equal((await civilPresence(pool(), p.person)).world, null)
  await assert.rejects(localize(p, 'monde-non-publié'), { code: 'localisation' })
  assert.equal(await localize(p), 'localisé')
  assert.equal(await localize(p), 'localisé')
  await assert.rejects(localize(p, 'ronce'), { code: 'localisation' })
  assert.equal((await civilPresence(pool(), p.person)).world, 'ilyne')
  await pool().query(`INSERT INTO reception_passages(suzerain,destination,functional,permitted,reason)
    VALUES('valdrenn','Halys',false,false,'Restriction aux réservations de la Maison')
    ON CONFLICT(suzerain,destination) DO UPDATE SET functional=false,permitted=false`)
  const routes = (await desk(p, 'asterne'))?.routes
  assert.deepEqual(routes?.map(({ key, fare, minutes }) => [key, fare, minutes]).sort(),
    [['meros,halys,kareth,orvane', 3, 55], ['meros,solance,astrea,orvane', 3, 55]])
  assert.deepEqual((await desk(p, 'ronce'))?.routes.map(({ key, fare, minutes }) => [key, fare, minutes]),
    [['meros', 1, 10]])
  await assert.rejects(play(p, quote('asterne', 'meros,orvane')), { code: 'itinéraire' })
  const slow = quote('asterne', 'meros,solance,astrea,orvane')
  assert.equal(await play(p, slow), 'devis')
  assert.equal(await play(p, slow), 'devis')
  await assert.rejects(play(p, { ...slow, itineraire: 'meros,halys,kareth,orvane' }), { code: 'référence' })
  assert.equal(await money(personalAccount(p.person)), 10)
  assert.equal((await desk(p))?.quotes[0].fare, 3)
})

test('Une seule confirmation réserve des crédits, et une annulation avant échéance rembourse exactement', async () => {
  const p = await player('Messagère des Portes'), other = await player('Voyageur tiers')
  await localize(p)
  const local = quote(), gates = quote('asterne', 'meros,halys,kareth,orvane')
  await play(p, local)
  await play(p, gates)
  assert.deepEqual((await desk(other))?.quotes, [])
  await assert.rejects(confirm(other, local.id), { code: 'voyage' })
  const attempts = await Promise.allSettled([confirm(p, local.id), confirm(p, gates.id)])
  assert.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1)
  const won = attempts[0].status === 'fulfilled' ? local : gates
  const fare = won === local ? 1 : 3
  assert.equal(await confirm(p, won.id), 'en cours')
  assert.equal(await money(personalAccount(p.person)), 10 - fare)
  assert.equal(await money(porters), 0)
  const progress = await civilPresence(pool(), p.person)
  assert.equal(progress.world, null)
  assert.equal(progress.enRoute, true)
  assert.equal(await civilTravelPreview(pool(), p), null)
  assert.equal(progress.tripId, won.id)
  assert.ok(progress.arrivalAt)
  assert.equal(await cancel(p, won.id), 'annulé')
  assert.equal(await cancel(p, won.id), 'annulé')
  assert.equal((await civilPresence(pool(), p.person)).world, 'ilyne')
  assert.equal(await money(personalAccount(p.person)), 10)
  const movements = await one(pool(), 'SELECT count(*)::int AS n FROM eco_moves WHERE operation LIKE $1',
    ['voyage-civil/' + won.id + '/%'])
  assert.equal(movements?.n, 2)
})

test('Les trésoreries mandatées sont contrôlées au départ et une expédition active interdit le voyage', async () => {
  const p = await player('Exploratrice mandatée')
  const house = houseAccount('valdrenn')
  const guild = 'guilde:explorateurs'
  await localize(p)
  await assert.rejects(play(p, quote('ronce', 'meros', 'maison')), { code: 'mandat' })
  await assert.rejects(play(p, quote('ronce', 'meros', guild)), { code: 'mandat' })
  await transaction(async (db) => {
    await fund(db, house, 6)
    await fund(db, guild, 5)
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance','valdrenn')", [p.id])
    await db.query(`INSERT INTO pro_mandates(person,role,scope,source,registrar,until_at)
      VALUES($1,'trésor-guilde','explorateurs','Acte de recette',$2,statement_timestamp()+interval '10 days')`, [p.person, staff.id])
  })
  assert.deepEqual((await desk(p))?.finance.map(({ id }) => id), ['personnel', 'maison', guild])
  const collective = quote('ronce', 'meros', 'maison')
  await play(p, collective)
  await pool().query("DELETE FROM mandates WHERE account=$1 AND role='intendance'", [p.id])
  await assert.rejects(confirm(p, collective.id), { code: 'mandat' })
  assert.equal(await money(house), 6)

  const subsidized = quote('ronce', 'meros', guild)
  await play(p, subsidized)
  const site = randomUUID(), expedition = randomUUID()
  await transaction(async (db) => {
    await db.query("INSERT INTO exploration_sites(id,fief,created_by) VALUES($1,'ilyne',$2)", [site, staff.id])
    await db.query(`INSERT INTO exploration_site_versions(site,version,title,description,visibility,protected,capacity,steps,published_at)
      VALUES($1,1,'Vestige','Essai de présence','public',false,2,'[{},{}]',statement_timestamp())`, [site])
    await db.query(`INSERT INTO individual_expeditions(id,person,site,site_version,world,title,cycle,pa_cost)
      VALUES($1,$2,$3,1,'ilyne','Vestige',1,2)`, [expedition, p.person, site])
  })
  assert.equal((await desk(p))?.expeditionActive, true)
  assert.equal(await civilTravelPreview(pool(), p), null)
  await assert.rejects(play(p, quote()), { code: 'présence' })
  await assert.rejects(confirm(p, subsidized.id), { code: 'présence' })
  await pool().query("UPDATE individual_expeditions SET state='abandonnée',ended_at=statement_timestamp() WHERE id=$1", [expedition])
  assert.equal(await confirm(p, subsidized.id), 'en cours')
  assert.equal(await money(guild), 4)
  assert.equal(await money(personalAccount(p.person)), 10)
  await cancel(p, subsidized.id)
  assert.equal(await money(guild), 5)
})

test('L’arrivée et le remboursement hors cycle restent durables, sans écriture rétroactive ni Nacre', async () => {
  const p = await player('Pilote hors cycle'), refund = await player('Voyageuse qui renonce')
  const self = await player('Voyageuse qui actualise')
  await localize(p)
  await localize(refund)
  await localize(self)
  const arrival = quote(), cancelled = quote('asterne', 'meros,halys,kareth,orvane'), refresh = quote()
  await play(p, arrival)
  await play(refund, cancelled)
  await play(self, refresh)
  await confirm(p, arrival.id)
  await confirm(refund, cancelled.id)
  await confirm(self, refresh.id)
  const follow = { operation: 'actualiser', id: refresh.id }
  await assert.rejects(play(p, follow), { code: 'voyage' })
  assert.equal(await play(self, follow), 'en cours')
  assert.equal(await money(porters), 0)
  await transaction(async (db) => {
    await db.query(`UPDATE civil_journeys SET departed_at=statement_timestamp()-interval '11 minutes',
      arrives_at=statement_timestamp()-interval '1 minute' WHERE id=ANY($1::uuid[])`, [[arrival.id, refresh.id]])
    await db.query("UPDATE eco_cycles SET state='publié' WHERE number=1")
    await db.query('UPDATE accounts SET suspended=true WHERE id=$1', [p.id])
  })
  await Promise.all([transaction(db=>settleOwnCivilArrival(db,self)),transaction(db=>settleOwnCivilArrival(db,self))])
  assert.equal((await civilLocationSummary(pool(),self))?.tripId,null)
  assert.equal((await civilLocationSummary(pool(),self))?.world,'ronce')
  assert.deepEqual(await Promise.all([play(self, follow), play(self, follow)]), ['arrivé', 'arrivé'])
  assert.equal((await civilPresence(pool(), self.person)).world, 'ronce')
  assert.equal(await money(porters), 1)
  assert.equal(await transaction((db) => resolveCivilJourneys(db, 1)), 0)
  assert.equal(await transaction((db) => resolveCivilJourneys(db, null)), 1)
  assert.equal(await transaction((db) => resolveCivilJourneys(db, null)), 0)
  assert.equal((await civilPresence(pool(), p.person)).world, 'ronce')
  assert.equal(await money(porters), 2)
  const paid = await one(pool(), 'SELECT cycle FROM eco_operations WHERE id=$1', ['voyage-civil/' + arrival.id + '/régler'])
  assert.ok(paid)
  assert.equal(paid.cycle, null)
  await pool().query('UPDATE accounts SET suspended=false WHERE id=$1', [p.id])
  assert.equal(await confirm(p, arrival.id), 'arrivé')
  assert.equal(await localize(p), 'localisé')
  assert.equal((await civilPresence(pool(), p.person)).world, 'ronce')
  assert.equal(await cancel(refund, cancelled.id), 'annulé')
  assert.equal(await money(personalAccount(refund.person)), 10)
  assert.equal((await one(pool(), 'SELECT cycle FROM eco_operations WHERE id=$1', ['voyage-civil/' + cancelled.id + '/rendre']))?.cycle, null)
  assert.equal((await one(pool(), 'SELECT count(*)::int AS n FROM eco_moves WHERE resource<>$1', ['C']))?.n, 0)
  await checkBooks(pool(), 1)
})
