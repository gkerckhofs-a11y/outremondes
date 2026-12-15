import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { approvedHouseBudgets, houseActAction, houseActDesk } from '../lib/house-acts'
import { budgetSummary, canPrepareHouseAct, houseActGroup, type BudgetDraft } from '../lib/house-act-rules'
import { available, houseAccount, post } from '../lib/economy-ledger'
import { publicDepots, localOffers } from '../lib/economy-orders'
import { visibleText } from '../lib/politics'
import { snapshot } from '../lib/backup'
import { migrate } from '../lib/setup'
import { amber, opal, landFixture, makeFixtureActor, publishStep, freeze } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

const plan:BudgetDraft={titre:'Prévoir les récoltes',periode:'2',fiefs:'12',commerce:'4',autres_recettes:'0',administration:'3',entretien:'2',investissements:'6',autres_charges:'1'}
test('V6.4 : distinguer la compétence de préparation et les estimations de budget',()=>{
 assert.deepEqual(budgetSummary(plan),{recettes:16,charges:12,solde:4})
 assert.ok(canPrepareHouseAct(['COMPTES'],'budget'))
 assert.ok(!canPrepareHouseAct(['COMPTES'],'vente'))
 assert.ok(canPrepareHouseAct(['NEGOCE'],'vente'))
 assert.ok(canPrepareHouseAct(['PROTOCOLE'],'alliance'))
 assert.ok(!canPrepareHouseAct(['NEGOCE'],'alliance'))
 assert.equal(houseActGroup('budget'),'intendance')
 assert.equal(houseActGroup('alliance'),'diplomatie')
})
test('Budget documentaire, vente collective au moteur existant et traité privé jusqu’à transmission',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 try{
  await migrate()
  const f=await landFixture()
  await pool().query('UPDATE houses SET listed=true WHERE id=ANY($1::text[])',[[amber,opal]])
  const accountant=await makeFixtureActor(amber,'Comptable des Verrières',['COMPTES'])
  const trader=await makeFixtureActor(amber,'Négociant sans mandat',['NEGOCE'])
  const diplomat=await makeFixtureActor(amber,'Diplomate sans mandat',['CONTRATS'])
  const steward=await makeFixtureActor(amber,'Intendante')
  const merchantSteward=await makeFixtureActor(amber,'Intendant négociant',['NEGOCE'])
  const councillor=await makeFixtureActor(amber,'Conseillère')
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$4),($2,'intendance',$4),($3,'conseiller',$4)",[steward.id,merchantSteward.id,councillor.id,amber])
  await publishStep(f.staff,1,'ouvrir')
  const act=(actor:Actor,fields:Fields)=>transaction(db=>houseActAction(db,actor,fields))
  const byId=(id:string)=>one(pool(),'SELECT * FROM house_act_drafts_v64 WHERE id=$1',[id])
  const sees=async(actor:Actor,id:string,group:'intendance'|'diplomatie'='intendance')=>(await houseActDesk(pool(),actor,group))?.records.some(x=>x.id===id)??false
  const sign=(actor:Actor,id:string,extra:Fields={})=>act(actor,{id,operation:'signer',version:'2',confirmer:'oui',...extra})
  const transmit=(actor:Actor,id:string)=>act(actor,{id,operation:'transmettre',version:'1'})
  const movements=async()=>Number((await one(pool(),'SELECT count(*)::int n FROM eco_moves'))?.n)
  const credit=()=>available(pool(),houseAccount(amber),'C')
  const before=await credit(),initialMoves=await movements()
  const budget=randomUUID(),proposal={id:budget,operation:'créer',type:'budget',cycle:'1',...plan,motif:'Hypothèses de récoltes et de commerce.'}
  await assert.rejects(act(trader,proposal),{code:'acte-compétence'})
  await assert.rejects(act(accountant,{...proposal,periode:'4'}),{code:'acte-montant'})
  await assert.rejects(act(accountant,{...proposal,entretien:'-1'}),{code:'acte-montant'})
  await act(accountant,proposal)
  assert.equal(await sees(steward,budget),false)
  assert.deepEqual(await approvedHouseBudgets(pool(),councillor,amber),[])
  await transmit(accountant,budget)
  assert.equal(await sees(steward,budget),true)
  assert.equal(await sees(councillor,budget),false)
  await assert.rejects(sign(accountant,budget),{code:'acte-signature'})
  await assert.rejects(sign(councillor,budget),{code:'acte-acces'})
  await sign(steward,budget,{fiefs:'99999'})
  await sign(steward,budget)
  assert.equal(await movements(),initialMoves)
  assert.equal(await credit(),before)
  assert.equal((await byId(budget))?.execution_id,budget)
  assert.deepEqual((await approvedHouseBudgets(pool(),councillor,amber))[0].payload,plan)
  assert.deepEqual(await approvedHouseBudgets(pool(),accountant,amber),[])
  assert.deepEqual(await approvedHouseBudgets(pool(),f.other,amber),[])
  // A collective offer uses a genuinely published depot and a controlled fixture stock.
  const depot=(await publicDepots(pool()))[0]
  assert.ok(depot)
  await transaction(db=>post(db,{id:'recette-acte/'+randomUUID(),cycle:1,kind:'dotation',label:'Stock de recette',detail:{}},[{asset:'A',units:3,from:'source:recette',to:houseAccount(amber),fief:depot}]))
  const stock=()=>available(pool(),houseAccount(amber),'A',depot)
  const sale=randomUUID(),saleFields={id:sale,operation:'créer',type:'vente',cycle:'1',fief:depot,matière:'A',quantité:'2',prix:'5',motif:'Proposer un lot au marché.'}
  const quantity=await stock(),offers=(await localOffers(pool(),1)).length
  await assert.rejects(act(accountant,saleFields),{code:'acte-compétence'})
  await act(trader,saleFields)
  await transmit(trader,sale)
  assert.equal(await stock(),quantity)
  assert.equal((await localOffers(pool(),1)).length,offers)
  await assert.rejects(sign(steward,sale),{code:'acte-signature'})
  assert.equal((await houseActDesk(pool(),steward))?.records.find(x=>x.id===sale)?.maySign,false)
  await assert.rejects(sign(trader,sale),{code:'acte-signature'})
  await Promise.all([sign(merchantSteward,sale,{prix:'9999',compte:'personnage'}),sign(merchantSteward,sale)])
  assert.equal(await stock(),quantity-2)
  const offer=await one(pool(),'SELECT actor,seller,fief,quantity,price,state FROM eco_offers WHERE id=$1',[(await byId(sale))!.execution_id])
  assert.deepEqual(offer,{actor:merchantSteward.id,seller:houseAccount(amber),fief:depot,quantity:2,price:5,state:'ouverte'})
  assert.equal((await localOffers(pool(),1)).length,offers+1)
  assert.equal(await credit(),before)
  // Diplomatic documents never enter the other House's political register
  // until the Council authority approves. This works even with a closed cycle.
  await freeze(f.staff,1)
  const treaty=randomUUID(),body='Les parties envisagent un accord de coopération.',secret='Motif confidentiel de négociation.'
  const treatyFields={id:treaty,operation:'créer',type:'alliance',maison:opal,titre:'Projet des Verrières',texte:body,motif:secret}
  await assert.rejects(act(trader,treatyFields),{code:'acte-compétence'})
  await assert.rejects(act(diplomat,{...treatyFields,maison:amber}),{code:'acte-cible'})
  assert.equal(await act(diplomat,treatyFields),'diplomatie')
  assert.equal((await byId(treaty))?.cycle,null)
  assert.equal(await sees(councillor,treaty,'diplomatie'),false)
  await transmit(diplomat,treaty)
  assert.equal(await sees(councillor,treaty,'diplomatie'),true)
  assert.equal(await sees(steward,treaty,'diplomatie'),false)
  assert.equal(await sees(f.other,treaty,'diplomatie'),false)
  assert.equal(await sees(councillor,treaty),false)
  assert.equal(await one(pool(),'SELECT 1 FROM political_texts WHERE title=$1',[treatyFields.titre]),undefined)
  await assert.rejects(sign(steward,treaty),{code:'acte-acces'})
  await assert.rejects(sign(diplomat,treaty),{code:'acte-signature'})
  await pool().query("DELETE FROM mandates WHERE account=$1 AND role='conseiller' AND scope=$2",[councillor.id,amber])
  await assert.rejects(sign(councillor,treaty),{code:'acte-acces'})
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller',$2)",[councillor.id,amber])
  assert.equal(await sign(councillor,treaty,{texte:'Texte substitué'}),'diplomatie')
  const id=(await byId(treaty))!.execution_id
  const political=await one(pool(),'SELECT * FROM political_texts WHERE id=$1',[id])
  assert.ok(political)
  assert.equal(political.state,'débat')
  assert.equal(political.author,councillor.id)
  assert.equal(political.first_house,amber)
  assert.equal(political.second_house,opal)
  assert.equal(political.body,body)
  assert.doesNotMatch(JSON.stringify(political),/Motif confidentiel/)
  assert.equal(await one(pool(),'SELECT 1 FROM political_polls WHERE document=$1',[id]),undefined)
  assert.equal(visibleText(political as Parameters<typeof visibleText>[0],f.other.id,opal),true)
  assert.equal(await sees(f.other,treaty,'diplomatie'),false)
  const copy=await snapshot(pool())
  assert.equal(copy.data.house_act_drafts_v64.length,3)
  assert.ok(copy.migrations.includes('164-actes-budget-commerce-diplomatie-v64.sql'))
 }finally{await closeTestPool(pool());await cluster.stop()}
})
