import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startCluster,closeTestPool} from './cluster'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {closedFreight,freightClosures} from '../lib/college-watch'
import {marketHistory} from '../lib/galactic-market'
import {freightStarts,localFreightDepots} from '../lib/economy-freight'
import {landFixture,amber,a0,a1} from './campagne-terrestre'

test('Bourse · cours pondérés, cycles sans transaction, confidentialité et départs locaux',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const {lord}=await landFixture()
  await db.query("INSERT INTO eco_cycles(number,state) SELECT n,'publié' FROM generate_series(1,12) n")
  const sale=(n:number,qty:number,price:number,state='vendue',world=a0)=>db.query(
    "INSERT INTO eco_offers(id,cycle,fief,seller,actor,resource,quantity,price,state) VALUES(gen_random_uuid(),$1,$2,'maison:essai-ambre',$3,'V',$4,$5,$6)",
    [n,world,lord.id,qty,price,state])
  for(const s of ['retirée','ouverte','expirée'])await sale(11,1,100,s)
  await sale(12,1,300,'vendue',a1)
  assert.deepEqual(await marketHistory(db,[a0]),[])
  for(let i=1;i<=10;i++)await sale(i,2,4)
  await sale(12,3,6)
  await sale(12,1,4)
  const results=await marketHistory(db,[a0])
  assert.deepEqual(results.map(q=>q.cycle),[12,10,9,8,7,6,5,4])
  assert.deepEqual(results[0],{resource:'V',cycle:12,units:4,credits:10,sales:2})
  const worlds=await localFreightDepots(db,amber)
  assert.equal(freightStarts(worlds).length,2)
  await db.query("INSERT INTO college_orders(id,cycle,world,scope,reason,expires,issuer) VALUES(gen_random_uuid(),12,$1,'totale','Recette',now()+interval '1 hour',$2)",[a1,lord.id])
  assert.equal(await closedFreight(db,12,a0,a1),true)
  assert.deepEqual(freightStarts(worlds,await freightClosures(db,12,[a0,a1])),[])
  await db.query('UPDATE college_orders SET released=now() WHERE world=$1',[a1])
  assert.equal(await closedFreight(db,12,a0,a1),false)
  assert.equal(freightStarts(worlds,await freightClosures(db,12,[a0,a1])).length,2)
  assert.deepEqual(freightStarts(worlds.map(w=>({...w,system_name:w.id}))),[])
 }finally{await closeTestPool(db);await pg.stop()}
})
