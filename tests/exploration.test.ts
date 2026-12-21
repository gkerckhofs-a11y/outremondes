import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { auraBalance } from '../lib/aura'
import { civilTravelAction } from '../lib/civil-travel'
import { one, pool, rows, transaction, type Fields } from '../lib/db'
import { explorationAction, explorationDesk, explorationDetail } from '../lib/exploration'
import { explorationSiteAction } from '../lib/exploration-sites'
import { configureIndividualModule, defaultActivityCosts, type IndividualModule } from '../lib/individual-modules'
import {available,personalAccount,post} from '../lib/economy-ledger'
import { activityPoints } from '../lib/individual-pa'
import { possessionTradeAction } from '../lib/possession-trade'
import { listPossessions, possessionAction } from '../lib/possessions'
import { migrate } from '../lib/setup'
import { amber, freeze, landFixture, makeFixtureActor, publishStep, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>
let explorer: FixtureActor, partner: FixtureActor, outsider: FixtureActor, soldier: FixtureActor
let model: string

const cycle = '1'
const staffAction = (f: Fields) => transaction(db => explorationSiteAction(db, fixture.staff, f))
const action = (who: FixtureActor, f: Fields) => transaction(db => explorationAction(db, who, f))
const voyage = (who: FixtureActor, f: Fields) => transaction(db => civilTravelAction(db, who, f))
const configure = (module: IndividualModule, enabled = true) => transaction(db => configureIndividualModule(db, fixture.staff, {
  module, actif: enabled ? 'oui' : 'non', dotation: '14', tarifLocal: '1', tarifPorte: '1', minutesLocal: '10', minutesPorte: '15',
  ...Object.fromEntries(Object.entries(defaultActivityCosts).map(([kind, cost]) => ['cout_' + kind, String(cost)])),
}))

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  fixture = await landFixture()
  explorer = await makeFixtureActor(amber, 'Exploratrice des vergers', ['CARTOGRAPHIE', 'ANALYSE', 'NAVIGATION'])
  partner = await makeFixtureActor(amber, 'Explorateur des serres', ['CARTOGRAPHIE', 'ANALYSE', 'NAVIGATION'])
  outsider = await makeFixtureActor(amber, 'Explorateur parti en voyage', ['CARTOGRAPHIE', 'ANALYSE', 'NAVIGATION'])
  soldier = await makeFixtureActor(amber, 'Courtisan cartographe', ['CARTOGRAPHIE'])
  await pool().query("UPDATE people SET profession='EXPLORATEUR' WHERE id=ANY($1::uuid[])", [[explorer.person, partner.person, outsider.person]])
  await pool().query("UPDATE people SET profession='COURTISAN' WHERE id=$1", [soldier.person])
  for (const person of [outsider, partner]) await pool().query(
    "INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,'Base du scénario d’essai')",
    [person.person, { crédits: 3 }])
  for (const module of ['pa', 'possessions', 'voyages', 'exploration'] as const) await configure(module)
  await publishStep(fixture.staff, 1, 'ouvrir')
  for (const person of [explorer, partner, soldier]) await voyage(person, { operation: 'se-localiser', cycle, monde: 'ilyne' })
  await voyage(outsider, { operation: 'se-localiser', cycle, monde: 'ronce' })

  model = randomUUID()
  await transaction(async db => {
    await possessionAction(db, fixture.staff, { operation: 'créer-modèle', modele: model,
      nom: 'Racine de vie témoin', categorie: 'composant-biologique', description: 'Un modèle ordinaire du pilote.',
      rarete: 'Commun', empilable: 'oui', legalite: 'licite', cessible: 'oui' })
    await possessionAction(db, fixture.staff, { operation: 'publier-modèle', modele: model, version: '1', revision: '1' })
  })
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

function prepare(site: string, extra: Fields = {}): Fields {
  return { operation: 'préparer', site, monde: 'ilyne', titre: 'Terrasses des vergers',
    description: 'Le passage se partage devant les serres.', visibilite: 'public', protege: 'non', capacite: '4',
    version: '0', revision: '0', etape1: 'Quel versant inspecter ?',
    choix1a: 'Suivre l’escalier humide', issue1a: 'Étape un, sentinelle des marches.',
    choix1b: 'Relever la terrasse haute', issue1b: 'Étape un, sentinelle de la terrasse.',
    etape2: 'Comment traiter la découverte ?',
    choix2a: 'Prélever un échantillon', issue2a: 'Étape deux, sentinelle de récolte.', modele2a: `${model}/1`, quantite2a: '2',
    choix2b: 'Consigner sans prélever', issue2b: 'Étape deux, sentinelle du retrait.', ...extra }
}
const publish = (site: string, n = '1') => staffAction({ operation: 'publier', site, version: n, revision: '1' })
async function site(fields: Fields = {}) {
  const id = randomUUID()
  await staffAction(prepare(id, fields))
  await publish(id)
  return id
}
const depart = (who: FixtureActor, site: string, id = randomUUID(), activeCycle = cycle, version = '1') =>
  action(who, { operation: 'partir', site, id, cycle: activeCycle, version })
const decide = (who: FixtureActor, id: string, revision: number, choix: 'a' | 'b') =>
  action(who, { operation: 'choisir', id, version: String(revision), choix })

test('Le métier, la présence réelle et les droits d’un site protégé sont vérifiés avant tout débit de PA', async () => {
  const secret = await site({ visibilite: 'private', protege: 'oui', titre: 'Passage confidentiel des serres' })
  await pool().query("UPDATE fiefs SET controller=$1 WHERE id='ilyne'", [amber])
  assert.ok(!(await explorationDesk(pool(), explorer))?.sites.some(s => s.id === secret))
  await assert.rejects(depart(explorer, secret), { code: 'expédition-site' })
  await staffAction({ operation: 'confier', site: secret, personne: explorer.person })
  assert.equal((await explorationDesk(pool(), explorer))?.sites.find(s => s.id === secret)?.canStart, false)
  await assert.rejects(depart(explorer, secret), { code: 'expédition-site' })

  await transaction(db => explorationSiteAction(db, fixture.lord, { operation: 'autoriser', site: secret, personne: explorer.person }))
  assert.equal((await explorationDesk(pool(), explorer))?.sites.find(s => s.id === secret)?.canStart, true)
  const publicSite = await site()
  await assert.rejects(depart(soldier, publicSite), { code: 'expédition-métier' })
  await assert.rejects(depart(outsider, publicSite), { code: 'expédition-localisation' })

  const trip = randomUUID()
  await voyage(outsider, { operation: 'préparer', id: trip, cycle, destination: 'ilyne', itineraire: 'meros', compte: 'personnel' })
  await voyage(outsider, { operation: 'confirmer', id: trip, cycle })
  await assert.rejects(depart(outsider, publicSite), { code: 'expédition-localisation' })
  assert.equal((await activityPoints(pool(), 1, explorer.person))?.spent, 0)
  assert.equal((await activityPoints(pool(), 1, outsider.person))?.spent, 0)

  const id = randomUUID()
  await depart(explorer, secret, id)
  await transaction(db => explorationSiteAction(db, fixture.lord, { operation: 'retirer-autorisation', site: secret, personne: explorer.person }))
  assert.equal((await explorationDetail(pool(), explorer, id))?.canChoose, false)
  await assert.rejects(decide(explorer, id, 1, 'a'), { code: 'expédition-site' })
  const cancel = { operation: 'abandonner', id, version: '1' }
  await action(explorer, cancel)
  await action(explorer, cancel)
  assert.equal((await explorationDetail(pool(), explorer, id))?.state, 'abandonnée')
  assert.equal((await activityPoints(pool(), 1, explorer.person))?.spent, 2)
})

let completed: string
test('Le carnet épingle la version, reprend les choix et livre une seule fois après la dernière étape', async () => {
  const original = await site({ capacite: '1' }), id = randomUUID()
  completed = id
  const before = {
    wiki: await one(pool(), 'SELECT count(*)::int AS n FROM works'),
    atlas: await one(pool(), "SELECT holder,controller,kind FROM fiefs WHERE id='ilyne'"),
  }
  await depart(explorer, original, id)
  await depart(explorer, original, id)
  assert.equal((await activityPoints(pool(), 1, explorer.person))?.spent, 4)
  assert.equal((await explorationDesk(pool(), explorer))?.expeditions.find(e => e.id === id)?.step, 0)
  assert.equal(await explorationDetail(pool(), partner, id), null)
  assert.equal((await explorationDesk(pool(), partner))?.sites.find(s => s.id === original)?.canStart, false)
  await assert.rejects(depart(partner, original), { code: 'expédition-quotas' })
  await assert.rejects(voyage(explorer, { operation: 'préparer', id: randomUUID(), cycle, destination: 'ronce',
    itineraire: 'meros', compte: 'personnel' }), { code: 'présence' })
  const initial = await explorationDetail(pool(), explorer, id)
  assert.equal(initial?.choices.length, 2)
  assert.doesNotMatch(JSON.stringify(initial), /sentinelle|Prélever|m[a]teriau/i)
  await decide(explorer, id, 1, 'a')
  await decide(explorer, id, 1, 'a')
  await assert.rejects(decide(explorer, id, 1, 'b'), { code: 'expédition-version' })
  assert.deepEqual(await listPossessions(pool(), explorer.person), [])

  await staffAction(prepare(original, { etape2: 'Seconde publication éditée ?', issue2a: 'Texte nouveau.' }))
  await publish(original, '2')
  const resumed = await explorationDetail(pool(), explorer, id)
  assert.equal(resumed?.prompt, 'Comment traiter la découverte ?')
  assert.deepEqual(resumed?.results.map(choice => choice.outcome), ['Étape un, sentinelle des marches.'])
  assert.doesNotMatch(JSON.stringify(resumed), /sentinelle de récolte|Seconde publication éditée/i)

  await Promise.all([decide(explorer, id, 2, 'a'), decide(explorer, id, 2, 'a')])
  const done = await explorationDetail(pool(), explorer, id)
  assert.equal(done?.state, 'terminée')
  assert.equal(done?.step, 2)
  assert.equal(done?.results[1].outcome, 'Étape deux, sentinelle de récolte.')
  assert.equal(done?.canChoose, false)
  assert.equal(done?.finds.length, 1)
  assert.equal(done?.finds[0].quantity, 2)
  const [collected] = await listPossessions(pool(), explorer.person)
  assert.equal(collected.id, done?.finds[0].item)
  assert.equal(collected.quantity, 2)
  assert.equal(collected.name, 'Racine de vie témoin')
  assert.equal(collected.provenance, 'Collecte lors d’une expédition')
  assert.equal((await activityPoints(pool(), 1, explorer.person))?.spent, 4)
  assert.deepEqual(await one(pool(), 'SELECT count(*)::int AS n FROM works'), before.wiki)
  assert.deepEqual(await one(pool(), "SELECT holder,controller,kind FROM fiefs WHERE id='ilyne'"), before.atlas)
  await assert.rejects(depart(explorer, original, randomUUID(), cycle, '2'), { code: 'expédition-quotas' })
})

test('Un partage nommé ouvre les résultats, masque le registre de possession puis peut être retiré', async () => {
  assert.equal(await explorationDetail(pool(), partner, completed), null)
  const share = { operation: 'partager', id: completed, destinataire: partner.person }
  await action(explorer, share)
  await action(explorer, share)
  const report = await explorationDetail(pool(), partner, completed)
  assert.equal(report?.shared, true)
  assert.equal(report?.canChoose, false)
  assert.equal(report?.canShare, false)
  assert.equal(report?.finds[0].item, null)
  assert.equal(report?.finds[0].quantity, 2)
  assert.equal(report?.results[1].outcome, 'Étape deux, sentinelle de récolte.')
  assert.equal(await explorationDetail(pool(), soldier, completed), null)
  await assert.rejects(action(partner, { operation: 'retirer-partage', id: completed, destinataire: partner.person }),
    { code: 'expédition-référence' })
  await pool().query('INSERT INTO social_blocks VALUES($1,$2)', [partner.id, explorer.id])
  assert.equal(await explorationDetail(pool(), partner, completed), null)
  await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2', [partner.id, explorer.id])
  assert.equal((await explorationDesk(pool(), partner))?.expeditions.some(e => e.id === completed && e.shared), true)
  await action(explorer, { ...share, operation: 'retirer-partage' })
  assert.equal(await explorationDetail(pool(), partner, completed), null)
})

test('La vente par missive transmet le lot récolté sans livrer le nom d’un site secret', async () => {
  const hiddenTitle = 'Verger secret du Banc d’Azur'
  const field = await site({ titre: hiddenTitle, visibilite: 'private' }), id = randomUUID()
  await staffAction({ operation: 'confier', site: field, personne: explorer.person })
  await depart(explorer, field, id)
  await decide(explorer, id, 1, 'b')
  await decide(explorer, id, 2, 'a')
  const found = (await explorationDetail(pool(), explorer, id))?.finds[0]
  assert.ok(found?.item)
  const trade = randomUUID()
  await transaction(db => possessionTradeAction(db, explorer, {
    id: trade, operation: 'proposer', cycle, mode: 'vente', visibilite: 'privée', objet: found.item!,
    destinataire: partner.person, quantite: '2', credits: '1', message: 'Composants récoltés à remettre au destinataire.',
  }))
  await transaction(db => possessionTradeAction(db, partner, { id: trade, cycle, operation: 'accepter' }))
  const purchased = (await listPossessions(pool(), partner.person)).find(p => p.id === found.item)
  assert.equal(purchased?.provenance, 'Collecte lors d’une expédition')
  assert.equal(purchased?.lastPrice?.amount, 1)
  assert.ok(!JSON.stringify(purchased).includes(hiddenTitle))
  assert.equal(await explorationDetail(pool(), partner, id), null)
  assert.deepEqual((await explorationDetail(pool(), explorer, id))?.finds, [{ item: null, quantity: 2 }])
})

test('Sans Maison : exploration, trouvaille et vente personnelles sans accès au site protégé',async()=>{
  await pool().query("UPDATE launch_v54 SET mode='public'")
  const independent=await makeFixtureActor(amber,'Explorateur sans Maison',['CARTOGRAPHIE','ANALYSE','NAVIGATION'])
  await transaction(async db=>{
    await db.query('DELETE FROM seats WHERE account=$1',[independent.id])
    await db.query("UPDATE people SET house=NULL,active_at=now(),profession='EXPLORATEUR' WHERE id=$1",[independent.person])
  })
  const buyer=await makeFixtureActor(amber,'Acheteur indépendant')
  await transaction(async db=>{
    await db.query('DELETE FROM seats WHERE account=$1',[buyer.id])
    await db.query("UPDATE people SET house=NULL,active_at=now(),published=true WHERE id=$1",[buyer.person])
    await db.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,'Base du scénario d’essai')",[buyer.person,{crédits:3}])
    await post(db,{id:'recette-sans/'+buyer.person,cycle:1,kind:'dotation',label:'Recette',detail:{}},[{asset:'C',units:3,from:'source:recette',to:personalAccount(buyer.person)}])
  })
  await voyage(independent,{operation:'se-localiser',cycle,monde:'ilyne'})
  const protectedSite=await site({protege:'oui'})
  await assert.rejects(depart(independent,protectedSite),{code:'expédition-site'})
  const id=randomUUID(),publicSite=await site()
  await depart(independent,publicSite,id)
  await decide(independent,id,1,'a')
  await decide(independent,id,2,'a')
  const result=await explorationDetail(pool(),independent,id)
  assert.equal(result?.state,'terminée')
  assert.equal(result?.finds[0].quantity,2)
  const before=await available(pool(),personalAccount(independent.person),'C')
  const trade=randomUUID()
  await transaction(db=>possessionTradeAction(db,independent,{id:trade,operation:'proposer',cycle,mode:'vente',visibilite:'privée',objet:result!.finds[0].item!,destinataire:buyer.person,quantite:'2',credits:'1',message:'Vente personnelle'}))
  await transaction(db=>possessionTradeAction(db,buyer,{id:trade,cycle,operation:'accepter'}))
  assert.equal(await available(pool(),personalAccount(independent.person),'C'),before+1)
  assert.equal((await listPossessions(pool(),buyer.person))[0].quantity,2)
  assert.equal((await activityPoints(pool(),1,independent.person))?.spent,2)
  await pool().query("UPDATE launch_v54 SET mode='legacy'")
})

