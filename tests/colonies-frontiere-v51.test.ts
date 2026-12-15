import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { chartedWorlds } from '../lib/atlas'
import { expansionOfferStaff } from '../lib/collective-claims'
import { collectiveDiscoveryStaff, prepareCollectiveDiscovery } from '../lib/collective-discoveries'
import { frontierDefences } from '../lib/frontier-defence'
import { registerFrontierCharter } from '../lib/frontier-colony'
import { one, pool, transaction } from '../lib/db'
import { available, houseAccount, post, storage } from '../lib/economy-ledger'
import { freightOrder, localFreightDepots } from '../lib/economy-freight'
import { configureIndividualModule } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { warAuraAction } from '../lib/war-aura'
import { decideDeath, requestDeath } from '../lib/aura-death'
import { qualifyMilitaryReward, warRewardPlanAction } from '../lib/war-rewards'
import { transportNetwork } from '../lib/marches'
import { navalAction, porters } from '../lib/war-orbit'
import { prepareAtlasVisibility } from '../scripts/audit-atlas-v51'
import { a0, a1, amber, appoint, firstArmy, freeze, landFixture, order, publishStep, simulate, warrant } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof landFixture>>
let colony:string
const army=firstArmy(amber), owner=houseAccount(amber)
const status=()=>one(pool(),'SELECT holder,controller,ancestral FROM fiefs WHERE id=$1',[colony])
const project=(n:number)=>one(pool(),'SELECT * FROM frontier_colonies_v51 WHERE requested_cycle=$1',[n])
const pay=(n:number,version=1)=>transaction(db=>warAuraAction(db,f.lord,{
  operation:'signer',accord:'oui',groupe:army,cycle:String(n),version:String(version),points:'3',
}))
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  await prepareAtlasVisibility()
  f=await landFixture()
  const [target]=await frontierDefences(pool())
  colony=target.id
  await pool().query('UPDATE fiefs SET system_name=$1 WHERE id IN ($2,$3)',[target.system,a0,a1])
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code='mobilisation-offensive'")
  await transaction(async db=>{
    await registerFrontierCharter(db,f.staff,colony,'Charte de recette de la frontière')
    await awardAura(db,f.lord.person,10,'recette-installation','Dotation de recette')
    await post(db,{id:'recette-colonie-approvisionnement',cycle:null,kind:'essai',label:'Approvisionnement',detail:{}},[
      {asset:'C',units:30,from:'source:essai',to:owner},
      {asset:'V',units:14,from:'source:essai',to:owner,fief:a0},
      {asset:'A',units:3,from:'source:essai',to:owner,fief:a0},
    ])
  })
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('Un assaut neutre perdu libère le matériel et le budget du chantier',async()=>{
  await publishStep(f.staff,1,'ouvrir')
  await warrant(f.staff,amber,1,20)
  await assert.rejects(order(f.lord,{ordre:'marcher',cible:colony}),/assaut/)
  const stocks=await available(pool(),owner,'A',a0)
  await order(f.lord,{cible:colony})
  assert.equal(await available(pool(),owner,'A',a0),stocks-2)
  await pay(1)
  await freeze(f.staff,1)
  await publishStep(f.staff,1,'publier')
  assert.equal(await available(pool(),owner,'A',a0),stocks)
  assert.equal((await project(1))?.state,'retirée')
  assert.deepEqual(await status(),{holder:null,controller:null,ancestral:null})
})

