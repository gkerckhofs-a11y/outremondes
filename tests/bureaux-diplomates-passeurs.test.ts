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

test('Avis des Passeurs : itinéraire réel, invitation privée, droits de passage distincts et aucune réservation',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 const db=pool()
 try{
  await migrate()
  const navigator=await makeFixtureActor('valdrenn','Navigatrice',['NAVIGATION','CARTOGRAPHIE','LOGISTIQUE'])
  const guest=await makeFixtureActor('varkhan','Voyageuse')
  const other=await makeFixtureActor('ordan','Autre voyageur',['NAVIGATION'])
  const staff={...await makeFixtureActor('valdrenn','Régie'),elevated:true}
  await db.query("UPDATE people SET profession='NAVIGATEUR_PASSEUR' WHERE id=$1",[navigator.person])
  await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
  await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
  await transaction(async c=>{
   await configureIndividualModule(c,staff,{module:'voyages',actif:'oui'})
   await snapshotIndividualModules(c,1)
  })
  const plan=await passagePlanning(db)
  const route=plan?.routes('ilyne','ronce')[0]
  assert.ok(route)
  const publish=(a:Actor,f:Fields)=>transaction(c=>passageNoticeAction(c,a,f))
  const publicId=randomUUID(),privateId=randomUUID(),fields={id:publicId,operation:'publier',cycle:'1',origine:'ilyne',destination:'ronce',itineraire:route.key,diffusion:'public',note:'Rendez-vous au comptoir.',confirmer:'oui'}
  await assert.rejects(publish(other,fields),{code:'passeurs-compétence'})
  await assert.rejects(publish(navigator,{...fields,itineraire:'inventé'}),{code:'passeurs-itinéraire'})
  await assert.rejects(publish(navigator,{...fields,cycle:'2'}),{code:'passeurs-cycle'})
  await assert.rejects(publish(navigator,{...fields,destinataire:guest.person}),{code:'passeurs-diffusion'})
  const before=await one(db,'SELECT count(*)::int n FROM eco_moves')
  await publish(navigator,fields)
  await publish(navigator,{...fields,id:privateId,diffusion:'invitation',destinataire:guest.person,note:'Invitation secrète'})
  const desk=(a:Actor)=>passageNoticeDesk(db,a)
  const find=async(a:Actor,id:string)=>(await desk(a))?.notices.find(n=>n.id===id)
  assert.equal((await find(guest,publicId))?.route?.fare,route.fare)
  assert.equal((await find(guest,privateId))?.note,'Invitation secrète')
  assert.equal(await find(other,privateId),undefined)
  assert.doesNotMatch(JSON.stringify(await desk(other)),/Invitation secrète/)
  assert.equal((await find(guest,privateId))?.travelHref,null)
  await transaction(c=>civilTravelAction(c,guest,{operation:'se-localiser',cycle:'1',monde:'ilyne'}))
  assert.equal((await find(guest,privateId))?.travelHref,'/jeu/voyages?destination=ronce')
  assert.equal((await civilPresence(db,guest.person)).world,'ilyne')
  assert.equal(await one(db,'SELECT 1 FROM civil_journeys LIMIT 1'),undefined)
  assert.deepEqual(await one(db,'SELECT count(*)::int n FROM eco_moves'),before)
  assert.equal(await canAttest(db,navigator),false)
  assert.equal((await desk(navigator))?.attest,false)
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'réserver-passage','passeurs')",[navigator.id])
  assert.equal((await desk(navigator))?.attest,true)
  await db.query("DELETE FROM mandates WHERE account=$1 AND role='réserver-passage'",[navigator.id])
  assert.equal((await desk(navigator))?.attest,false)
  await assert.rejects(publish(other,{operation:'retirer',id:publicId}),{code:'passeurs-avis'})
  await db.query("UPDATE people SET skills=ARRAY[]::text[] WHERE id=$1",[navigator.person])
  assert.equal(await find(other,publicId),undefined)
  assert.equal((await find(navigator,publicId))?.live,false)
  await publish(navigator,{operation:'retirer',id:publicId})
  assert.equal((await find(navigator,publicId))?.withdrawn,true)
  await db.query("UPDATE people SET skills=ARRAY['NAVIGATION']::text[] WHERE id=$1",[navigator.person])
  await db.query("INSERT INTO social_blocks(owner,contact) VALUES($1,$2)",[guest.id,navigator.id])
  assert.equal(await find(guest,privateId),undefined)
  assert.equal((await snapshot(db)).data.passage_notices_v64.length,2)
 }finally{await closeTestPool(db);await cluster.stop()}
})