test('Une expédition engagée se termine sans redébit pendant le cycle suivant, avec les départs fermés', async () => {
  const field = await site(), id = randomUUID()
  const existing = (await listPossessions(pool(), partner.person)).map(item => item.id)
  await depart(partner, field, id)
  await decide(partner, id, 1, 'b')
  await configure('exploration', false)
  await freeze(fixture.staff, 1)
  await publishStep(fixture.staff, 1, 'publier')
  await publishStep(fixture.staff, 2, 'ouvrir')
  assert.equal((await explorationDesk(pool(), partner))?.enabled, false)
  await assert.rejects(depart(explorer, field, randomUUID(), '2'), { code: 'expédition-cycle' })
  assert.equal((await explorationDetail(pool(), partner, id))?.canChoose, true)
  await decide(partner, id, 2, 'b')
  assert.equal((await explorationDetail(pool(), partner, id))?.state, 'terminée')
  assert.deepEqual((await listPossessions(pool(), partner.person)).map(item => item.id), existing)
  assert.equal((await activityPoints(pool(), 2, partner.person))?.spent, 0)
  assert.deepEqual(await rows(pool(), 'SELECT cycle,pa_cost FROM pro_slots WHERE ref=$1', [id]), [{ cycle: 1, pa_cost: 2 }])
})

