import assert from 'node:assert/strict'
import { after,before,test } from 'node:test'
import { allowed,pool,one,transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { admissionHouse,launchMode,refreshFeudalRanks } from '../lib/feudal-v54'
import { houseAdminAction } from '../lib/house-admin-v54'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
const read=(id:string)=>one(pool(),'SELECT rank,renegade,direct,direct_counts FROM house_ranks_v54 WHERE id=$1',[id])
test('V5.4 : seuils, indépendance, rétrogradation et protection des duchés historiques',async()=>{
  assert.equal(await launchMode(pool()),'legacy')
  const db=pool()
  await db.query("INSERT INTO houses(id,name,state,overlord) VALUES('test-centre','Centre test','reconnu','varkhan')")
  for(let i=1;i<=3;i++){
    await db.query("INSERT INTO houses(id,name,state,overlord) VALUES($1,$1,'reconnu','test-centre')",['test-comte-'+i])
    for(let j=1;j<=2;j++)await db.query("INSERT INTO houses(id,name,state,overlord) VALUES($1,$1,'reconnu',$2)",['test-baron-'+i+'-'+j,'test-comte-'+i])
  }
  assert.equal((await read('test-baron-1-1'))?.rank,'BARON')
  assert.equal((await read('test-comte-1'))?.rank,'COMTE_ELECTEUR')
  assert.equal((await read('test-centre'))?.rank,'COMTE_ELECTEUR')
  assert.equal((await read('test-centre'))?.direct_counts,3)
  await db.query("UPDATE houses SET overlord=NULL WHERE id='test-centre'")
  assert.deepEqual(await read('test-centre'),{rank:'DUC',renegade:false,direct:3,direct_counts:3})
  await db.query("UPDATE houses SET overlord=NULL WHERE id='test-comte-3'")
  assert.deepEqual(await read('test-centre'),{rank:'COMTE_ELECTEUR',renegade:true,direct:2,direct_counts:2})
  await db.query("UPDATE houses SET overlord=NULL WHERE id='test-comte-2'")
  assert.equal((await read('test-centre'))?.rank,'BARON')
  assert.equal((await read('test-centre'))?.renegade,true)
  await db.query("UPDATE houses SET overlord='varkhan' WHERE id='test-centre'")
  assert.equal((await read('test-centre'))?.renegade,false)
  assert.equal((await read('varkhan'))?.rank,'DUC')
  await db.query("UPDATE launch_v54 SET mode='fondateurs' WHERE singleton")
  await transaction(db=>refreshFeudalRanks(db,null))
  assert.ok(await one(db,"SELECT 1 FROM political_seats WHERE seat='test-comte-1' AND chamber='lords'"))
  assert.ok(!await one(db,"SELECT 1 FROM political_seats WHERE seat='test-centre'"))
  const before=(await one(db,'SELECT count(*)::int n FROM house_rank_history_v54'))?.n
  await transaction(db=>refreshFeudalRanks(db,null))
  assert.equal((await one(db,'SELECT count(*)::int n FROM house_rank_history_v54'))?.n,before)
})

test('V5.4 : administration circonscrite à la Maison et titres honorifiques sans rang',async()=>{
  await assert.rejects(transaction(db=>admissionHouse(db,'test-comte-1')))
  await transaction(db=>admissionHouse(db,'varkhan'))
  const lord=await makeFixtureActor('test-comte-1','Seigneur test')
  const member=await makeFixtureActor('test-comte-1','Membre test')
  const foreign=await makeFixtureActor('test-comte-2','Membre étranger')
  await transaction(async db=>{
    const deed=await one(db,"INSERT INTO acts(house,kind,actor,details) VALUES($1,'reconnaissance',$2,'{}') RETURNING id",['test-comte-1',lord.id])
    await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)',['test-comte-1',lord.person,deed!.id])
  })
  await transaction(async db=>{
    const house='test-comte-1'
    await db.query('UPDATE houses SET founder=$1 WHERE id=$2',[lord.id,house])
    for(const role of ['administration-maison','intendance','conseiller','recruter','hommage','fiscalité','lettre-de-course','héraut']){
      assert.equal(await allowed(db,lord,role,house),true,role)
      assert.equal(await allowed(db,lord,role,'varkhan'),false,role)
    }
    assert.equal(await allowed(db,lord,'casting-maison',house),false)
    assert.equal(await allowed(db,member,'administration-maison',house),false)
    await db.query('UPDATE houses SET founder=NULL WHERE id=$1',[house])
    assert.equal(await allowed(db,lord,'administration-maison',house),false)
  })
  const mandate={operation:'mandat',maison:'test-comte-1',compte:member.id,role:'recruter',choix:'accorder'}
  await assert.rejects(transaction(db=>houseAdminAction(db,member,mandate)))
  await assert.rejects(transaction(db=>houseAdminAction(db,lord,{...mandate,compte:foreign.id})))
  await assert.rejects(transaction(db=>houseAdminAction(db,lord,{...mandate,role:'régie'})))
  await transaction(db=>houseAdminAction(db,lord,mandate))
  assert.ok(await one(pool(),"SELECT 1 FROM mandates WHERE account=$1 AND role='recruter' AND scope='test-comte-1'",[member.id]))
  const honour={operation:'honneur',maison:'test-comte-1',compte:member.id,choix:'accorder',label:'Gardien des archives'}
  await assert.rejects(transaction(db=>houseAdminAction(db,lord,{...honour,label:'Baron'})))
  await transaction(db=>houseAdminAction(db,lord,honour))
  assert.ok(await one(pool(),"SELECT 1 FROM house_honours_v54 WHERE person=$1 AND label='Gardien des archives'",[member.person]))
  assert.ok(!await one(pool(),'SELECT 1 FROM titles WHERE person=$1',[member.person]))
  await transaction(db=>houseAdminAction(db,lord,{...mandate,choix:'retirer'}))
  assert.ok(!await one(pool(),"SELECT 1 FROM mandates WHERE account=$1 AND role='recruter' AND scope='test-comte-1'",[member.id]))
})
