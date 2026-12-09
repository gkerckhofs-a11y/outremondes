import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { snapshot } from '../lib/backup'
import { one, pool, rows, transaction, type Fields } from '../lib/db'
import { commissionSql, imperialCommissionAction } from '../lib/imperial-commissions'
import { migrate } from '../lib/setup'
import { amber, landFixture, makeFixtureActor, opal, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Commissariat : consentement, décision collégiale, publication, réexamen et vacance sans prise de pouvoir sur la Maison', async () => {
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  delete process.env.OUTRECIEL_GOUVERNEMENT_RECETTE
  const db=pool()
  const act=(actor:FixtureActor,id:string,operation:string,extra:Fields={}) =>
    transaction(tx=>imperialCommissionAction(tx,actor,{operation,dossier:id,...extra}))
  const dossier=(id:string)=>one(db,commissionSql+' WHERE c.id=$1',[id])
  async function appoint(person:FixtureActor, office:string) {
    const id=randomUUID()
    await db.query(`INSERT INTO political_texts(id,kind,author,title,body,fingerprint,state)
      VALUES($1,'nomination',$2,$3,'Acte de recette',$4,'publié')`,[id,person.id,office,'a'.repeat(64)])
    await db.query(`INSERT INTO imperial_appointments(document,office,nominee,nominee_account,sovereign,state,accepted_at,started_at)
      VALUES($1,$2,$3,$4,$3,'en fonction',now(),now())`,[id,office,person.person,person.id])
    return id
  }
  try {
    await migrate()
    const f=await landFixture()
    const minister=f.officer, chancellor=f.deputy
    await appoint(chancellor,'chancelier')
    const appointed=await appoint(minister,'argentier')
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'souverain'),($2,'conseiller')",[f.member.id,f.officer.id])
    await db.query("UPDATE mandates SET scope=$2 WHERE account=$1 AND role='conseiller'",[f.officer.id,amber])
    const seatsBefore=await rows(db,'SELECT * FROM seats ORDER BY account')
    const titlesBefore=await rows(db,'SELECT * FROM titles ORDER BY house')
    const mandatesBefore=await rows(db,'SELECT * FROM mandates ORDER BY account,role')
    const id=randomUUID()
    const proposal={maison:amber,titulaire:f.other.id,reference:'argentier',mission:'Présenter les décisions impériales au Conseil.'}
    await assert.rejects(act(minister,id,'proposer',proposal),{code:'commissariat'})
    process.env.OUTRECIEL_GOUVERNEMENT_RECETTE='1'
    await assert.rejects(act(f.member,id,'proposer',proposal),{code:'commissariat'})
    await assert.rejects(act(f.staff,id,'proposer',proposal),{code:'commissariat'})
    await assert.rejects(act(minister,id,'proposer',{...proposal,titulaire:f.lord.id}),{code:'commissariat'})
    await assert.rejects(act(minister,id,'proposer',{...proposal,fin:'2030-02-31'}),{code:'commissariat'})
    await act(minister,id,'proposer',proposal)
    await act(minister,id,'proposer',proposal)
    assert.equal((await dossier(id))?.active,false)
    await assert.rejects(act(minister,id,'signer'),{code:'commissariat'})
    await assert.rejects(act(f.lord,id,'accepter'),{code:'commissariat'})
    await act(f.other,id,'accepter')
    await act(minister,id,'signer')
    await assert.rejects(act(chancellor,id,'publier'),{code:'commissariat'})
    await act(chancellor,id,'opposer',{motif:'Le ressort doit être vérifié.'})
    await assert.rejects(act(chancellor,id,'publier'),{code:'commissariat'})
    await act(chancellor,id,'signer')
    await assert.rejects(act(minister,id,'publier'),{code:'commissariat'})
    await db.query("UPDATE imperial_appointments SET state='terminée',ended_at=now() WHERE document=$1",[appointed])
    const newAppointment=await appoint(minister,'argentier')
    await assert.rejects(act(chancellor,id,'publier'),{code:'commissariat'})
    await act(minister,id,'signer')
    assert.notEqual(newAppointment,appointed)
    await act(chancellor,id,'publier')
    assert.equal((await dossier(id))?.active,true)
    assert.equal((await dossier(id))?.reference_appointment,newAppointment)
    assert.equal((await dossier(id))?.reference_name,'Capitaine Astrée')
    assert.deepEqual(new Set((await rows(db,`SELECT recipient FROM political_messages WHERE title='Affectation d’un Commissaire impérial'`))
      .map(row=>row.recipient)),new Set([f.lord.id,f.officer.id,f.other.id]))
    await assert.rejects(act(chancellor,id,'publier'),{code:'commissariat'})
    const competing=randomUUID()
    await act(minister,competing,'proposer',proposal)
    await act(f.other,competing,'accepter')
    await act(minister,competing,'signer')
    await act(chancellor,competing,'signer')
    await assert.rejects(act(chancellor,competing,'publier'),{code:'commissariat'})
    await assert.rejects(act(f.other,id,'demander-réexamen',{motif:'Vérifier la portée.'}),{code:'commissariat'})
    await act(f.lord,id,'demander-réexamen',{motif:'Vérifier la portée de la mission.'})
    const review=await one(db,'SELECT id FROM imperial_commission_reviews WHERE commission=$1',[id])
    await assert.rejects(act(f.lord,id,'répondre-réexamen',{demande:review!.id,reponse:'Annulé.'}),{code:'commissariat'})
    await act(chancellor,id,'répondre-réexamen',{demande:review!.id,reponse:'Relire le ressort avec le Conseil.'})
    assert.equal((await dossier(id))?.active,true)
    await act(f.other,id,'démissionner')
    assert.equal((await dossier(id))?.active,false)
    await act(chancellor,competing,'publier')
    assert.equal((await dossier(competing))?.active,true)
    const future=randomUUID()
    await act(minister,future,'proposer',{...proposal,maison:'varkhan',debut:'2099-01-01',fin:'2099-01-02'})
    await act(f.other,future,'accepter')
    await act(minister,future,'signer')
    await act(chancellor,future,'signer')
    await act(chancellor,future,'publier')
    assert.equal((await dossier(future))?.active,false)
    assert.equal((await dossier(future))?.effective_at.toISOString(),'2098-12-31T23:00:00.000Z')
    assert.equal((await dossier(future))?.expires_at.toISOString(),'2099-01-02T23:00:00.000Z')
    await assert.rejects(act(chancellor,competing,'constater-vacance'),{code:'commissariat'})
    const death=randomUUID()
    await db.query(`INSERT INTO aura_death_requests(id,person,requester,state,decided_at,decided_by)
      VALUES($1,$2,$3,'recognized',now(),$4)`,[death,f.other.person,f.other.id,f.staff.id])
    await db.query(`INSERT INTO aura_death_recognitions(person,request,recognized_by,reason,burned)
      VALUES($1,$2,$3,'Décès reconnu en recette.',0)`,[f.other.person,death,f.staff.id])
    assert.equal((await dossier(competing))?.active,false)
    await act(chancellor,competing,'constater-vacance')
    assert.equal((await dossier(competing))?.closure,'décès')
    assert.deepEqual(await rows(db,'SELECT * FROM seats ORDER BY account'),seatsBefore)
    assert.deepEqual(await rows(db,'SELECT * FROM titles ORDER BY house'),titlesBefore)
    assert.deepEqual(await rows(db,'SELECT * FROM mandates ORDER BY account,role'),mandatesBefore)
    const copy=await snapshot(db)
    assert.equal(copy.data.imperial_commissions.length,3)
    assert.equal(copy.data.imperial_commission_reviews.length,1)
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
