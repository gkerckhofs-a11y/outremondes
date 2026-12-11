import assert from 'node:assert/strict'
import { after,before,test } from 'node:test'
import { pool,one,transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { launchMode,refreshFeudalRanks } from '../lib/feudal-v54'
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