test('La victoire ouvre un chantier, le blocus le retarde, puis l’investiture automatique précède la production',async()=>{
  await publishStep(f.staff,2,'ouvrir')
  // The first assault lost its only cohort. The recipe adds a funded detachment.
  await pool().query('UPDATE war_groups SET place=$2 WHERE id=$1',[army,a0])
  await pool().query(`INSERT INTO war_units(id,army,born,source) VALUES
    ('renfort-colonie-1',$1,2,'colonie-renfort-1'),('renfort-colonie-2',$1,2,'colonie-renfort-2')`,[army])
  await warrant(f.staff,amber,2,20)
  await appoint(f.lord,f.officer,f.deputy,2)
  await order(f.lord,{cycle:'2',cible:colony})
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code LIKE 'prime-%'")
  const rewardPlan={groupe:army,cycle:'2',ordre:'1',accord:'oui',repartition:'partage',objectif:'Prendre la colonie'}
  await transaction(db=>warRewardPlanAction(db,f.lord,{...rewardPlan,operation:'proposer',version:'0'}))
  await transaction(db=>warRewardPlanAction(db,f.officer,{...rewardPlan,operation:'signer',version:'1'}))
  await pay(2)
  await freeze(f.staff,2)
  await publishStep(f.staff,2,'publier')
  assert.equal((await project(2))?.state,'chantier')
  assert.deepEqual(await status(),{holder:null,controller:amber,ancestral:null})
  const militaryFact=await one(pool(),'SELECT id,colony FROM war_reward_facts_v51 WHERE cycle=2 AND army=$1',[army])
  assert.equal(militaryFact?.colony,(await project(2))?.id)
  const qualify=(categorie:string)=>transaction(db=>qualifyMilitaryReward(db,f.staff,{
    fait:militaryFact!.id,categorie,motif:'Assaut contesté et titre consigné.',
  }))
  await assert.rejects(qualify('conquête'),{code:'résultat'})
  await assert.rejects(qualify('majeure'),{code:'résultat'})

  const next=await publishStep(f.staff,3,'ouvrir')
  assert.ok(!next.production.some(({fief}:any)=>fief===colony))
  const blocker=await one(pool(),"SELECT id,house FROM war_groups WHERE house<>'essai-ambre' ORDER BY id LIMIT 1")
  await transaction(db=>post(db,{id:'recette-colonie-viatique',cycle:3,kind:'essai',label:'Vivres de réserve',detail:{}},[
    {asset:'V',units:3,from:'source:essai',to:owner,fief:a1},
  ]))
  assert.equal((await localFreightDepots(pool(),amber)).find(depot=>depot.id===colony)?.source,false)
  const convoy={id:randomUUID(),operation:'préparer',cycle:'3',origine:a1,destination:colony,v:'3',a:'0',n:'0'}
  await transaction(db=>freightOrder(db,f.lord,convoy))
  await pool().query('INSERT INTO war_blockades(cycle,fief,army,house) VALUES(3,$1,$2,$3)',[a0,blocker?.id,blocker?.house])
  await freeze(f.staff,3)
  await publishStep(f.staff,3,'publier')
  assert.equal((await project(2))?.state,'chantier')
  assert.equal((await status())?.holder,null)
  assert.equal((await one(pool(),'SELECT state FROM eco_freight WHERE id=$1',[convoy.id]))?.state,'livré')
  assert.equal(await available(pool(),owner,'V',colony),3)

  await publishStep(f.staff,4,'ouvrir')
  await pool().query('INSERT INTO war_blockades(cycle,fief,army,house) VALUES(4,$1,$2,$3)',[colony,blocker?.id,blocker?.house])
  await freeze(f.staff,4)
  await publishStep(f.staff,4,'publier')
  assert.equal((await project(2))?.state,'chantier')
  await publishStep(f.staff,5,'ouvrir')
  await freeze(f.staff,5)
  const forecast=await simulate(5,'publier')
  assert.ok('colonies' in forecast && forecast.colonies?.some(c=>c.monde===colony && c.état==='investie'))
  assert.equal((await status())?.holder,null)
  await Promise.all([publishStep(f.staff,5,'publier'),publishStep(f.staff,5,'publier')])
  assert.deepEqual(await status(),{holder:amber,controller:amber,ancestral:null})
  assert.equal((await project(2))?.invested_cycle,5)
  const loss=await transaction(db=>requestDeath(db,f.officer,f.officer.person,'Décès lors de la campagne','oui'))
  await transaction(db=>decideDeath(db,f.staff,loss,'recognized','Décès reconnu par le greffe.'))
  const before=(await auraBalance(pool(),f.lord,f.lord.person))!.total
  await qualify('conquête')
  assert.equal((await auraBalance(pool(),f.lord,f.lord.person))?.total,before+4)
  assert.deepEqual((await one(pool(),'SELECT distribution FROM war_reward_awards_v51 WHERE fact=$1',[militaryFact!.id]))?.distribution,
    [{person:f.lord.person,share:4,paid:4},{person:f.officer.person,share:4,paid:0}])
  await assert.rejects(qualify('conquête'),{code:'résultat'})
  assert.equal(await available(pool(),owner,'V',colony),2)
  assert.equal((await one(pool(),"SELECT count(*)::int AS n FROM eco_operations WHERE kind='colonie-investiture'"))?.n,1)
  assert.equal((await one(pool(),"SELECT count(*)::int AS n FROM eco_operations WHERE id=$1",['production/5/'+colony]))?.n,0)
  await publishStep(f.staff,6,'ouvrir')
  assert.ok(await one(pool(),'SELECT 1 FROM eco_operations WHERE id=$1',['production/6/'+colony]))
})

