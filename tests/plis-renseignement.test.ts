import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pool,one,transaction,type Fields } from '../lib/db'
import { defaultActivityCosts,configureIndividualModule } from '../lib/individual-modules'
import { letterMessages,intelligenceAction } from '../lib/war-intelligence'
import { socialAction } from '../lib/social'
import { registerLegion } from '../lib/war-cycle'
import { post,personalAccount } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { closeTestPool,startCluster } from './cluster'
import { landFixture,opal,publishStep } from './campagne-terrestre'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()
  await transaction(async db=>{
    for(const module of ['pa','renseignement'])await configureIndividualModule(db,f.staff,{module,actif:'oui',dotation:'14',...Object.fromEntries(Object.entries(defaultActivityCosts).map(([k,v])=>['cout_'+k,String(v)]))})
    await db.query("UPDATE houses SET listed=true WHERE id=$1",[opal])
    await db.query("UPDATE fiefs SET holder=$1,controller=$1 WHERE id='ilyne'",[opal])
    await db.query("INSERT INTO war_sites VALUES('ilyne','Mission de recette')")
    await db.query("UPDATE people SET profession='ECLAIREUR_COURTIER',skills=ARRAY['RENSEIGNEMENTS'] WHERE id=$1",[f.member.person])
  })
  await publishStep(f.staff,1,'ouvrir')
  await transaction(async db=>{
    await registerLegion(db,1,opal,'ilyne','vigie-ilyne')
    await post(db,{id:'bourse-vigie',cycle:1,kind:'dotation',label:'Recette',detail:{}},[{asset:'C',units:3,from:'source:essai',to:personalAccount(f.member.person)}])
  })
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Le rapport daté sous couverture demeure privé, réessayable et blocable sans révéler le titulaire',async()=>{
  const mission=randomUUID(),act=(operation:string,more:Fields)=>transaction(db=>intelligenceAction(db,f.member,{operation,cycle:'1',...more}))
  await act('couverture',{signature:'La Plume d’Argent'})
  await act('observer',{id:mission,groupe:'garde-vigie-ilyne'})
  const values={id:mission,destinataire:f.lord.person,signature:'couverture'}
  await act('transmettre',values);await act('transmettre',values)
  const sent=await one(pool(),'SELECT message,signature FROM war_dispatches WHERE mission=$1',[mission])
  assert.equal(sent?.signature,'La Plume d’Argent')
  const mail=await one(pool(),letterMessages,[f.lord.id])
  assert.equal(mail?.sender,'La Plume d’Argent');assert.equal(mail?.author,null)
  assert.equal(await one(pool(),letterMessages,[f.other.id]),undefined)
  await transaction(db=>socialAction(db,f.lord,{operation:'bloquer-correspondant',id:sent!.message}))
  await assert.rejects(act('transmettre',values),{code:'destinataire'})
  await transaction(db=>socialAction(db,f.lord,{operation:'réadmettre-correspondant',id:sent!.message}))
  await act('transmettre',values)
  assert.equal((await one(pool(),'SELECT count(*)::int n FROM war_dispatches WHERE mission=$1',[mission]))?.n,1)
  await assert.rejects(act('transmettre',{...values,signature:'nom'}),{code:'signature'})
})
