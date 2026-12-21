import {test} from 'node:test'
import assert from 'node:assert/strict'
import {closeTestPool,startCluster} from './cluster'
import {landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,transaction} from '../lib/db'
import {markNexusVisit,nexusReturn} from '../lib/nexus-return'

test('Nexus · première visite, retour, confidentialité et rechargement',async()=>{
  const pg=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
  const db=pool()
  try{
    await migrate()
    const {lord,other}=await landFixture()
    const read=()=>nexusReturn(db,lord.id,lord.person)
    const visit=()=>transaction(t=>markNexusVisit(t,lord.id))
    assert.equal((await read()).since,null)
    assert.equal((await read()).first,null)
    await Promise.all([visit(),visit()])
    const log=await db.query("UPDATE events SET created_at=now()-interval '2 hours' WHERE action='nexus.visite'")
    assert.equal(log.rowCount,1)
    await db.query(`INSERT INTO political_messages(id,author,recipient,title,body,hidden)
      VALUES(gen_random_uuid(),$1,$2,'A','a',false),(gen_random_uuid(),$1,$2,'B','b',true),
      (gen_random_uuid(),$2,$1,'C','c',false)`,[other.id,lord.id])
    await db.query(`INSERT INTO notifications(account,body,created_at) VALUES
      ($1,'A',now()),($2,'B',now()),($1,'C',now()-interval '3 hours'),
      ($1,'Une missive vous attend dans les Correspondances.',now())`,[lord.id,other.id])
    await db.query(`INSERT INTO imperial_dispatches(id,title,body,publish_at,withdrawn,author) VALUES
      (gen_random_uuid(),'A','a',now(),false,$1),(gen_random_uuid(),'B','b',now(),true,$1),
      (gen_random_uuid(),'C','c',now()+interval '1 hour',false,$1)`,[other.id])
    await visit()
    const result=await read()
    assert.ok(result.since)
    assert.ok(result.first)
    assert.deepEqual([result.alerts,result.letters,result.dispatches],[1,1,1])
    await visit()
    assert.deepEqual(await read(),result)
    assert.equal((await nexusReturn(db,other.id,lord.person)).since,null)
  }finally{await closeTestPool(db);await pg.stop()}
})