test('La perte du contrôle met fin au chantier et restitue tous ses biens au dépôt d’origine',async()=>{
  await freeze(f.staff,6)
  await publishStep(f.staff,6,'publier')
  const original=await one(pool(),'SELECT system_name FROM fiefs WHERE id=$1',[colony])
  const rival=(await frontierDefences(pool())).find(world=>world.system===original?.system_name)!
  assert.ok(rival)
  await transaction(db=>registerFrontierCharter(db,f.staff,rival.id,'Deuxième charte de recette'))
  await publishStep(f.staff,7,'ouvrir')
  await pool().query("INSERT INTO war_units(id,army,born,source) VALUES('renfort-colonie-3',$1,7,'colonie-renfort-3')",[army])
  await warrant(f.staff,amber,7,20)
  await transaction(async db=>{
    const stock=await storage(db,a0,7)
    await post(db,{id:'recette-colonie-7',cycle:7,kind:'essai',label:'Approvisionnement',detail:{}},[
      {asset:'C',units:20,from:'source:essai',to:owner},
      {asset:'V',units:Math.min(6,stock.cap.V-stock.used.V),from:'source:essai',to:owner,fief:a0},
      {asset:'A',units:Math.min(2,stock.cap.A-stock.used.A),from:'source:essai',to:owner,fief:a0},
    ])
  })
  const alloys=await available(pool(),owner,'A',a0)
  await order(f.lord,{cycle:'7',cible:rival.id})
  await pay(7)
  await freeze(f.staff,7)
  await publishStep(f.staff,7,'publier')
  assert.equal((await project(7))?.state,'chantier')
  assert.equal(await available(pool(),owner,'A',a0),alloys-2)
  await publishStep(f.staff,8,'ouvrir')
  const alloysBeforeRelease=await available(pool(),owner,'A',a0)
  await transaction(async db=>post(db,{id:'recette-colonie-8',cycle:8,kind:'essai',label:'Trésorerie épuisée',detail:{}},[
    {asset:'C',units:await available(db,owner,'C'),from:owner,to:'puits:recette'},
  ]))
  await freeze(f.staff,8)
  await publishStep(f.staff,8,'publier')
  assert.equal((await project(7))?.state,'retirée')
  assert.equal((await one(pool(),'SELECT controller FROM fiefs WHERE id=$1',[rival.id]))?.controller,null)
  assert.equal(await available(pool(),owner,'C'),5)
  assert.equal(await available(pool(),owner,'A',a0),alloysBeforeRelease+2)
  assert.equal(await available(pool(),owner,'A',rival.id),0)
})

