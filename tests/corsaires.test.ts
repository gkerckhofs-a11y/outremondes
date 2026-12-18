import {registry} from '../lib/course-companies'
import {readFile} from 'node:fs/promises'
import {hazards,patrols,traceRaid} from '../lib/course-watch'
import {courseDraw} from '../lib/course-draw'
import {myCaptivity,ransomDesk,settleSales,guardCaptivity} from '../lib/ransoms'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { corsairAction, corsairDesk } from '../lib/corsairs'
import { civilTravelAction, resolveCivilJourneys } from '../lib/civil-travel'
import { configureIndividualModule } from '../lib/individual-modules'
import { available, houseAccount, personalAccount, post } from '../lib/economy-ledger'
import { amber, landFixture, makeFixtureActor, opal, publishStep, type FixtureActor } from './campagne-terrestre'
import { migrate } from '../lib/setup'
import { closeTestPool,startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
const company=randomUUID(),commission=randomUUID()
const scene=(actor:Actor,operation:string,more:Fields)=>transaction(db=>corsairAction(db,actor,{operation,...more}))
const travel=(actor:Actor,operation:string,more:Fields)=>transaction(db=>civilTravelAction(db,actor,{operation,cycle:'1',...more}))
const incidents=(a:Actor)=>(corsairDesk(pool(),a,false))
before(async()=>{
  cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()
  await transaction(async db=>{for(const module of ['voyages','corsaires'])await configureIndividualModule(db,f.staff,{module,actif:'oui'})})
  await pool().query('UPDATE houses SET listed=true WHERE id IN ($1,$2)',[amber,opal])
  await publishStep(f.staff,1,'ouvrir')
  await scene(f.staff,'compagnie',{id:company,nom:'Les Quatre Voiles',zone:'meros',chance:'100',capacite:'3',prix:'2',rancon:'4',heures:'12'})
  const letter={id:commission,compagnie:company,rivale:opal,cycle:'1'}
  const before=await available(pool(),houseAccount(amber),'C')
  await scene(f.lord,'lettre',letter);await scene(f.lord,'lettre',letter)
  await assert.rejects(scene(f.lord,'lettre',{...letter,id:randomUUID()}),{code:'compagnie'})
  assert.equal(await available(pool(),houseAccount(amber),'C'),before-2)
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
async function trip(actor:FixtureActor,consent:boolean|'chambre',protection='1') {
  const id=randomUUID()
  await transaction(db=>post(db,{id:'recette/'+id,cycle:1,kind:'dotation',label:'Bourse de recette',detail:{}},[{asset:'C',units:10,from:'source:recette',to:personalAccount(actor.person)}]))
  await travel(actor,'se-localiser',{monde:'ilyne'})
  await travel(actor,'préparer',{id,destination:'asterne',itineraire:'meros,halys,kareth,orvane',compte:'personnel'})
  await travel(actor,'confirmer',{id,protection,corsaires:consent==='chambre'?'chambre':consent?'oui':''})
  return id
}
test('Embarquement volontaire, anonymat de la lettre, séquestre et libération sans surcoût ni double prélèvement',async()=>{
  const voyager=await makeFixtureActor(opal,'Voyageuse'),declines=await makeFixtureActor(opal,'Passager indépendant')
  const declined=await trip(declines,false)
  assert.equal(await one(pool(),'SELECT 1 FROM corsair_draws WHERE journey=$1',[declined]),undefined)
  const id=await trip(voyager,true), view=await incidents(voyager)
  assert.equal(view.letters.length,0); assert.equal(view.companies[0].ransom,4); assert.equal(view.incidents[0].state,'incident')
  assert.equal((await incidents(f.lord)).incidents.length,0); assert.equal((await incidents(f.other)).incidents.length,0)
  await assert.rejects(scene(f.lord,'sortir',{voyage:id}),{code:'incident'})
  const revealed=()=>one(pool(),"SELECT 1 FROM notifications WHERE account=$1 AND body LIKE 'Prise confirmée · Voyageuse · %'",[f.lord.id])
  assert.equal(await revealed(),undefined)
  await scene(voyager,'reddition',{voyage:id,version:'1'})
  assert.ok(await revealed())
  assert.equal((await incidents(f.other)).incidents[0].state,'captif')
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM corsair_notices WHERE journey=$1 AND person=$2",[id,f.other.person]))?.n,1)
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM corsair_notices WHERE journey=$1 AND person=$2",[id,f.lord.person]))?.n,0)
  const contribution={id:randomUUID(),voyage:id,compte:'personnel',montant:'2'}
  await scene(voyager,'contribuer',contribution);await scene(voyager,'contribuer',contribution)
  assert.equal(await available(pool(),personalAccount(voyager.person),'C'),5)
  await scene(f.other,'négocier',{voyage:id,version:'2',montant:'1'})
  await scene(f.staff,'accepter-offre',{voyage:id,version:'3'})
  assert.equal((await incidents(voyager)).incidents[0].state,'libéré')
  assert.equal(await available(pool(),personalAccount(voyager.person),'C'),6)
  assert.equal(await available(pool(),'puits:corsaires','C'),3)
})
test('Le délai libère le voyage et rend la contribution, même après deux traitements concurrents',async()=>{
  const voyager=await makeFixtureActor(opal,'Passagère des Haltes'),id=await trip(voyager,true)
  await scene(voyager,'reddition',{voyage:id,version:'1'})
  await scene(voyager,'contribuer',{id:randomUUID(),voyage:id,compte:'personnel',montant:'2'})
  await pool().query("UPDATE civil_journeys SET departed_at=now()-interval '2 hours',arrives_at=now()-interval '1 second' WHERE id=$1",[id])
  await transaction(db=>resolveCivilJourneys(db,1))
  assert.equal((await one(pool(),'SELECT state FROM civil_journeys WHERE id=$1',[id]))?.state,'en cours')
  await pool().query("UPDATE corsair_incidents SET until_at=now()-interval '1 second' WHERE journey=$1",[id])
  await Promise.all([transaction(db=>resolveCivilJourneys(db,1)),transaction(db=>resolveCivilJourneys(db,1))])
  assert.equal(await available(pool(),personalAccount(voyager.person),'C'),7)
  assert.equal((await incidents(voyager)).incidents[0].outcome,'Délai écoulé')
  assert.equal((await one(pool(),'SELECT state FROM civil_journeys WHERE id=$1',[id]))?.state,'arrivé')
})

test('Capture, séquestre, anonymat, garde et libération',async t=>{
  t.mock.method(courseDraw,'next',()=>2500)
  const v=await makeFixtureActor(opal,'Voyageur des Brumes')
  await pool().query("UPDATE people SET active_at=now()-interval '10 days' WHERE id=$1",[v.person])
  await scene(f.staff,'chambre',{choix:'ouvrir'})
  await pool().query("UPDATE corsair_companies SET banner='veuves' WHERE id=$1",[company])
  const voyage=await trip(v,'chambre')
  const capture=await myCaptivity(v)
  assert.equal(capture?.banner,'veuves')
  assert.equal(capture?.company,'Les Quatre Voiles')
  assert.ok(capture&&!('sponsor' in capture))
  const desk=(actor:Actor)=>ransomDesk(pool(),actor)
  assert.equal((await myCaptivity(v))?.phase,'enchères')
  assert.equal(await myCaptivity(f.lord),null)
  assert.equal((await desk(v)).jailed,true)
  await assert.rejects(transaction(db=>guardCaptivity(db,v,'économie',{})),{code:'captivité'})
  await transaction(db=>guardCaptivity(db,v,'politique',{operation:'message',canal:'lettre'}))
  const before=await available(pool(),personalAccount(v.person),'C')
  await scene(v,'enchérir',{voyage,compte:'personnel',version:'1',montant:'4'})
  assert.equal(await available(pool(),personalAccount(v.person),'C'),before-4)
  await assert.rejects(scene(f.lord,'enchérir',{voyage,compte:'maison',version:'1',montant:'5'}),{code:'version'})
  await scene(f.lord,'enchérir',{voyage,compte:'maison',version:'2',montant:'5'})
  assert.equal(await available(pool(),personalAccount(v.person),'C'),before)
  assert.equal((await desk(f.other)).lots[0].prison,null)
  await pool().query("UPDATE ransom_sales SET closes=now()-interval '1 second' WHERE journey=$1",[voyage])
  await Promise.all([transaction(settleSales),transaction(settleSales)])
  assert.equal((await desk(f.other)).lots.length,0)
  assert.ok((await desk(v)).lots[0].prison)
  const held=(await desk(f.lord)).lots[0]
  assert.equal((await myCaptivity(v))?.prison,held.prison)
  assert.equal(held.phase,'garde')
  await assert.rejects(scene(f.other,'libérer-prise',{voyage,version:String(held.revision)}),{code:'mandat'})
  await scene(f.lord,'libérer-prise',{voyage,version:String(held.revision)})
  assert.equal(await myCaptivity(v),null)
  assert.equal((await desk(v)).jailed,false)
})

test('Pirates sans commanditaire · rachat personnel sur passage économique',async t=>{
  t.mock.method(courseDraw,'next',()=>0)
  const v=await makeFixtureActor(opal,'Passager indépendant')
  await pool().query("UPDATE people SET active_at=now()-interval '10 days' WHERE id=$1",[v.person])
  const voyage=await trip(v,'chambre','0')
  assert.equal((await myCaptivity(v))?.banner,null)
  assert.equal((await one(pool(),'SELECT commission FROM corsair_draws WHERE journey=$1',[voyage]))?.commission,null)
  assert.equal((await one(pool(),'SELECT fare FROM civil_journeys WHERE id=$1',[voyage]))?.fare,2)
  await scene(v,'enchérir',{voyage,compte:'personnel',version:'1',montant:'3'})
  await pool().query("UPDATE ransom_sales SET closes=now()-interval '1 second' WHERE journey=$1",[voyage])
  await transaction(settleSales)
  assert.equal(await myCaptivity(v),null)
})

test('Trace de course · seuls les espions habilités de la cible reçoivent le sceau',async()=>{
  const spy=await makeFixtureActor(opal,'L’Écoute',['RENSEIGNEMENTS'])
  const foreign=await makeFixtureActor(amber,'Le Guet',['RENSEIGNEMENTS'])
  await transaction(async db=>{
    await db.query('SAVEPOINT trace')
    await db.query("UPDATE people SET profession='ECLAIREUR_COURTIER' WHERE id IN ($1,$2)",[spy.person,foreign.person])
    await db.query("UPDATE corsair_commissions SET seed='00000000-0000-4000-8000-000000000007' WHERE id=$1",[commission])
    await db.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(1,'renseignement','{}') ON CONFLICT DO NOTHING")
    await traceRaid(db,commission,'11',1,'pillage')
    const reports=await db.query("SELECT account,body FROM notifications WHERE body LIKE 'Renseignement confidentiel · Cycle 1 · pillage%'")
    assert.equal(reports.rows.length,1)
    assert.equal(reports.rows[0].account,spy.id)
    assert.match(reports.rows[0].body,/révèle le commanditaire/)
    await db.query('ROLLBACK TO trace')
  })
})

test('Douze pavillons · inscription réservée à la régie et non duplicable',async()=>{
  const flags={pavillon:'lys',zone:'meros'}
  await assert.rejects(scene(f.lord,'pavillon',flags))
  await scene(f.staff,'pavillon',flags)
  await scene(f.staff,'pavillon',flags)
  assert.equal((await incidents(f.lord)).companies.filter(c=>c.banner==='lys').length,1)
})

test('Conseils · rançon confidentielle, refus et échange simultané sans prolongation',async t=>{
  t.mock.method(courseDraw,'next',()=>0)
  await transaction(db=>post(db,{id:'recette/conseils',cycle:1,kind:'dotation',label:'Trésors',detail:{}},[amber,opal].map(h=>({asset:'C' as const,units:20,from:'source:recette',to:houseAccount(h)}))))
  async function hold(h:string,owner:Actor){
    const v=await makeFixtureActor(h,'Captif '+randomUUID().slice(0,6))
    await pool().query("UPDATE people SET active_at=now()-interval '10 days' WHERE id=$1",[v.person])
    const voyage=await trip(v,'chambre')
    await scene(owner,'enchérir',{voyage,compte:'maison',version:'1',montant:'3'})
    await pool().query("UPDATE ransom_sales SET closes=now()-interval '1 second' WHERE journey=$1",[voyage])
    await transaction(settleSales)
    return {v,voyage}
  }
  const {v,voyage}=await hold(opal,f.lord)
  const terms=async()=>({voyage,version:String((await one(pool(),'SELECT revision FROM ransom_sales WHERE journey=$1',[voyage]))!.revision)})
  const deadline=(await myCaptivity(v))!.deadline
  await scene(f.lord,'proposer-rançon',{...await terms(),montant:'4'})
  assert.equal((await ransomDesk(pool(),v)).offers.length,0)
  assert.equal((await ransomDesk(pool(),f.other)).offers[0].terms_price,4)
  await assert.rejects(scene(f.lord,'accepter-accord',await terms()),{code:'mandat'})
  await scene(f.other,'refuser-accord',await terms())
  assert.equal((await myCaptivity(v))!.deadline,deadline)
  await scene(f.lord,'proposer-rançon',{...await terms(),montant:'2'})
  const before=await available(pool(),houseAccount(amber),'C'),offer=await terms()
  await scene(f.other,'accepter-accord',offer)
  await assert.rejects(scene(f.other,'accepter-accord',offer))
  assert.equal(await available(pool(),houseAccount(amber),'C'),before+2)
  assert.equal(await myCaptivity(v),null)
  const x=await hold(opal,f.lord),y=await hold(amber,f.other)
  const lot=(await ransomDesk(pool(),f.lord)).held.find(h=>h.journey===x.voyage)!
  const rev=(await one(pool(),'SELECT revision FROM ransom_sales WHERE journey=$1',[lot.journey]))!.revision
  await scene(f.lord,'proposer-échange',{voyage:x.voyage,version:String(rev)})
  const swap={voyage:x.voyage,version:String(rev+1)}
  await assert.rejects(scene(f.other,'accepter-accord',{...swap,contrepartie:voyage}))
  await scene(f.other,'accepter-accord',{...swap,contrepartie:y.voyage})
  assert.equal(await myCaptivity(x.v),null)
  assert.equal(await myCaptivity(y.v),null)
})

test('Douze capitaines, douze bâtiments et douze récits distincts',async()=>{
  for(const field of ['captain','ship','portrait','boarding'] as const)assert.equal(new Set(registry.map(c=>c[field])).size,12)
  for(const c of registry){
    const hull=await readFile('public/art/course/flotte/'+c.id+'.webp')
    assert.equal(hull.toString('ascii',8,12),'WEBP')
    const data=await readFile('public'+c.portrait)
    assert.equal(data.toString('ascii',8,12),'WEBP')
  }
})

test('Escadres · serment direct, appui qualifié et conflits du cycle passé',async()=>{
  await transaction(async db=>{
    await db.query(`
      CREATE TEMP TABLE houses ON COMMIT DROP AS SELECT * FROM (VALUES ('a','b'),('b',NULL),('c','a'),('d',NULL)) h(id,overlord);
      CREATE TEMP TABLE war_groups ON COMMIT DROP AS SELECT id, id AS house, true AS orbital, id AS orbit FROM houses;
      CREATE TEMP TABLE war_units ON COMMIT DROP AS SELECT id AS army,NULL::int AS retired FROM houses;
      CREATE TEMP TABLE individual_cycle_modules ON COMMIT DROP AS SELECT 2 AS cycle,'orbite' AS module;
      CREATE TEMP TABLE house_assistance ON COMMIT DROP AS SELECT 'd' AS army,'d' AS giver,'a' AS receiver,'appui' AS kind,'signé' AS state,2 AS cycle,2 AS due,'d' AS signer,'a' AS countersigner;
      CREATE TEMP TABLE titles ON COMMIT DROP AS SELECT id AS person,id AS house,NULL::int AS ended_at FROM houses;
      CREATE TEMP TABLE pro_players ON COMMIT DROP AS SELECT id,id AS account,id AS house FROM houses;
      CREATE TEMP TABLE war_reports ON COMMIT DROP AS SELECT n AS cycle,jsonb_build_object('orbital',true,'bataille',jsonb_build_object('lieu','zone'||n)) AS result FROM generate_series(0,2) n;
      CREATE TEMP TABLE war_blockades (cycle int,fief text) ON COMMIT DROP;
    `)
    assert.deepEqual(await patrols(db,'a',2),new Set(['a','b','c','d']))
    await db.query("UPDATE titles SET ended_at=1 WHERE house='d'")
    assert.deepEqual(await patrols(db,'a',2),new Set(['a','b','c']))
    assert.deepEqual(await patrols(db,'b',2),new Set(['a','b']))
    assert.equal((await patrols(db,'a',3)).size,0)
    assert.deepEqual(await hazards(db,2),new Map([['zone1',20]]))
  })
})
