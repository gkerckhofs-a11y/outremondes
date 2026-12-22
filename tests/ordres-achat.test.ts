import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {pool,transaction,one,type Actor,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {marketOrder} from '../lib/economy-orders'
import {houseAccount,personalAccount,available,post,checkBooks} from '../lib/economy-ledger'
import {marketHistory,orderBook} from '../lib/galactic-market'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal,publishStep,freeze,a0} from './campagne-terrestre'
import {snapshot,restore} from '../lib/backup'
import {readFile} from 'node:fs/promises'
import pg from 'pg'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
const treasury=houseAccount(opal),supplier=houseAccount(amber)
const act=(a:Actor,fields:Fields)=>transaction(db=>marketOrder(db,a,fields))
const open=()=>({operation:'ordre-ouvrir',id:randomUUID(),compte:'maison',cycle:'1',fief:'ronce',matière:'A',quantité:'2',prix:'3'})
const sell=(id:string,compte='maison')=>({id,operation:'ordre-servir',compte,cycle:'1'})
const cancel=(id:string)=>({id,operation:'ordre-retirer',compte:'maison',cycle:'1'})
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

test('Publication, couverture, dépôt, droits de retrait et double clic',async()=>{
 const order=open(),start=await cash()
 await assert.rejects(act(f.member,order),/mandat/)
 await assert.rejects(act(f.other,{...order,compte:'personnage'}))
 await assert.rejects(act(f.other,{...order,fief:a0}),/Atlas/)
 await assert.rejects(act(f.other,{...order,quantité:'0'}))
 await Promise.all([act(f.other,order),act(f.other,order)])
 assert.equal(await cash(),start-3)
 await assert.rejects(act(f.other,{...order,prix:'5'}))
 await assert.rejects(act(f.other,{...open(),prix:String(start)}),/trésor/)
 assert.deepEqual(await marketHistory(pool(),['ronce']),[])
 assert.equal((await orderBook(pool(),1,[],null)).length,0)
 await assert.rejects(act(f.lord,cancel(order.id)))
 await assert.rejects(act(f.other,sell(order.id,'personnage')))
 await assert.rejects(act(f.lord,sell(order.id)),/Négoce/)
 await act(f.other,cancel(order.id))
 await act(f.other,cancel(order.id))
 await assert.rejects(act(f.member,sell(order.id,'personnage')))
 assert.equal(await cash(),start)
})
test('Concurrence entre vendeur personnel et Maison, règlement unique et cours pondéré',async()=>{
 const db=pool(),order=open(),start=await cash()
 await db.query("UPDATE people SET skills=ARRAY['NEGOCE'] WHERE id=$1",[f.lord.person])
 await act(f.other,order)
 const offers=[()=>act(f.lord,sell(order.id)),()=>act(f.member,{...sell(order.id,'personnage'),prix:'999',quantité:'9'})]
 const results=await Promise.allSettled(offers.map(run=>run()))
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 await offers[results.findIndex(r=>r.status==='fulfilled')]()
 assert.equal(await stock(treasury),2)
 assert.equal(await cash(),start-3)
 assert.equal(await stock(supplier)+await stock(personalAccount(f.member.person)),6)
 assert.deepEqual(await marketHistory(db,['ronce']),[{resource:'A',cycle:1,units:2,credits:3,sales:1}])
 assert.equal((await orderBook(db,1,['ronce'],null)).length,0)
 await assert.rejects(act(f.other,cancel(order.id)))
 await checkBooks(db,1)
})
test('Mandat retiré, stock insuffisant et annulation par le titulaire',async()=>{
 const db=pool(),start=await cash(),order=open()
 await db.query("INSERT INTO mandates VALUES($1,'intendance',$2)",[f.staff.id,opal])
 await act(f.staff,order)
 await db.query("DELETE FROM mandates WHERE account=$1 AND role='intendance'",[f.staff.id])
 await assert.rejects(act(f.lord,sell(order.id)),/mandat/)
 await act(f.other,cancel(order.id))
 const large={...open(),quantité:'7'}
 await act(f.other,large)
 await assert.rejects(act(f.lord,sell(large.id)),/stock/)
 assert.equal(await cash(),start-3)
 await act(f.other,cancel(large.id))
 assert.equal(await cash(),start)
})
test('Restauration, fin naturelle et gel libèrent les crédits sans vente',async()=>{
 const db=pool(),start=await cash(),order=open()
 await act(f.other,order)
 const copy=await snapshot(db)
 assert.ok(copy.data.eco_buy_orders.length)
 await cluster.pg.createDatabase('restauration_ordres')
 const target=new pg.Pool({connectionString:cluster.url.replace(/\/postgres$/,'/restauration_ordres')})
 try{
  await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
  for(const name of copy.migrations){
   await target.query(await readFile('migrations/'+name,'utf8'))
   await target.query('INSERT INTO migrations(name) VALUES($1)',[name])
  }
  await target.query("INSERT INTO campaign(kind) VALUES('test')")
  await restore(target,copy)
  assert.equal(await available(target,treasury,'C'),start-3)
  await target.query("UPDATE eco_cycles SET starts=now()-interval '2 days',ends=now()-interval '1 day'")
  assert.equal(await available(target,treasury,'C'),start)
 }finally{await closeTestPool(target)}
 await freeze(f.staff,1)
 assert.equal(await cash(),start)
 assert.equal((await one(db,'SELECT state FROM eco_buy_orders WHERE id=$1',[order.id]))?.state,'expiré')
 await assert.rejects(act(f.lord,sell(order.id)))
 await checkBooks(db,1)
})