test('Le chantier embarqué et la garnison traversent sous un seul visa, avec restitution si le passage manque',async()=>{
  const home=await one(pool(),'SELECT system_name FROM fiefs WHERE id=$1',[a0])
  const {adjacent,orbitId}=await transportNetwork(pool())
  const origin=orbitId(home!.system_name)!
  const target=(await frontierDefences(pool())).find(world=>adjacent(origin,orbitId(world.system)??''))!
  const destination=orbitId(target.system)!
  await transaction(async db=>{
    await configureIndividualModule(db,f.staff,{module:'orbite',actif:'oui'})
    await registerFrontierCharter(db,f.staff,target.id,'Charte de recette pour la Porte voisine')
  })
  const fleet='flottille-colonie-recette'
  const voyage=(n:number)=>transaction(async db=>{
    await navalAction(db,f.lord,{operation:'embarquer',ordre:'attaquer',cycle:String(n),groupe:army,cible:target.id,flottille:fleet,version:'0'})
    await navalAction(db,f.lord,{operation:'ordre',ordre:'transporter',cycle:String(n),groupe:fleet,cible:target.id,principal:army,version:'0'})
  })

  await publishStep(f.staff,9,'ouvrir')
  await pool().query('UPDATE war_groups SET place=$2,depot=$2 WHERE id=$1',[army,a0])
  await pool().query('INSERT INTO war_groups(id,house,orbital,orbit,depot) VALUES($1,$2,true,$3,$4)',[fleet,amber,origin,a0])
  await pool().query(`INSERT INTO war_units(id,army,born,source) VALUES
    ('renfort-embarqué-1',$1,9,'embarqué-1'),('renfort-embarqué-2',$1,9,'embarqué-2'),
    ('escadre-embarqué-1',$2,9,'escadre-test-1'),('escadre-embarqué-2',$2,9,'escadre-test-2')`,[army,fleet])
  await transaction(async db=>{
    const stock=await storage(db,a0,9)
    await post(db,{id:'recette-colonie-porte',cycle:9,kind:'essai',label:'Approvisionnement du voyage',detail:{}},[
      {asset:'C',units:40,from:'source:essai',to:owner},
      {asset:'V',units:Math.min(14,stock.cap.V-stock.used.V),from:'source:essai',to:owner,fief:a0},
      {asset:'N',units:1,from:'source:essai',to:porters,fief:a0},
    ])
    await awardAura(db,f.lord.person,6,'recette-colonie-porte/'+f.lord.person,'Dotation de recette')
  })
  await warrant(f.staff,amber,9,20)
  const initialAlloys=await available(pool(),owner,'A',a0)
  await voyage(9)
  await pay(9)
  await freeze(f.staff,9)
  await publishStep(f.staff,9,'publier')
  assert.equal((await project(9))?.state,'retirée')
  assert.equal(await available(pool(),owner,'A',a0),initialAlloys)
  assert.equal(await available(pool(),porters,'N',a0),1)

  await publishStep(f.staff,10,'ouvrir')
  await warrant(f.staff,amber,10,20)
  await voyage(10)
  await pay(10)
  await transaction(db=>navalAction(db,f.staff,{operation:'passage',cycle:'10',groupe:fleet,destination,depot:a0,actif:'oui'}))
  await freeze(f.staff,10)
  await publishStep(f.staff,10,'publier')
  const p=(await project(10))!
  assert.equal(p.state,'chantier')
  assert.equal(p.unloaded,true)
  assert.equal(await available(pool(),porters,'N',a0),0)
  const passage=await one(pool(),"SELECT sum(quantity)::int AS n FROM eco_moves WHERE resource='N' AND credit='puits:passage' AND operation=$1",['orbite/10/'+fleet])
  assert.equal(passage?.n,1)
  assert.equal(await available(pool(),'séquestre:colonie/'+p.id,'A',target.id),2)
  assert.equal(await available(pool(),owner,'V',target.id),2)
  assert.equal((await one(pool(),'SELECT holder FROM fiefs WHERE id=$1',[target.id]))?.holder,null)

  await publishStep(f.staff,11,'ouvrir')
  await freeze(f.staff,11)
  await publishStep(f.staff,11,'publier')
  assert.equal((await project(10))?.state,'investie')
  assert.equal((await one(pool(),'SELECT holder FROM fiefs WHERE id=$1',[target.id]))?.holder,amber)
  assert.equal(await available(pool(),owner,'V',target.id),1)
  assert.equal((await one(pool(),"SELECT count(*)::int AS n FROM eco_moves WHERE debit=$1 AND credit='puits:fret-local'",['séquestre:colonie/'+p.id]))?.n,0)
})

