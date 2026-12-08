import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { awardAura } from '../lib/aura'
import { frontierDefences } from '../lib/frontier-defence'
import { registerFrontierCharter } from '../lib/frontier-colony'
import { one, pool, transaction } from '../lib/db'
import { available, houseAccount, post, storage } from '../lib/economy-ledger'
import { freightOrder, localFreightDepots } from '../lib/economy-freight'
import { migrate } from '../lib/setup'
import { warAuraAction } from '../lib/war-aura'
import { prepareAtlasVisibility } from '../scripts/audit-atlas-v51'
import { a0, a1, amber, firstArmy, freeze, landFixture, order, publishStep, simulate, warrant } from './campagne-terrestre'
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
  await order(f.lord,{cycle:'2',cible:colony})
  await pay(2)
  await freeze(f.staff,2)
  await publishStep(f.staff,2,'publier')
  assert.equal((await project(2))?.state,'chantier')
  assert.deepEqual(await status(),{holder:null,controller:amber,ancestral:null})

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