test('Une restauration indépendante retrouve les étapes, les trouvailles et les partages révoqués', async () => {
  const copy = await snapshot(pool()), target = await startCluster(), dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const name of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + name, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [name])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const restored = await snapshot(dest)
    for (const table of ['individual_expeditions', 'individual_expedition_choices', 'individual_expedition_shares']) {
      assert.ok(copy.data[table].length > 0)
      assert.deepEqual(restored.data[table], copy.data[table], table)
    }
    assert.equal((await explorationDetail(dest, explorer, completed))?.state, 'terminée')
    assert.equal(await explorationDetail(dest, partner, completed), null)
  } finally {
    await closeTestPool(dest)
    await target.stop()
  }
})

test('Les petits sites et carnets restent gratuits sous Aura avec les quotas existants', async () => {
  await configure('pa', false)
  await configure('exploration', true)
  await pool().query("DELETE FROM individual_cycle_modules WHERE cycle=2 AND module='pa'")
  await pool().query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(2,'exploration','{}')")
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  const firstSite = await site(), secondSite = await site()
  const desk = await explorationDesk(pool(), partner)
  assert.equal(desk?.auraFree, true)
  assert.equal(desk?.sites.find(s => s.id === firstSite)?.canStart, true)
  const id = randomUUID()
  await depart(partner, firstSite, id, '2')
  assert.equal((await explorationDetail(pool(), partner, id))?.auraFree, true)
  await decide(partner, id, 1, 'b')
  await decide(partner, id, 2, 'b')
  assert.equal((await explorationDetail(pool(), partner, id))?.state, 'terminée')
  assert.equal((await explorationDesk(pool(), partner))?.sites.find(s => s.id === secondSite)?.canStart, true)
  const second=randomUUID()
  await depart(partner,secondSite,second,'2')
  assert.equal((await explorationDetail(pool(),partner,second))?.auraFree,true)
  await assert.rejects(depart(partner,firstSite,randomUUID(),'2'),{code:'expédition-en-cours'})
  assert.deepEqual(await one(pool(), 'SELECT pa_cost,aura_free FROM individual_expeditions WHERE id=$1', [id]),
    { pa_cost: 0, aura_free: true })
  assert.deepEqual(await rows(pool(), 'SELECT * FROM pro_slots WHERE ref=$1', [id]), [])
  assert.deepEqual(await rows(pool(), 'SELECT * FROM pro_slots WHERE ref=$1', [second]), [])
  assert.equal((await auraBalance(pool(), partner, partner.person))?.total, 0)
})