test('Un monde découvert garde son profil d’origine de la charte à sa première production',async()=>{
  process.env.OUTRECIEL_V51_COLLECTIVE='1'
  const world=(await one<{id:string;system:string;profile:string}>(pool(),`SELECT f.id,f.system_name AS system,w.profile
    FROM welcome_worlds w JOIN fiefs f ON f.id=w.fief AND f.system_name=(SELECT system_name FROM fiefs WHERE id=$1)
    WHERE w.opening='réserve' AND NOT atlas_visible_v51(f.id) ORDER BY f.id LIMIT 1`,[a0]))!
  assert.ok(world)
  const expedition=randomUUID()
  await transaction(async db=>{
    await db.query(`INSERT INTO collective_expeditions_v51(id,leader,cycle,title,scenario,state,phase)
      VALUES($1,$2,11,'Relevé de la frontière','recette-frontière','retour',3)`,[expedition,f.lord.person])
    await db.query(`INSERT INTO collective_missions_v51(expedition,world,stages,registrar,source)
      VALUES($1,$2,'["un","deux","trois"]',$3,'Dossier de recette')`,[expedition,a0,f.staff.id])
    await prepareCollectiveDiscovery(db,{cible:world.id,type_decouverte:'monde',dossier:'Relevé strictement privé',notice:'Notice publique de la frontière'},expedition,a0)
    await db.query("INSERT INTO collective_log_v51(expedition,phase,result) VALUES($1,3,'Étape terminée')",[expedition])
    await collectiveDiscoveryStaff(db,f.staff,{id:expedition,operation:'collectif-reconnaître-découverte',sciences:'Relevé vérifié',passeurs:'Accès vérifié'})
    await expansionOfferStaff(db,f.staff,{id:expedition,operation:'collectif-ouverture-expansion',choix:'ouvrir',source:'Partage de la découverte'})
  })
  await assert.rejects(transaction(db=>registerFrontierCharter(db,f.staff,world.id,'Charte avant publication')),{code:'frontière'})
  assert.deepEqual(await chartedWorlds(pool(),world.id),[])
  await pool().query('UPDATE collective_discoveries_v51 SET publication_requested_at=now() WHERE expedition=$1',[expedition])
  await transaction(db=>collectiveDiscoveryStaff(db,f.staff,{id:expedition,operation:'collectif-publier-découverte'}))
  const [notice]=await chartedWorlds(pool(),world.id)
  assert.equal(notice.profile,'')
  assert.deepEqual(notice.record,{geography:'Notice publique de la frontière'})
  assert.equal((await frontierDefences(pool())).find(w=>w.id===world.id)?.profile,world.profile)
  await transaction(db=>registerFrontierCharter(db,f.staff,world.id,'Charte de la découverte publiée'))
  assert.equal((await one(pool(),'SELECT atlas_accueil_v51($1) AS eligible',[world.id]))?.eligible,false)
  const [charted]=await chartedWorlds(pool(),world.id)
  assert.equal(charted.profile,world.profile)
  assert.deepEqual(charted.record,notice.record)
  assert.equal(charted.art,false)

  await publishStep(f.staff,12,'ouvrir')
  await pool().query('UPDATE war_groups SET place=$2,depot=$2 WHERE id=$1',[army,a0])
  await pool().query("INSERT INTO war_units(id,army,born,source) VALUES('renfort-découverte',$1,12,'renfort-découverte')",[army])
  await warrant(f.staff,amber,12,20)
  await transaction(async db=>{
    const stock=await storage(db,a0,12)
    await post(db,{id:'recette-colonie-découverte',cycle:12,kind:'essai',label:'Approvisionnement du relevé',detail:{}},[
      {asset:'C',units:20,from:'source:essai',to:owner},
      {asset:'V',units:Math.min(10,stock.cap.V-stock.used.V),from:'source:essai',to:owner,fief:a0},
    ])
  })
  await order(f.lord,{cycle:'12',cible:world.id})
  await pay(12)
  await freeze(f.staff,12)
  await publishStep(f.staff,12,'publier')
  assert.equal((await project(12))?.state,'chantier')
  await publishStep(f.staff,13,'ouvrir')
  assert.equal(await one(pool(),'SELECT 1 FROM eco_operations WHERE id=$1',['production/13/'+world.id]),undefined)
  await freeze(f.staff,13)
  await publishStep(f.staff,13,'publier')
  assert.equal((await project(12))?.state,'investie')
  assert.equal((await one(pool(),'SELECT profile FROM eco_world_records WHERE fief=$1',[world.id]))?.profile,world.profile)
  await publishStep(f.staff,14,'ouvrir')
  assert.equal((await one(pool(),'SELECT detail FROM eco_operations WHERE id=$1',['production/14/'+world.id]))?.detail.profile,world.profile)
  assert.equal((await one(pool(),'SELECT opening FROM welcome_worlds WHERE fief=$1',[world.id]))?.opening,'réserve')
})
