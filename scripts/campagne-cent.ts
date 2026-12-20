import assert from 'node:assert/strict'
import { firstArmy, opal, warrant, order, b1, amber, freeze, landFixture, makeFixtureActor, publishStep, type FixtureActor } from '../tests/campagne-terrestre'
import { civilTravelAction, resolveCivilJourneys } from '../lib/civil-travel'
import { closeTestPool, startCluster } from '../tests/cluster'
import { explorationAction, explorationDetail } from '../lib/exploration'
import { explorationSiteAction } from '../lib/exploration-sites'
import { listPossessions, possessionAction } from '../lib/possessions'
import { migrate } from '../lib/setup'
import { one, rows, type Actor, pool, transaction, type Fields } from '../lib/db'
import { politicalAction, settlePolitics } from '../lib/politics'
import { possessionTradeAction } from '../lib/possession-trade'
import { randomUUID } from 'node:crypto'
import {available,checkBooks,houseAccount} from '../lib/economy-ledger'
import {awardAura} from '../lib/aura'
import {configureIndividualModule,defaultActivityCosts,type IndividualModule} from '../lib/individual-modules'

import {play,greffe} from '../tests/campagne-professions'
import {warAuraAction} from '../lib/war-aura'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>
let model: string
let cycle = '1'
const staffAction = (f: Fields) => transaction(db => explorationSiteAction(db, fixture.staff, f))
const action = (who: FixtureActor, f: Fields) => transaction(db => explorationAction(db, who, f))
const voyage = (who: FixtureActor, f: Fields) => transaction(db => civilTravelAction(db, who, f))
const configure = (module: IndividualModule, enabled = true) => transaction(db => configureIndividualModule(db, fixture.staff, {
  module, actif: enabled ? 'oui' : 'non', dotation: '14', tarifLocal: '1', tarifPorte: '1', minutesLocal: '10', minutesPorte: '15',
  ...Object.fromEntries(Object.entries(defaultActivityCosts).map(([kind, cost]) => ['cout_' + kind, String(cost)])),
}))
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
const command = (actor: Actor, operation: string, document: string, extra: Fields={}) =>
  transaction(db=>politicalAction(db,actor,{operation,document,...extra}))
