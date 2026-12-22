import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {pool,transaction,one,type Actor,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {marketOrder} from '../lib/economy-orders'
import {houseAccount,personalAccount,available,post,checkBooks} from '../lib/economy-ledger'
import {marketHistory} from '../lib/galactic-market'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal,publishStep,freeze,makeFixtureActor} from './campagne-terrestre'
import {snapshot,restore} from '../lib/backup'
import {readFile} from 'node:fs/promises'
import pg from 'pg'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
const treasury=houseAccount(opal),supplier=houseAccount(amber)
const act=(a:Actor,fields:Fields)=>transaction(db=>marketOrder(db,a,fields))
const cash=()=>available(pool(),treasury,'C')
const stock=(owner:string)=>available(pool(),owner,'A','ronce')
before(async()=>{
 cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 await migrate()
 f=await landFixture()
 await publishStep(f.staff,1,'ouvrir')
 await transaction(db=>post(db,{id:'fixture/ordres',kind:'essai',label:'Marché',cycle:1,detail:{}},[
   {asset:'C',units:15,from:'source:test',to:treasury},
   ...[supplier,personalAccount(f.member.person)].map(to=>({asset:'A' as const,units:4,from:'source:test',to,fief:'ronce'}))
 ]))
})
after(async()=>{await closeTestPool(pool());await cluster.stop()})
import {privateDealAction,privateDesk} from '../lib/private-deals'
const send=(a:Actor,fields:Fields)=>transaction(db=>privateDealAction(db,a,fields))
const draft=()=>({operation:'proposer',cycle:'1',id:randomUUID(),partenaire:opal,sens:'vente',fief:'ronce',matière:'A',quantité:'2',prix:'6',note:'Convention confidentielle'})
const sign=(id:string,version='1')=>({operation:'signer',cycle:'1',id,version,confirmer:'oui'})

test('Accès privé, proposition par Négoce et double signature de la bonne version',async()=>{
 const db=pool(),d=draft(),start=await cash()
 await db.query("UPDATE houses SET listed=true WHERE id IN ($1,$2)",[amber,opal])
 await db.query("UPDATE people SET skills=ARRAY['NEGOCE'] WHERE id IN ($1,$2)",[f.lord.person,f.member.person])
 await assert.rejects(send(f.officer,d))
 await assert.rejects(send(f.lord,{...d,partenaire:amber}))
 await send(f.member,d)
 await assert.rejects(send(f.member,d))
 assert.equal(await privateDesk(db,f.officer),undefined)
 const outsider=await makeFixtureActor('valdrenn','Témoin externe',['NEGOCE'])
 assert.equal((await privateDesk(db,outsider))?.deals.length,0)
 await assert.rejects(send(outsider,{...sign(d.id),operation:'clore'}))
 assert.equal(await stock(supplier),4)
 await assert.rejects(send(f.member,sign(d.id)))
 await send(f.lord,sign(d.id))
 assert.equal(await stock(supplier),2)
 await assert.rejects(act(f.lord,{...d,id:randomUUID(),operation:'offrir',compte:'maison',quantité:'3'}))
 await send(f.other,{...d,operation:'contrer',version:'1',prix:'5'})
 assert.equal(await stock(supplier),4)
 await assert.rejects(send(f.lord,sign(d.id)))
 await send(f.other,sign(d.id,'2'))
 assert.equal(await cash(),start-5)
 const attempts=await Promise.allSettled([1,2].map(()=>send(f.lord,{...sign(d.id,'2'),prix:'999'})))
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
 assert.equal(await cash(),start-5)
 assert.equal(await stock(treasury),2)
 assert.equal(await stock(supplier),2)
 const deal=(await privateDesk(db,f.other))!.deals[0]
 assert.equal(deal.state,'exécuté')
 assert.equal(deal.history.length,5)
 assert.equal(deal.history.at(-1)?.record.price,6)
 assert.deepEqual(await marketHistory(db,['ronce']),[])
 assert.equal((await one(db,"SELECT count(*)::int n FROM eco_offers WHERE state='vendue'"))?.n,1)
 await checkBooks(db,1)
})

test('Mandat retiré, annulation et refus sans transfert',async()=>{
 const db=pool(),d=draft(),start=await cash()
 await db.query("INSERT INTO mandates VALUES($1,'intendance',$2)",[f.staff.id,opal])
 await send(f.staff,{...d,partenaire:amber,sens:'achat'})
 await send(f.staff,sign(d.id))
 await db.query("DELETE FROM mandates WHERE account=$1 AND role='intendance'",[f.staff.id])
 await assert.rejects(send(f.lord,sign(d.id)),/mandat/)
 assert.equal(await cash(),start-6)
 assert.equal(await stock(supplier),2)
 await send(f.other,{...sign(d.id),operation:'clore'})
 assert.equal(await cash(),start)
 const next=draft()
 await send(f.lord,next)
 await send(f.other,{...sign(next.id),operation:'clore'})
 await assert.rejects(send(f.lord,sign(next.id)))
})

test('Sauvegarde des réserves privées et libération au gel',async()=>{
 const db=pool(),d=draft()
 await send(f.lord,d)
 await send(f.lord,sign(d.id))
 assert.equal(await stock(supplier),0)
 const copy=await snapshot(db)
 await cluster.pg.createDatabase('restauration_contrats')
 const target=new pg.Pool({connectionString:cluster.url.replace(/\/postgres$/,'/restauration_contrats')})
 try{
  await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
  for(const name of copy.migrations){
   await target.query(await readFile('migrations/'+name,'utf8'))
   await target.query('INSERT INTO migrations(name) VALUES($1)',[name])
  }
  await target.query("INSERT INTO campaign(kind) VALUES('test')")
  await restore(target,copy)
  assert.equal(await available(target,supplier,'A','ronce'),0)
  assert.deepEqual((await snapshot(target)).data.eco_private_history,copy.data.eco_private_history)
 }finally{await closeTestPool(target)}
 await freeze(f.staff,1)
 assert.equal(await stock(supplier),2)
 await assert.rejects(send(f.other,sign(d.id)))
 await checkBooks(db,1)
})
