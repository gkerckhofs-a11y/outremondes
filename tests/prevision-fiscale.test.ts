import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { nextFiscalForecast } from '../lib/fiscal-forecast'
import { fiscalAction } from '../lib/feudal-tax'
import { one,pool,transaction } from '../lib/db'
import { configureIndividualModule } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { amber,opal,b0,b1,landFixture,publishStep,makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate();f=await landFixture()
  const clause='Une contribution plafonnée à un crédit par fief.'
  await pool().query('UPDATE houses SET overlord=$2 WHERE id=$1',[opal,amber])
  await pool().query("INSERT INTO homages(house,version,overlord,clauses,decision,signer) VALUES($1,1,$2,$3,'accepté',$4)",[opal,amber,clause,f.other.id])
  await transaction(db=>fiscalAction(db,f.staff,{operation:'reconnaître',vassal:opal,hommage:'1',plafond:'1',motif:clause}))
  await transaction(db=>fiscalAction(db,f.lord,{operation:'politique',vassal:opal,hommage:'1',taux:'1',debut:'1',version:'0',motif:'Acte du Conseil'}))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('La prévision lit le réglage futur, les droits et la seule relation directe de la Maison',async()=>{
  const disabled=await nextFiscalForecast(pool(),f.lord)
  assert.ok(disabled && !disabled.enabled)
  assert.equal(disabled.receivable,0)
  assert.equal(disabled.pacts[0].atCeiling,2)
  assert.equal(await nextFiscalForecast(pool(),f.member),null)
  await transaction(db=>configureIndividualModule(db,f.staff,{module:'fiscalité',actif:'oui'}))
  const observer=await makeFixtureActor('sereim','Intendante indépendante')
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance','sereim')",[observer.id])
  const outside=await nextFiscalForecast(pool(),observer)
  assert.ok(outside && outside.pacts.length===0)
  const before=await nextFiscalForecast(pool(),f.lord), vassal=await nextFiscalForecast(pool(),f.other)
  assert.equal(before?.receivable,2);assert.equal(vassal?.payable,2);assert.equal(before?.payable,0)
  assert.deepEqual(vassal?.pacts[0].fiefs,before?.pacts[0].fiefs)
  assert.deepEqual(before?.pacts[0].fiefs.map(r=>r.net).sort(),[3,4])
  assert.equal((await one(pool(),'SELECT count(*)::int n FROM fiscal_assessments'))?.n,0)
})

test('Le fief d’accueil investi est imposable, les fiefs réservés ou occupés sont exclus et le prélèvement concorde avec la prévision.',async()=>{
  await pool().query('UPDATE fiefs SET reserved_for=$2 WHERE id=$1',[b1,opal])
  assert.equal((await nextFiscalForecast(pool(),f.lord))?.receivable,1)
  await pool().query('UPDATE fiefs SET reserved_for=NULL,controller=$2 WHERE id=$1',[b1,amber])
  assert.equal((await nextFiscalForecast(pool(),f.lord))?.receivable,1)
  await pool().query("UPDATE fiefs SET controller=holder,kind='accueil' WHERE id=$1",[b0])
  const prediction=await nextFiscalForecast(pool(),f.other)
  assert.equal(prediction?.pacts[0].fiefs.length,1)
  assert.equal(prediction?.pacts[0].fiefs[0].id,b0)
  await publishStep(f.staff,1,'ouvrir')
  const receipts=await one(pool(),'SELECT sum(levy)::int levy,sum(net)::int net,count(*)::int n FROM fiscal_assessments WHERE vassal=$1',[opal])
  assert.deepEqual(receipts,{levy:prediction!.payable,net:prediction!.pacts[0].fiefs[0].net,n:1})
  await transaction(db=>fiscalAction(db,f.lord,{operation:'politique',vassal:opal,hommage:'1',taux:'1',debut:'2',exemption:'2',version:'1',motif:'Remise signée'}))
  const next=await nextFiscalForecast(pool(),f.other)
  assert.equal(next?.cycle,2);assert.equal(next?.payable,0);assert.equal(next?.pacts[0].exempt,true)
})
