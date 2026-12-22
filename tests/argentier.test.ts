import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {pool,transaction} from '../lib/db'
import {migrate} from '../lib/setup'
import {houseAccount,post} from '../lib/economy-ledger'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal,publishStep,freeze} from './campagne-terrestre'
import {privateDealAction} from '../lib/private-deals'
import {marketOrder} from '../lib/economy-orders'
import {cabinet,stockGaps} from '../lib/argentier'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
 cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 await migrate()
 f=await landFixture()
 await pool().query("UPDATE houses SET listed=true WHERE id IN ($1,$2)",[amber,opal])
 await pool().query("UPDATE people SET skills=ARRAY['NEGOCE'] WHERE id=$1",[f.lord.person])
})
after(async()=>{await closeTestPool(pool());await cluster.stop()})

test('Un Argentier sans mandat voit les cours seuls, un conseiller peut lire le budget',async()=>{
 const db=pool()
 assert.equal(await cabinet(db,f.member),undefined)
 await db.query("UPDATE people SET profession='BANQUIER_COURTIER' WHERE id=$1",[f.member.person])
 const desk=await cabinet(db,f.member)
 assert.ok(desk&&!desk.read&&!desk.contracts&&!desk.forecast)
 assert.deepEqual(desk.stock,[])
 assert.equal((await cabinet(db,f.lord))!.forecast,undefined)
 await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller',$2)",[f.officer.id,amber])
 await publishStep(f.staff,1,'ouvrir')
 await transaction(db=>post(db,{id:'fixture/cabinet',kind:'essai',label:'Trésor',cycle:1,detail:{}},[
   {asset:'C',units:60,from:'source:test',to:houseAccount(opal)},
   {asset:'A',units:4,from:'source:test',to:houseAccount(amber),fief:'ronce'}
 ]))
 const reader=await cabinet(db,f.officer)
 assert.ok(reader?.forecast&&!reader.manage&&!reader.contracts)
})

test('Ordres et ventes rattachés au bon trésor, sans double déduction',async()=>{
 const db=pool()
 const ref={cycle:'1',compte:'maison',matière:'A',fief:'ronce',quantité:'1',prix:'7'}
 const before=(await cabinet(db,f.other))!.forecast!
 await transaction(t=>marketOrder(t,f.other,{...ref,id:randomUUID(),operation:'ordre-ouvrir'}))
 await transaction(t=>marketOrder(t,f.lord,{...ref,id:randomUUID(),operation:'offrir'}))
 const buyer=(await cabinet(db,f.other))!,seller=(await cabinet(db,f.lord))!
 assert.equal(buyer.forecast!.available,before.available-7)
 assert.equal(buyer.forecast!.closing,before.closing)
 assert.equal(buyer.orders.length,1)
 assert.equal(buyer.offers.length,0)
 assert.equal(seller.orders.length,0)
 assert.equal(seller.offers.length,1)
 assert.equal((await cabinet(db,f.officer))!.offers.length,0)
})

test('Deux signatures, échéance future, incident prioritaire et révocation',async()=>{
 const db=pool(),id=randomUUID(),ref={cycle:'1',id,version:'1',operation:'signer',confirmer:'oui'}
 await transaction(t=>privateDealAction(t,f.lord,{...ref,operation:'proposer',partenaire:opal,sens:'vente',fief:'ronce',matière:'A',quantité:'3',prix:'8',cycles:'3'}))
 await transaction(t=>privateDealAction(t,f.lord,ref))
 assert.match((await cabinet(db,f.other))!.tasks[0].label,/examiner/)
 await transaction(t=>privateDealAction(t,f.other,ref))
 const seller=(await cabinet(db,f.lord))!
 assert.match(seller.tasks[0].label,/Cycle 2/)
 assert.equal(seller.tasks[0].href,'/jeu/comptoirs#vente-'+id)
 assert.deepEqual(seller.quotes,[])
 assert.equal(seller.shortages[0].missing,3)
 await transaction(t=>post(t,{id:'fixture/second',kind:'essai',label:'Réassort',cycle:1,detail:{}},[
   {asset:'A',units:2,from:'source:test',to:houseAccount(amber),fief:'ronce'}
 ]))
 const second={...ref,id:randomUUID()}
 await transaction(t=>privateDealAction(t,f.lord,{...second,operation:'proposer',partenaire:opal,sens:'vente',fief:'ronce',matière:'A',quantité:'2',prix:'6',cycles:'2'}))
 for(const a of [f.lord,f.other])await transaction(t=>privateDealAction(t,a,second))
 const combined=(await cabinet(db,f.lord))!.shortages
 assert.equal(combined.length,1)
 assert.equal(combined[0].units,5)
 assert.equal(combined[0].missing,5)
 assert.deepEqual((await cabinet(db,f.other))!.shortages,[])
 assert.deepEqual((await cabinet(db,f.officer))!.shortages,[])
 assert.deepEqual((await cabinet(db,f.officer))!.tasks,[])
 assert.deepEqual((await cabinet(db,f.member))!.tasks,[])
 await freeze(f.staff,1)
 await publishStep(f.staff,1,'publier')
 await publishStep(f.staff,2,'ouvrir')
 const buyer=(await cabinet(db,f.other))!
 assert.equal(buyer.orders.length,0)
 assert.equal(buyer.tasks[0].label,'Échéance bloquée')
 await db.query("DELETE FROM mandates WHERE account=$1 AND role='conseiller'",[f.officer.id])
 assert.equal(await cabinet(db,f.officer),undefined)
})

test('Une réserve et un autre dépôt ne couvrent pas les ventes locales',()=>{
 const stock=[{resource:'A',fief:'ronce',available:'2',total:'6'},{resource:'A',fief:'selas',available:8}]
 const gaps=stockGaps([{resource:'A',fief:'ronce',units:5},{resource:'A',fief:'selas',units:5}],stock)
 assert.deepEqual(gaps,[{resource:'A',fief:'ronce',units:5,free:2,missing:3}])
})
