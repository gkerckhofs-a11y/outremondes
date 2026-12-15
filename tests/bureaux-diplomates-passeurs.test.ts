import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { credentialAction, credentialsDesk } from '../lib/diplomatic-credentials'
import { passageNoticeAction, passageNoticeDesk } from '../lib/passage-notices'
import { civilTravelAction, passagePlanning, civilPresence } from '../lib/civil-travel'
import { canAttest } from '../lib/marches'
import { politicalAction } from '../lib/politics'
import { snapshot } from '../lib/backup'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

test('Lettres de créance : publicité RP, instructions privées et aucun droit de signature',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 const db=pool()
 try{
  await migrate()
  await db.query("UPDATE houses SET listed=true WHERE id IN ('valdrenn','varkhan','ordan')")
  const council=await makeFixtureActor('valdrenn','Conseillère')
  const diplomat=await makeFixtureActor('valdrenn','Diplomate',['CONTRATS','PROTOCOLE'])
  const neighbour=await makeFixtureActor('valdrenn','Membre ordinaire')
  const partner=await makeFixtureActor('varkhan','Représentant adverse',['PROTOCOLE'])
  const stranger=await makeFixtureActor('ordan','Témoin')
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller','valdrenn'),($2,'conseiller','varkhan')",[council.id,partner.id])
  const action=(a:Actor,f:Fields)=>transaction(c=>credentialAction(c,a,f))
  const id=randomUUID(),fields={id,operation:'délivrer',destinataire:diplomat.person,maison:'varkhan',objet:'Coopération commerciale',instructions:'Objectif privé de recette',jours:'30',confirmer:'oui'}
  await assert.rejects(action(diplomat,fields),{code:'créance-autorité'})
  await assert.rejects(action(council,{...fields,destinataire:neighbour.person}),{code:'créance-destinataire'})
  await assert.rejects(action(council,{...fields,destinataire:partner.person}),{code:'créance-destinataire'})
  await assert.rejects(action(council,{...fields,jours:'366'}),{code:'créance-durée'})
  await assert.rejects(action(council,{...fields,confirmer:'non'}),{code:'créance-confirmation'})
  await action(council,fields)
  await assert.rejects(action(council,fields),{code:'créance-référence'})
  const read=async(a:Actor)=>(await credentialsDesk(db,a))?.letters.find(x=>x.id===id)
  assert.equal((await read(diplomat))?.instructions,fields.instructions)
  assert.equal((await read(council))?.instructions,fields.instructions)
  for(const a of [partner,neighbour,stranger]){
   const letter=await read(a)
   assert.equal(letter?.subject,fields.objet)
   assert.equal(letter?.status,'en vigueur')
   assert.equal(letter?.instructions,null)
   assert.doesNotMatch(JSON.stringify(letter),/Objectif privé/)
   assert.equal(letter?.mayRevoke,false)
  }
  assert.equal(await one(db,'SELECT 1 FROM mandates WHERE account=$1',[diplomat.id]),undefined)
  const document=randomUUID()
  await transaction(c=>politicalAction(c,diplomat,{operation:'proposer',type:'alliance',document,maison:'varkhan',titre:'Accord',texte:'Proposition à ratifier'}))
  await assert.rejects(transaction(c=>politicalAction(c,diplomat,{operation:'signer',document})))
  assert.equal((await one(db,'SELECT state FROM political_texts WHERE id=$1',[document]))?.state,'débat')
  assert.equal(await one(db,'SELECT 1 FROM political_polls WHERE document=$1',[document]),undefined)
  await assert.rejects(action(partner,{id,operation:'révoquer',confirmer:'oui'}),{code:'créance-indisponible'})
  await db.query("UPDATE people SET skills=ARRAY[]::text[] WHERE id=$1",[diplomat.person])
  assert.equal((await read(stranger))?.status,'suspendue')
  await db.query("UPDATE people SET skills=ARRAY['CONTRATS']::text[] WHERE id=$1",[diplomat.person])
  await db.query("UPDATE diplomatic_credentials_v64 SET issued_at=now()-interval '2 days',until_at=now()-interval '1 day' WHERE id=$1",[id])
  assert.equal((await read(stranger))?.status,'expirée')
  await db.query("UPDATE diplomatic_credentials_v64 SET until_at=now()+interval '1 day' WHERE id=$1",[id])
  await action(council,{id,operation:'révoquer',confirmer:'oui'})
  await action(council,{id,operation:'révoquer',confirmer:'oui'})
  assert.equal((await read(diplomat))?.status,'révoquée')
  assert.equal((await snapshot(db)).data.diplomatic_credentials_v64.length,1)
 }finally{await closeTestPool(db);await cluster.stop()}
})

