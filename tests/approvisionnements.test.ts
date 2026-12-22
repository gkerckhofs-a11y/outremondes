import pg from 'pg'
import {readFile} from 'node:fs/promises'
import {snapshot,restore} from '../lib/backup'
import {houseBudgetForecast} from '../lib/house-budget-forecast'
import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {pool,transaction,one,type Actor,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {houseAccount,available,post,checkBooks} from '../lib/economy-ledger'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal,publishStep,freeze,simulate} from './campagne-terrestre'
import {privateDealAction,privateDesk} from '../lib/private-deals'
import {configureIndividualModule} from '../lib/individual-modules'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
const buyer=houseAccount(opal),seller=houseAccount(amber),guild='guilde:passeurs'
const cash=(h:string)=>available(pool(),h,'C')
const stock=(h:string,site='ronce')=>available(pool(),h,'A',site)
const send=(a:Actor,fields:Fields)=>transaction(db=>privateDealAction(db,a,fields))
const draft=()=>({operation:'proposer',cycle:'1',id:randomUUID(),partenaire:opal,sens:'vente',fief:'ronce',matière:'A',
  quantité:'3',prix:'11',destination:'selas',organisation:'acheteur',payeur:'vendeur',risque:'vendeur'})
const sign=(id:string,operation='signer')=>({operation,cycle:'1',id,version:'1',confirmer:'oui'})
before(async()=>{
 cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 await migrate()
 f=await landFixture()
 const db=pool()
 await db.query("UPDATE houses SET listed=true WHERE id IN ($1,$2)",[amber,opal])
 await db.query("UPDATE people SET skills=ARRAY['NEGOCE'] WHERE id=$1",[f.lord.person])
 await transaction(c=>configureIndividualModule(c,f.staff,{actif:'oui',module:'assistance'}))
 await publishStep(f.staff,1,'ouvrir')
 for(const [world,house] of [['ronce',amber],['selas',opal],['clairval',opal]])
   await db.query("UPDATE fiefs SET holder=$2,controller=$2,kind='attribué',reserved_for=NULL WHERE id=$1",[world,house])
 await transaction(db=>post(db,{id:'fixture/livraison',kind:'essai',label:'Transport',cycle:1,detail:{}},[
   {asset:'C',units:60,from:'source:test',to:buyer},{asset:'C',units:20,from:'source:test',to:seller},
   {asset:'A',units:12,from:'source:test',to:seller,fief:'ronce'},
   {asset:'N',units:3,from:'source:test',to:guild,fief:'ronce'}
 ]))
})
after(async()=>{await closeTestPool(pool());await cluster.stop()})
const dues=async(id:string)=>(await privateDesk(pool(),f.other))!.deals.find(d=>d.id===id)!.dues!
async function next(n:number){
 await freeze(f.staff,n)
 await publishStep(f.staff,n,'publier')
 const preview=await simulate(n+1,'ouvrir')
 assert.equal((await simulate(n+1,'ouvrir')).hash,preview.hash)
 await publishStep(f.staff,n+1,'ouvrir')
}
test('Durée négociée, pénurie, relance unique, convoi retardé et fin à l’amiable',async()=>{
 const spot={...draft(),destination:'',cycles:'4',quantité:'8',prix:'6'}
 await assert.rejects(send(f.lord,{...spot,cycles:'13'}))
 await send(f.lord,spot)
 await send(f.lord,sign(spot.id))
 await send(f.other,{...spot,operation:'contrer',version:'1',cycles:'5'})
 await assert.rejects(send(f.lord,sign(spot.id)))
 const signed={...sign(spot.id),version:'2'}
 const initial=await cash(buyer)
 await send(f.lord,signed)
 await send(f.other,signed)
 assert.equal(await cash(buyer),initial-6)
 assert.equal(await stock(buyer),8)
 assert.equal((await dues(spot.id)).length,5)
 const ship={...draft(),cycles:'4'}
 await send(f.lord,ship)
 await send(f.lord,sign(ship.id))
 await send(f.other,sign(ship.id))
 await next(1)
 assert.match((await dues(ship.id))[1].reason!,/convoi/)
 assert.match((await dues(spot.id))[1].reason!,/Stock/)
 const retry={...signed,cycle:'2',operation:'relancer'}
 await assert.rejects(send(f.member,retry))
 await transaction(db=>post(db,{id:'fixture/recharge',kind:'essai',label:'Réserve',cycle:2,detail:{}},[
   {asset:'A',units:8,from:'source:test',to:seller,fief:'ronce'}
 ]))
 const start=await cash(buyer)
 await send(f.other,retry)
 await assert.rejects(send(f.lord,retry))
 assert.equal(await cash(buyer),start-6)
 assert.equal(await stock(buyer),16)
 await next(2)
 assert.equal((await dues(ship.id))[1].state,'suspendue')
 await send(f.lord,{...sign(ship.id,'rappeler'),cycle:'3'})
 await next(3)
 assert.equal((await dues(spot.id))[2].state,'manquée')
 assert.equal((await dues(ship.id))[3].status,'transport')
 assert.equal((await privateDesk(pool(),f.lord))!.deals.filter(d=>d.series===ship.id).length,1)
 const stop={...signed,cycle:'4',operation:'résilier'}
 await send(f.lord,stop)
 await assert.rejects(send(f.lord,stop))
 assert.equal((await dues(spot.id))[4].state,'prévue')
 await send(f.other,stop)
 assert.equal((await dues(spot.id))[4].state,'annulée')
 assert.equal((await dues(spot.id))[0].status,'exécuté')
 await checkBooks(pool(),4)
})
test('Remise automatique, prévision sans double compte et sauvegarde des échéances',async()=>{
 const db=pool()
 await transaction(t=>post(t,{id:'fixture/stock4',kind:'essai',label:'Réserve',cycle:4,detail:{}},[
   {asset:'A',units:4,from:buyer,to:seller,fief:'ronce'}
 ]))
 const d={...draft(),cycle:'4',destination:'',cycles:'2',quantité:'2',prix:'1'}
 await send(f.lord,d)
 for(const a of [f.lord,f.other])await send(a,{...sign(d.id),cycle:'4'})
 const forecast=async()=> (await houseBudgetForecast(db,f.other,opal))!.forecast!.lines.filter(x=>x.ref===d.id)
 assert.equal((await forecast()).length,2)
 const initial=await stock(buyer)
 await next(4)
 assert.equal((await dues(d.id))[1].status,'exécuté')
 assert.equal(await stock(buyer),initial+2)
 assert.equal((await forecast()).length,0)
 const copy=await snapshot(db)
 await cluster.pg.createDatabase('copie_fret')
 const target=new pg.Pool({connectionString:cluster.url.replace(/\/postgres$/,'/copie_fret')})
 try{
  await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
  for(const name of copy.migrations){
   await target.query(await readFile('migrations/'+name,'utf8'))
   await target.query('INSERT INTO migrations(name) VALUES($1)',[name])
  }
  await target.query("INSERT INTO campaign(kind) VALUES('test')")
  await restore(target,copy)
  assert.deepEqual((await snapshot(target)).data.eco_supply_dues,copy.data.eco_supply_dues)
  await checkBooks(target,5)
 }finally{await closeTestPool(target)}
})
