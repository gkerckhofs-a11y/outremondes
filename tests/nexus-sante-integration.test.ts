import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { nexusAction, nexusDesk, nexusOverview } from '../lib/nexus'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('La fiche et les blessures ordinaires restent disponibles sans ouvrir les mécaniques avancées',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_QR:'1'})
 delete process.env.OUTRECIEL_NEXUS_V1
 delete process.env.OUTRECIEL_NEXUS_HEALTH
 const db=pool()
 const run=(a:Actor,f:Fields)=>transaction(c=>nexusAction(c,a,{reference:randomUUID(),...f}))
 try{
  await migrate()
  const {lord:doctor,other:patient,staff}=await landFixture()
  await db.query("UPDATE people SET skills=ARRAY['PREMIERS_SOINS','MEDECINE']::text[] WHERE id=$1",[doctor.person])
  const read=()=>transaction(c=>nexusOverview(c,patient,patient.person))
  const initial=await read()
  assert.equal(initial.v.hp,3)
  await assert.rejects(transaction(c=>nexusDesk(c,patient,patient.person)),{code:'nexus-ferme'})
  const injury={operation:'declarer-blessure',reference:randomUUID(),pv:'1',revision:String(initial.v.revision),confirmation:'oui'}
  await assert.rejects(run(patient,injury),{code:'nexus-ferme'})
  process.env.OUTRECIEL_NEXUS_HEALTH='1'
  await assert.rejects(run(patient,injury),{code:'nexus-ferme'})
  await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(c=>awardAura(c,doctor.person,5,'nexus/blessure/medecin','Dotation de recette'))
  await assert.rejects(run(patient,{...injury,confirmation:'non'}),{code:'nexus-consentement'})
  await run(patient,injury);await run(patient,injury)
  let current=await read()
  assert.equal(current.v.hp,1)
  await assert.rejects(run(patient,{...injury,reference:randomUUID(),pv:'0'}),{code:'nexus-revision'})
  await assert.rejects(run(patient,{...injury,reference:randomUUID(),pv:'3',revision:String(current.v.revision)}),{code:'nexus-pv'})
  await run(patient,{...injury,reference:randomUUID(),pv:'0',revision:String(current.v.revision),personne:doctor.person})
  current=await read()
  assert.equal(current.v.hp,0);assert.equal(current.incident,undefined)
  assert.equal((await one(db,'SELECT hp FROM nexus_vitals WHERE person=$1',[doctor.person]))?.hp??3,3)
  await assert.rejects(run(patient,{...injury,reference:randomUUID(),pv:'1',revision:String(current.v.revision)}),{code:'nexus-hors-combat'})
  await assert.rejects(run(patient,{operation:'corriger',personne:patient.person,pv:'3',motif:'Tentative de soin direct'}),{code:'mandat_absent'})
  await assert.rejects(run(doctor,{operation:'proposer-service',cible:current.v.qr_token,type:'reparer'}),{code:'nexus-ferme'})
  const firstAid=randomUUID()
  await run(doctor,{operation:'proposer-service',reference:firstAid,cible:current.v.qr_token,type:'stabiliser'})
  await run(patient,{operation:'accepter-service',demande:firstAid,confirmation:'oui'})
  await db.query("UPDATE nexus_services SET ready_at=now()-interval '1 second' WHERE id=$1",[firstAid])
  await run(patient,{operation:'achever-service',demande:firstAid,confirmation:'oui'})
  assert.equal((await read()).v.stabilized,true)
  const care=randomUUID()
  await run(doctor,{operation:'proposer-service',reference:care,cible:current.v.qr_token,type:'soigner',quantite:'1'})
  await run(patient,{operation:'accepter-service',demande:care,confirmation:'oui'})
  await db.query("UPDATE nexus_services SET ready_at=now()-interval '1 second' WHERE id=$1",[care])
  const completion={operation:'achever-service',reference:randomUUID(),demande:care,confirmation:'oui'}
  await run(patient,completion);await run(patient,completion)
  assert.equal((await read()).v.hp,1)
  assert.equal((await auraBalance(db,doctor,doctor.person))?.available,4)
  // A staff correction is still available for an actual error; no player self-heal.
  await run(staff,{operation:'corriger',personne:patient.person,pv:'2',motif:'Correction technique de recette'})
  assert.equal((await read()).v.hp,2)
 }finally{
  delete process.env.OUTRECIEL_NEXUS_QR;delete process.env.OUTRECIEL_NEXUS_HEALTH;delete process.env.OUTRECIEL_NEXUS_V1
  await closeTestPool(db);await cluster.stop()
 }
})
