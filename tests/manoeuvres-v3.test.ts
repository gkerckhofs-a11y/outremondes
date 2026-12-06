import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { one,pool,transaction } from '../lib/db'
import { configureIndividualModule } from '../lib/individual-modules'
import { available,houseAccount } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { registerLegion } from '../lib/war-cycle'
import { closeTestPool,startCluster } from './cluster'
import { a0,a1,amber,b1,firstArmy,freeze,landFixture,order,publishStep,warrant } from './campagne-terrestre'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()
  await transaction(db=>configureIndividualModule(db,f.staff,{module:'cohortes',actif:'oui'}))
  await pool().query("INSERT INTO eco_buildings(fief,kind,active_from,source) VALUES($1,'fortification',1,'Scène de recette')",[b1])
  await publishStep(f.staff,1,'ouvrir');await warrant(f.staff,amber,1)
  await transaction(db=>registerLegion(db,1,amber,a0,'renfort-des-verrières'))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Le siège consomme deux crédits et un alliage, respecte le titre et ne retire le bastion qu’après le combat',async()=>{
  const alloy=()=>available(pool(),houseAccount(amber),'A',a0),start=await alloy()
  await assert.rejects(order(f.lord,{ordre:'assiéger',cible:a1}),{code:'ordre'})
  await order(f.lord,{ordre:'assiéger',cible:b1})
  await freeze(f.staff,1)
  assert.equal((await one(pool(),"SELECT damaged FROM eco_buildings WHERE fief=$1",[b1]))?.damaged,false)
  await publishStep(f.staff,1,'publier')
  assert.equal((await one(pool(),"SELECT damaged FROM eco_buildings WHERE fief=$1",[b1]))?.damaged,true)
  assert.equal(await alloy(),start-1);assert.equal((await one(pool(),"SELECT quantity FROM eco_moves WHERE operation=$1",['manœuvre/1/'+firstArmy(amber)]))?.quantity,2)
  assert.equal((await one(pool(),'SELECT holder=controller AS intact FROM fiefs WHERE id=$1',[b1]))?.intact,true)
})
test('Scission puis regroupement par deux ordres concordants, provenance et effectif conservés',async()=>{
  await publishStep(f.staff,2,'ouvrir');await warrant(f.staff,amber,2)
  const id=(await one(pool(),'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL ORDER BY id',[firstArmy(amber)]))!.id
  await assert.rejects(order(f.lord,{cycle:'2',ordre:'réorganiser',cible:a1,detacher:'cohorte-inconnue'}),{code:'cohortes'})
  await order(f.lord,{cycle:'2',ordre:'réorganiser',cible:a1,detacher:id})
  await freeze(f.staff,2);await publishStep(f.staff,2,'publier')
  const detachment=await one(pool(),'SELECT g.id FROM war_groups g JOIN war_units u ON u.army=g.id WHERE g.place=$1 AND u.id=$2 AND u.retired IS NULL',[a1,id])
  assert.ok(detachment);assert.notEqual(detachment.id,firstArmy(amber))
  await publishStep(f.staff,3,'ouvrir');await warrant(f.staff,amber,3)
  await order(f.lord,{cycle:'3',ordre:'réorganiser',groupe:detachment.id,cible:a0,depot:a0,detacher:id})
  await order(f.lord,{cycle:'3',ordre:'réorganiser',cible:a1,detacher:''})
  await freeze(f.staff,3);await publishStep(f.staff,3,'publier')
  assert.equal((await one(pool(),'SELECT army FROM war_units WHERE id=$1 AND retired IS NULL',[id]))?.army,firstArmy(amber))
  assert.equal((await one(pool(),'SELECT place FROM war_groups WHERE id=$1',[detachment.id]))?.place,null)
})
