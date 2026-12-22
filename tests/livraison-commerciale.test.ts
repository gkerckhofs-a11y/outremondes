import pg from 'pg'
import {readFile} from 'node:fs/promises'
import {snapshot,restore} from '../lib/backup'
import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {pool,transaction,one,type Actor,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {houseAccount,available,post,checkBooks} from '../lib/economy-ledger'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal,publishStep,freeze} from './campagne-terrestre'
import {privateDealAction,privateDesk} from '../lib/private-deals'
import {assistanceAction,settleAssistance} from '../lib/house-assistance'
import {configureIndividualModule} from '../lib/individual-modules'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
const buyer=houseAccount(opal),seller=houseAccount(amber),guild='guilde:passeurs'
const cash=(h:string)=>available(pool(),h,'C')
const stock=(h:string,site='ronce')=>available(pool(),h,'A',site)
const fuel=()=>available(pool(),guild,'N','ronce')
const send=(a:Actor,fields:Fields)=>transaction(db=>privateDealAction(db,a,fields))
const draft=()=>({operation:'proposer',cycle:'1',id:randomUUID(),partenaire:opal,sens:'vente',fief:'ronce',matière:'A',
  quantité:'3',prix:'11',destination:'selas',organisation:'acheteur',payeur:'vendeur',risque:'vendeur'})
const sign=(id:string,operation='signer')=>({operation,cycle:'1',id,version:'1',confirmer:'oui'})
const read=async(id:string)=>(await privateDesk(pool(),f.other))!.deals.find(d=>d.id===id)!.shipping!
const visa=(id:string,cycle='1')=>transaction(db=>assistanceAction(db,f.staff,{operation:'visa',cycle,id,etape:'aller',depot:'ronce'}))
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

test('Dépôts, capacité, contre-offre et rappel avant passage',async()=>{
 const d={...draft(),destination:'clairval'},start=await cash(seller),price=await cash(buyer)
 await assert.rejects(send(f.lord,{...d,quantité:'9'}))
 await assert.rejects(send(f.lord,{...d,destination:'ronce'}))
 await send(f.lord,d)
 await send(f.lord,sign(d.id))
 assert.equal(await cash(seller),start-3)
 assert.equal(await stock(seller),9)
 await send(f.other,{...d,...sign(d.id,'contrer'),payeur:'acheteur'})
 assert.equal(await cash(seller),start)
 assert.equal(await stock(seller),12)
 const op=(name:string)=>({...sign(d.id,name),version:'2'})
 await send(f.other,op('signer'))
 assert.equal(await cash(buyer),price-14)
 await send(f.lord,op('signer'))
 const pact=(await read(d.id)).pact!
 await assert.rejects(visa(pact))
 await assert.rejects(send(f.lord,op('expédier')))
 await send(f.other,op('expédier'))
 await assert.rejects(transaction(db=>assistanceAction(db,f.lord,sign(pact,'rappeler'))))
 await visa(pact)
 assert.equal(await fuel(),2)
 await send(f.other,op('rappeler'))
 await assert.rejects(send(f.other,op('rappeler')))
 assert.equal(await fuel(),3)
 assert.equal(await cash(buyer),price)
 assert.equal(await stock(seller),12)
 await checkBooks(pool(),1)
})

test('Trajet local, prix sous séquestre et blocage sanitaire',async()=>{
 const d=draft(),start=await cash(seller),price=await cash(buyer)
 await send(f.lord,d);await send(f.lord,sign(d.id));await send(f.other,sign(d.id))
 await send(f.other,sign(d.id,'expédier'))
 await pool().query("INSERT INTO college_orders(id,cycle,world,scope,reason,expires,issuer) VALUES(gen_random_uuid(),1,'selas','totale','Recette',now()+interval '1 hour',$1)",[f.staff.id])
 await transaction(db=>settleAssistance(db,1,'après-combats'))
 assert.match((await read(d.id)).waiting!,/Quarantaine/)
 assert.equal(await cash(seller),start-1)
 await pool().query("UPDATE college_orders SET released=now() WHERE world='selas'")
 for(let i=0;i<2;i++)await transaction(db=>settleAssistance(db,1,'après-combats'))
 assert.equal(await cash(seller),start+10)
 assert.equal(await cash(buyer),price-11)
 assert.equal(await stock(buyer,'selas'),3)
 assert.equal((await read(d.id)).paid,11)
 await checkBooks(pool(),1)
})

test('Piraterie, prorata ou prix intégral, visa et gel sans double règlement',async()=>{
 const db=pool()
 await db.query("INSERT INTO ransom_settings(enabled) VALUES(true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
 await db.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(1,'corsaires','{}') ON CONFLICT DO NOTHING")
 const ids:string[]=[]
 for(const risque of ['vendeur','acheteur']){
  const d={...draft(),destination:'clairval',risque,protection:'1'}
  await send(f.lord,d);await send(f.lord,sign(d.id));await send(f.other,sign(d.id))
  await send(f.other,sign(d.id,'expédier'))
  const pact=(await read(d.id)).pact!
  await db.query("UPDATE house_assistance SET raid_seed='00000000-0000-4000-8000-000000000007' WHERE id=$1",[pact])
  ids.push(d.id)
 }
 await transaction(c=>settleAssistance(c,1,'après-combats'))
 assert.match((await read(ids[0])).waiting!,/Visa/)
 for(const id of ids){const pact=(await read(id)).pact!;await visa(pact);await visa(pact)}
 assert.equal(await fuel(),1)
 await freeze(f.staff,1)
 await publishStep(f.staff,1,'publier');await publishStep(f.staff,1,'publier')
 const first=await read(ids[0]),second=await read(ids[1])
 assert.match(first.raid_report!,/Attaque pirate/)
 assert.ok(first.received!<3)
 assert.equal(first.paid,Math.floor(11*first.received!/3))
 assert.equal(second.paid,11)
 assert.equal(await stock(buyer,'clairval'),first.received!+second.received!)
 assert.equal(await fuel(),1)
 assert.equal(await cash(guild),6)
 await checkBooks(db,1)
})

test('Attente intercycle, restitution du visa inutilisé, restauration et rappel par le partenaire',async()=>{
 const db=pool()
 await publishStep(f.staff,2,'ouvrir')
 const d={...draft(),cycle:'2',destination:'clairval',payeur:'acheteur',quantité:'1'}
 const op=(operation:string)=>({...sign(d.id,operation),cycle:'2'})
 await send(f.lord,d)
 await send(f.other,op('signer'))
 await send(f.lord,op('signer'))
 await send(f.other,op('expédier'))
 const pact=(await read(d.id)).pact!
 await visa(pact,'2')
 assert.equal(await fuel(),0)
 await db.query("INSERT INTO college_orders(id,cycle,world,scope,reason,expires,issuer) VALUES(gen_random_uuid(),2,'clairval','totale','Recette',now()+interval '1 hour',$1)",[f.staff.id])
 await freeze(f.staff,2)
 await publishStep(f.staff,2,'publier')
 assert.equal(await fuel(),1)
 assert.equal((await read(d.id)).status,'signé')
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
  assert.deepEqual((await snapshot(target)).data.eco_deliveries,copy.data.eco_deliveries)
  await checkBooks(target,2)
 }finally{await closeTestPool(target)}
 await publishStep(f.staff,3,'ouvrir')
 const before=await cash(buyer),units=await stock(seller)
 await send(f.lord,{...op('rappeler'),cycle:'3'})
 assert.equal(await cash(buyer),before+14)
 assert.equal(await stock(seller),units+1)
 await checkBooks(db,3)
})
