import assert from 'node:assert/strict'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {parseComptoirCart,type CartLine} from '../lib/comptoirs-cart-rules'
import {comptoirAction,comptoirDesk} from '../lib/comptoirs'
import {foundingStock,imperialShopFor} from '../lib/comptoirs-rules'
import {one,rows,pool,transaction,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {available,personalAccount,post,checkBooks} from '../lib/economy-ledger'
import {configureIndividualModule,snapshotIndividualModules} from '../lib/individual-modules'
import {makeFixtureActor,type FixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'

test('Panier impérial : validation des quantités, tarifs, doublons et plafonds',()=>{
 const line={number:1,quantity:2,price:10,revision:1,version:1}
 const other={...line,number:2,quantity:3,price:5}
 const parse=(v:unknown)=>parseComptoirCart(JSON.stringify(v))
 assert.deepEqual(parse([other,line]),{lines:[line,other],total:35,units:5})
 for(const bad of [[],null,{},[line,line],[{...line,number:51}],[{...line,quantity:0}],[{...line,quantity:1.5}],[{...line,quantity:'2'}],[{...line,price:0}],[{...line,revision:0}],[{...line,version:0}],[{...line,price:1000000}],[{...line,quantity:1000},other]])assert.equal(parse(bad),null)
 assert.equal(parseComptoirCart('{'),null)
})

test('Panier impérial : achat multi-boutiques atomique et reprise sans double débit',async()=>{
 const instance=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:instance.url,OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0'})
 const db=pool()
 try{
  await migrate()
  const buyer=await makeFixtureActor('varkhan','Acheteur du panier'),poor=await makeFixtureActor('varkhan','Acheteur sans crédits'),staff=await makeFixtureActor('varkhan','Régie du panier')
  staff.elevated=true
  await transaction(async c=>{
   await c.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
   await c.query('UPDATE people SET published=true WHERE id=ANY($1::uuid[])',[[buyer.person,poor.person]])
   await c.query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 hour',now()+interval '14 days')")
   await configureIndividualModule(c,staff,{module:'possessions',actif:'oui'})
   await snapshotIndividualModules(c,1)
   await post(c,{id:'recette-panier/'+buyer.person,cycle:1,kind:'dotation',label:'Dotation de recette',detail:{}},[{asset:'C',units:100000,from:'source:recette',to:personalAccount(buyer.person)}])
  })
  const run=(a:FixtureActor,f:Fields)=>transaction(c=>comptoirAction(c,a,{reference:randomUUID(),confirmation:'oui',...f}))
  await run(staff,{operation:'importer'})
  await run(staff,{operation:'stock-fondateur'})
  const first=foundingStock.find(o=>!o.stackable&&o.suggestedStock>=2)!
  const second=foundingStock.find(o=>o.stackable&&o.suggestedStock>=3&&imperialShopFor(o.number)?.id!==imperialShopFor(first.number)?.id)!
  assert.ok(first&&second)
  const offer=async(number:number,quantity:number):Promise<CartLine>=>{
   const row=await one(db,'SELECT * FROM comptoir_v60_refs WHERE number=$1',[number])
   return {number,quantity,price:row!.price,version:row!.version,revision:row!.revision}
  }
  const lines=[await offer(first.number,1),await offer(second.number,2)]
  const total=lines.reduce((s,l)=>s+l.price*l.quantity,0),reference=randomUUID()
  const order=(a:FixtureActor,ls:CartLine[],ref=randomUUID(),extra:Fields={})=>run(a,{operation:'acheter-panier',personnage:a.person,reference:ref,panier:JSON.stringify(ls),...extra})
  const balance=()=>available(db,personalAccount(buyer.person),'C')
  const stock=async()=>rows(db,'SELECT number,stock,revision FROM comptoir_v60_refs WHERE number=ANY($1::int[]) ORDER BY number',[[first.number,second.number]])
  const receipts=async()=>rows(db,'SELECT * FROM comptoir_v60_receipts WHERE buyer=$1',[buyer.person])
  const before=await stock()
  const address={operation:'adresse',boutique:imperialShopFor(second.number)!.id,monde:'ronce',revision:'0'}
  await assert.rejects(run(buyer,address))
  await assert.rejects(run(staff,{...address,monde:'monde-inconnu'}))
  // Une ancienne page de Régie ne peut pas attribuer une planète isolée après fermeture de la Porte.
  await assert.rejects(transaction(async c=>{
    await c.query("INSERT INTO marches_systems(name,x,y) VALUES('Solance',0.2,0.2),('Meros',0.8,0.8)")
    await c.query("INSERT INTO marches_places(world,origin,system_name,x,y,initial) VALUES('solance','Solance','Solance',0.2,0.2,true),('ronce','Meros','Meros',0.8,0.8,true)")
    await comptoirAction(c,staff,{...address,confirmation:'oui',reference:randomUUID()})
  }),/Aucune route ouverte/)
  await run(staff,address)
  await assert.rejects(run(staff,address))
  assert.ok(!(await comptoirDesk(db,buyer)).offers.some(o=>o.item.number===second.number))
  await assert.rejects(order(buyer,lines),{code:'commerce-distance'})
  await assert.rejects(run(buyer,{operation:'acheter',numero:String(second.number),prix:String(lines[1].price),
    quantite:'1',version:String(lines[1].version),revision:String(lines[1].revision)}),{code:'commerce-distance'})
  assert.deepEqual(await stock(),before)
  assert.equal(await balance(),100000)
  for(const person of [buyer.person,poor.person])await db.query("INSERT INTO civil_locations(person,initial_world,world) VALUES($1,'ronce','ronce')",[person])
  assert.ok((await comptoirDesk(db,buyer)).offers.some(o=>o.item.number===second.number))
  await assert.rejects(order(buyer,[lines[0],{...lines[1],revision:lines[1].revision+1}]),/Offre modifiée/)
  await assert.rejects(order(poor,lines),/Crédits disponibles insuffisants/)
  await assert.rejects(order(buyer,lines,randomUUID(),{personnage:poor.person}),/personnage actif/)
  await assert.rejects(order(buyer,lines,randomUUID(),{confirmation:'non'}),/Confirmez/)
  assert.equal(await balance(),100000)
  assert.deepEqual(await stock(),before)
  assert.equal((await receipts()).length,0)
  await order(buyer,lines,reference)
  assert.equal(await balance(),100000-total)
  const after=await stock()
  for(const row of after){
   const initial=before.find(x=>x.number===row.number)!
   assert.equal(row.stock,initial.stock-lines.find(x=>x.number===row.number)!.quantity)
   assert.equal(row.revision,initial.revision+1)
  }
  const bought=await receipts()
  assert.equal(bought.length,2)
  assert.equal(bought.reduce((s,r)=>s+r.quantity,0),3)
  const moves=await rows(db,'SELECT quantity FROM eco_moves WHERE operation=$1',['comptoir-v60/panier/'+reference])
  assert.equal(moves.length,1);assert.equal(Number(moves[0].quantity),total)
  const owned=await one(db,'SELECT coalesce(sum(quantity),0)::int AS count FROM possessions WHERE owner=$1',[buyer.person])
  assert.equal(owned?.count,3)
  await order(buyer,[...lines].reverse(),reference)
  await assert.rejects(order(buyer,[{...lines[0],quantity:2},lines[1]],reference),/autre achat/)
  assert.equal(await balance(),100000-total)
  assert.equal((await receipts()).length,2)
  assert.deepEqual(await stock(),after)
  await checkBooks(db,1)
 }finally{await closeTestPool(db);await instance.stop()}
})
