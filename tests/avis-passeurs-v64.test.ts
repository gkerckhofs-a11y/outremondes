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

