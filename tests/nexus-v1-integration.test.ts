import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { available, personalAccount, post } from '../lib/economy-ledger'
import { nexusAction, nexusDesk, nexusQrDesk, nexusOverview, settleNexus } from '../lib/nexus'
import { NEXUS } from '../lib/nexus-rules'
import { migrate } from '../lib/setup'
import { landFixture, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Le Nexus protège les virements rejoués et règle les minutes de stase sur PostgreSQL', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test', OUTRECIEL_V51_LEGAL: '0' })
  const db = pool()
  const run = (actor: Actor, form: Fields) => transaction(client => nexusAction(client, actor, { reference: randomUUID(), ...form }))
  try {
    await migrate()
    const { lord: sender, other: recipient, staff } = await landFixture()
    const renew = { operation: 'renouveler-qr' }
    await assert.rejects(run(recipient, renew), { code: 'nexus-ferme' })
    process.env.OUTRECIEL_NEXUS_QR = '1'
    await assert.rejects(transaction(client => nexusDesk(client, recipient, recipient.person)), { code: 'nexus-ferme' })
    await assert.rejects(run(sender, { operation: 'demande-paiement' }), { code: 'nexus-ferme' })
    const qr = await transaction(client => nexusQrDesk(client, recipient, recipient.person))
    const senderWallet = personalAccount(sender.person), recipientWallet = personalAccount(recipient.person)
    await transaction(client => post(client, {
      id: 'nexus/test/credits', cycle: null, kind: 'essai', label: 'Dotation de recette', detail: {},
    }, [{ asset: 'C', units: 10, from: 'source:essai', to: senderWallet }]))
    const credits = { operation: 'virement', cible: qr.qr_token, devise: 'C', quantite: '4', confirmation: 'oui' }
    await assert.rejects(run(sender, { ...credits, confirmation: 'non' }), { code: 'nexus-paiement' })
    await assert.rejects(run(sender, { ...credits, devise: 'I' }), { code: 'aura_inactive' })
    await run(sender, credits)
    assert.equal(await available(db, senderWallet, 'C'), 6)
    assert.equal(await available(db, recipientWallet, 'C'), 4)

    await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    await transaction(client => awardAura(client, sender.person, 3, 'nexus/test/dotation', 'Dotation de recette'))
    const payment = { operation: 'virement', reference: randomUUID(), cible: qr.qr_token, devise: 'I', quantite: '2', confirmation: 'oui' }
    await Promise.all([run(sender, payment), run(sender, payment)])
    assert.equal((await auraBalance(db, sender, sender.person))?.available, 1)
    assert.equal((await auraBalance(db, recipient, recipient.person))?.available, 2)
    await assert.rejects(run(sender, { ...payment, quantite: '1' }), { code: 'nexus-reference' })
    await run(recipient, renew)
    await assert.rejects(run(sender, { ...payment, reference: randomUUID(), quantite: '1' }), { code: 'nexus-qr' })

    process.env.OUTRECIEL_NEXUS_V1 = '1'
    const event = randomUUID(), model = randomUUID(), mission = randomUUID()
    await db.query("INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at) VALUES($1,$2,'aventure','Aventure de recette','',now())", [event, staff.id])
    await db.query("INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope) VALUES($1,'publié','cartons','directe',now()+interval '1 hour',$2)", [event, opal])
    await db.query("INSERT INTO gn_templates(id,title,brief,proof,source,kind,registrar) VALUES($1,'Mission de recette','','','','constat',$2)", [model, staff.id])
    await db.query("INSERT INTO gn_missions(id,event,model,applicant,proposal,guest,referee,consent,state,official) VALUES($1,$2,$3,$4,'',$4,$5,true,'ouverte',$5)", [mission, event, model, recipient.id, staff.id])
    await run(staff, { operation: 'autoriser-mission', mission, mortelle: 'oui', motif: 'Autorisation de recette' })
    await run(recipient, { operation: 'consentir-mission', mission, confirmation: 'oui' })
    await run(recipient, { operation: 'degats', mission, quantite: '3', confirmation: 'oui' })
    const start = (await one(db, 'SELECT began_at FROM nexus_stases WHERE person=$1', [recipient.person]))?.began_at as Date
    assert.ok(start)
    const deadline = start.getTime() + NEXUS.freeMinutes * NEXUS.minute
    await Promise.all([transaction(client => settleNexus(client, deadline)), transaction(client => settleNexus(client, deadline))])
    const stasis = await one(db, 'SELECT state,minutes,burned FROM nexus_stases WHERE person=$1', [recipient.person])
    assert.deepEqual(stasis, { state: 'expired', minutes: 5, burned: 2 })
    assert.equal((await auraBalance(db, recipient, recipient.person))?.available, 0)
  } finally {
    delete process.env.OUTRECIEL_NEXUS_QR
    delete process.env.OUTRECIEL_NEXUS_V1
    await closeTestPool(db)
    await cluster.stop()
  }
})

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