const polls = (id: string) => rows(pool(),'SELECT * FROM political_polls WHERE document=$1 ORDER BY constituency',[id])
const state = async (id: string) => (await one(pool(),'SELECT state FROM political_texts WHERE id=$1',[id]))!.state
async function closePolls(id: string) {
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 second' WHERE document=$1",[id])
  await transaction(settlePolitics)
}
const mode=process.argv[2]??'--guerre'
assert.ok(['--paix','--guerre','--reserve'].includes(mode))
const peace=mode==='--paix',reserve=mode==='--reserve'
cluster=await startCluster()
Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_SOUFFLE:'1',MAIL_MODE:'file'})
const db=pool()
try {
  await migrate()
  fixture=await landFixture()
  const {lord,other,member,officer,deputy,staff}=fixture
  // La régie technique ne participe à aucun des deux collèges électoraux.
  await db.query("DELETE FROM seats WHERE account=$1",[staff.id])
  // Un seul paramètre change dans le scénario de ravitaillement.
  if(reserve) await db.query(
    "UPDATE grants SET goods=jsonb_set(goods,'{vivres}','5') WHERE kind='premier-fief' AND beneficiary=$1",[amber])
  const players=[lord,other,officer,deputy,member]
  for(let i=0;i<95;i++)players.push(await makeFixtureActor(i<46?amber:opal,'Pilote '+i,i<10?['CARTOGRAPHIE','ANALYSE','NAVIGATION']:[]))
  const explorers=players.slice(5,15),buyers=players.slice(-10)
  await db.query("UPDATE houses SET listed=true WHERE id=ANY($1)",[[amber,opal]])
  await db.query("UPDATE people SET published=true WHERE id=ANY($1)",[players.map(p=>p.person)])
  await db.query("UPDATE people SET profession='EXPLORATEUR' WHERE id=ANY($1)",[explorers.map(p=>p.person)])
  await db.query(`INSERT INTO grants(kind,beneficiary,goods,source) SELECT 'personnage',id::text,'{"crédits":3}','Campagne isolée' FROM people WHERE id=ANY($1)`,[players.map(p=>p.person)])
  await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  for(const module of ['possessions','voyages','exploration'] as const) await configure(module)
  model = randomUUID()
  await transaction(async db => {
    await possessionAction(db, fixture.staff, { operation: 'créer-modèle', modele: model,
      nom: 'Racine de vie témoin', categorie: 'composant-biologique', description: 'Un modèle ordinaire du pilote.',
      rarete: 'Commun', empilable: 'oui', legalite: 'licite', cessible: 'oui' })
    await possessionAction(db, fixture.staff, { operation: 'publier-modèle', modele: model, version: '1', revision: '1' })
  })
  async function treaty(accept:boolean){
    const id=randomUUID()
    await command(lord,'proposer',id,{type:'alliance',maison:opal,titre:'Accord des Verrières',texte:'Les deux Maisons ouvrent une ambassade.'})
    for(const [a,d,h] of [[lord,member,amber],[other,buyers[0],opal]] as const){
      await command(a,'ouvrir',id,{diplomate:d.id,jours:'12'})
      const p=(await polls(id)).find(p=>p.constituency===h)!
      const voters=await rows(db,'SELECT account FROM political_voters WHERE poll=$1 ORDER BY account',[p.id])
      assert.equal(voters.length,50)
      for(const v of voters.slice(0,accept?25:24))await command(players.find(x=>x.id===v.account)!,'voter',id,{scrutin:p.id,choix:'pour'})
    }
    await closePolls(id)
    if(accept)for(const d of [member,buyers[0]])await command(d,'signer',id)
    assert.equal(await state(id),accept?'signé':'rejeté')
    console.log('Alliance',await state(id))
  }
  async function election(){
    const voters=players.slice(30,40),peer=voters[0],offices={}
    for(const actor of voters){
      const office=randomUUID(),tradition='eren',charge='délégué'
      await pool().query("UPDATE people SET profession='DESSERVANT' WHERE id=$1",[actor.person])
      await greffe(staff,{id:office,operation:'souffle-proposer-charge',personne:actor.person,tradition,charge,siège:actor.person,acte:'Mandat en recette'})
      await play(actor,{id:office,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
      await transaction(db=>awardAura(db,actor.person,20,'recette/'+actor.person,'Dotation de recette'))
    }
    const prepare = async (id: string, type_scrutin: string, tradition = '') => greffe(staff,
      {id,operation:'souffle-préparer-scrutin',type_scrutin,tradition,titre:'Accord du Souffle',texte:'Accord de recette',vacance:'Vacance consignée en recette'})
    const open = async (id: string) => greffe(staff,{id,operation:'souffle-ouvrir-scrutin',heures:'24',...offices})
    const close = async (id: string) => {
      await pool().query("UPDATE souffle_polls_v51 SET closes_at=now()-interval '1 second' WHERE id=$1",[id])
      await greffe(staff,{id,operation:'souffle-clore-scrutin'})
      return (await pool().query('SELECT result FROM souffle_polls_v51 WHERE id=$1',[id])).rows[0].result
    }
    const vote = (id: string, actor: typeof peer, choix: string, quantite: string, mise=randomUUID()) =>
      play(actor,{id,operation:'souffle-voter',choix,quantite,mise})
    const id=randomUUID()
    await prepare(id,'direction','eren')
    for(const a of voters.slice(0,2))await play(a,{id,operation:'souffle-candidature',accord:'oui'})
    await open(id)
    for(const [i,a] of voters.entries())await vote(id,a,voters[i<7?0:1].person,'2')
    const result=await close(id)
    assert.equal(result.elected,peer.person)
    await greffe(staff,{id,operation:'souffle-installer-élu',acte:'Installation consignée'})
    const office=await one(db,'SELECT id FROM souffle_offices_v51 WHERE election=$1',[id])
    await play(peer,{id:office!.id,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
    console.log('Élection',result)
  }
  for(let n=1;n<=6;n++){
    cycle=String(n)
    await publishStep(staff,n,'ouvrir')
    if(n===1){
      for(const a of players){
        await voyage(a,{operation:'se-localiser',cycle,monde:'ronce'})
        const id=randomUUID()
        await voyage(a,{operation:'préparer',id,cycle,destination:'ilyne',itineraire:'meros',compte:'personnel'})
        await voyage(a,{operation:'confirmer',id,cycle})
      }
      await db.query("UPDATE civil_journeys SET departed_at=now()-interval '2 hours',arrives_at=now()-interval '1 minute' WHERE state='en cours'")
      assert.equal(await transaction(t=>resolveCivilJourneys(t,n)),100)
      console.log('100 arrivées')
      await warrant(staff,amber,1)
      await db.query("UPDATE aura_action_policies SET enabled=true WHERE code='mobilisation-offensive'")
      await transaction(t=>awardAura(t,lord.person,4,'simulation-offensive','Dotation de recette'))
      if(!peace){
        await order(lord)
        await transaction(t=>warAuraAction(t,lord,{operation:'signer',accord:'oui',groupe:firstArmy(amber),cycle,version:'1',points:'3'}))
      }
    }
    if(n===2||n===3){
      for(const [i,explorer] of explorers.entries()){
        const partner=buyers[i]
        const hiddenTitle = 'Verger secret '+cycle+'-'+i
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
      }
      console.log('10 explorations et ventes')
      await treaty(n===3)
    }
    if(n===4)await election()
    await freeze(staff,n)
    await publishStep(staff,n,'publier')
    await checkBooks(db,n)
    const upkeep=await one(db,"SELECT detail FROM eco_operations WHERE cycle=$1 AND kind='entretien' AND detail->>'house'=$2",[n,amber])
    const depot=upkeep?.detail.dépôt
    console.log('Entretien',upkeep?.detail.paid,depot,depot?await available(db,houseAccount(amber),'V',depot):null)
    const fief=await one(db,'SELECT controller,holder FROM fiefs WHERE id=$1',[b1])
    assert.equal(fief?.holder,opal)
    assert.equal(fief?.controller,peace||(!reserve&&n===6)?opal:amber)
    assert.equal(upkeep?.detail.paid,peace||reserve||n<6)
    const credits=await Promise.all([amber,opal].map(h=>available(db,houseAccount(h),'C')))
    console.log({cycle,credits,controle:fief?.controller})
    if(n===6)assert.deepEqual(credits,peace?[44,44]:reserve?[47,24]:[49,24])
  }
}finally{await closeTestPool(db);await cluster.stop()}
