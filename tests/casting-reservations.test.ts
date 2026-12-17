import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { consume, digest, login, register } from '../lib/auth'
import { pendingCanonicalInvitation, houseCastingMandate } from '../lib/casting-reservations'
import { assignCanonicalPlayer, canonicalInvitationAction } from '../lib/dynasty-assignment'
import { allowed, one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { localMandates, houseAdministrationMandate, houseAdministrator } from '../lib/feudal-v54'
import { houseAdminAction } from '../lib/house-admin-v54'
import { canRecruitHouse, invite, redeem } from '../lib/recruit'
import { registeredAccountAction } from '../lib/registered-accounts'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Casting nominatif des six Maisons et rôles réservés à la Régie', async () => {
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_V51_LEGAL:'0'})
  const db=pool()
  try {
    await migrate()
    const staff={...await makeFixtureActor('varkhan','Régie de casting'),elevated:true}
    const manager=await makeFixtureActor('aelys','Responsable Aelys')
    const foreign=await makeFixtureActor('ordan','Responsable Ordan')
    await db.query("UPDATE accounts SET kind='player' WHERE id=ANY($1::uuid[])", [[manager.id,foreign.id]])
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
    await db.query("UPDATE launch_v54 SET mode='fondateurs' WHERE singleton")
    await db.query("UPDATE houses SET listed=true,open=true WHERE id IN ('aelys','ordan')")
    await db.query("INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at,approved_by) VALUES('casting-recette','recette','[]','[]',now(),$1)",[staff.id])
    const mandate=(operation:string)=>transaction(c=>registeredAccountAction(c,staff,{operation,compte:manager.id,maison:'aelys',role:houseCastingMandate}))
    await mandate('accorder-mandat')
    await transaction(c=>registeredAccountAction(c,staff,{operation:'accorder-mandat',compte:foreign.id,maison:'ordan',role:houseCastingMandate,motif:'Recette'}))
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter','ordan')",[foreign.id])
    const newAccount=async(alias:string)=>{
      const id=randomUUID(),email=id+'@example.test'
      await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,$3,'-','recette',true,'player')",[id,email,alias])
      return {id,email,elevated:false}
    }
    const role=async(ref:string,house='aelys')=>{
      const id=randomUUID(),sheet={nom:ref,vie:'vivant'}
      await db.query("INSERT INTO people(id,house,historical,state,sheet) VALUES($1,$2,false,'distribution',$3)",[id,house,sheet])
      await db.query("INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status) VALUES($1,$2,'casting-recette',$3,$4,$1,'réservé')",[id,ref,house,sheet])
      return id
    }
    const ordinary=await role('AE-TEST'), imperial=await role('AE4'), ducal=await role('AE2')
    const otherHouse=await role('OR-TEST','ordan'), next=await role('AE-NEXT')
    const player=await newAccount('Interprète'), stranger=await newAccount('Autre joueur')
    const run=(actor:Actor,f:Fields)=>transaction(c=>canonicalInvitationAction(c,actor,f))
    const reserve=(actor:Actor,role:string,email=player.email)=>run(actor,{operation:'reserver',role,email})
    for(const restricted of [imperial,ducal,otherHouse])await assert.rejects(reserve(manager,restricted),{code:'mandat_absent'})
    await assert.rejects(reserve(foreign,ordinary),{code:'mandat_absent'})
    const raw=await reserve(manager,ordinary)
    assert.ok(raw)
    const reservation=(await one(db,'SELECT id FROM invitations WHERE digest=$1',[digest(raw)]))!.id
    assert.equal((await pendingCanonicalInvitation(db,player.id))?.id,reservation)
    assert.equal(await pendingCanonicalInvitation(db,stranger.id),undefined)
    await assert.rejects(register({email:'adresse-incorrecte@example.test',pseudonyme:'Compte refusé',
      password:'Mot de passe fictif long',conditions:'oui',suite:'/invitation/'+raw}),{code:'invitation'})
    await assert.rejects(reserve(manager,next),{code:'casting'})
    await assert.rejects(reserve(manager,ordinary,stranger.email),{code:'casting'})
    await assert.rejects(run(stranger,{operation:'accepter',invitation:reservation,confirmer:'oui'}),{code:'casting'})
    const regular=await transaction(c=>invite(c,foreign,{maison:'ordan',email:player.email}))
    await assert.rejects(transaction(c=>redeem(c,player,{jeton:regular})),{code:'casting'})
    await assert.rejects(transaction(c=>redeem(c,player,{jeton:raw})),{code:'invitation_expirée'})
    const confirm={operation:'attribuer',invitation:reservation,confirmer:'oui'}
    await assert.rejects(run(manager,confirm),{code:'casting'})
    await assert.rejects(transaction(c=>assignCanonicalPlayer(c,staff,{role:ordinary,compte:player.id,confirmer:'oui',motif:'Vérification'})),{code:'casting'})
    await run(player,{operation:'accepter',invitation:reservation,confirmer:'oui'})
    await assert.rejects(run(manager,{...confirm,duc:'oui'}),{code:'mandat_absent'})
    await mandate('revoquer-mandat')
    await assert.rejects(run(manager,confirm),{code:'mandat_absent'})
    const designate=(account:string,operation='accorder-mandat')=>transaction(c=>registeredAccountAction(c,staff,{
      operation,compte:account,maison:'aelys',role:houseAdministrationMandate,motif:'Désignation de recette',
    }))
    await assert.rejects(designate(foreign.id),{code:'personnage'})
    await designate(manager.id)
    assert.equal(await one(db,'SELECT 1 FROM titles t JOIN people p ON p.id=t.person WHERE p.account=$1 AND t.ended_at IS NULL',[manager.id]),undefined)
    assert.equal(await houseAdministrator(db,manager,'aelys'),true)
    assert.equal(await houseAdministrator(db,manager,'ordan'),false)
    assert.equal(await canRecruitHouse(db,manager,'aelys'),true)
    for(const role of [...localMandates,'fiscalité','lettre-de-course',houseCastingMandate]){
      assert.equal(await allowed(db,manager,role,'aelys'),true,role)
      assert.equal(await allowed(db,manager,role,'ordan'),false,role)
    }
    assert.equal(await allowed(db,manager,'régie'),false)
    const adminAction=(f:Fields)=>transaction(c=>houseAdminAction(c,manager,{maison:'aelys',...f}))
    await adminAction({operation:'accueil',ouvert:'non'})
    await assert.rejects(adminAction({operation:'accueil',maison:'ordan',ouvert:'non'}),{code:'mandat_absent'})
    await assert.rejects(adminAction({operation:'renier',confirmer:'oui'}),{code:'mandat_absent'})
    await assert.rejects(adminAction({operation:'exclure',compte:foreign.id,confirmer:'oui'}),{code:'mandat_absent'})
    await assert.rejects(adminAction({operation:'mandat',compte:manager.id,role:'hommage',choix:'accorder'}),{code:'mandat'})
    await assert.rejects(adminAction({operation:'mandat',compte:manager.id,role:houseAdministrationMandate,choix:'accorder'}),{code:'mandat'})
    await adminAction({operation:'accueil',ouvert:'oui'})
    assert.ok(await transaction(c=>invite(c,manager,{maison:'aelys'})))
    await run(manager,confirm)
    assert.equal((await one(db,'SELECT account FROM people WHERE id=$1 AND state=$2',[ordinary,'actif']))?.account,player.id)
    assert.equal(await pendingCanonicalInvitation(db,player.id),undefined)
    assert.equal((await one(db, 'SELECT reason FROM casting_requests WHERE candidate=$1 AND applicant=$2', [ordinary,player.id]))?.reason,'')
    await assert.rejects(run(manager,confirm),{code:'casting'})
    const crownRaw=await reserve(staff,imperial,stranger.email)
    const crown=(await one(db,'SELECT id FROM invitations WHERE digest=$1',[digest(crownRaw!)]))!.id
    await assert.rejects(run(manager,{operation:'revoquer',invitation:crown}),{code:'mandat_absent'})
    await run(stranger,{operation:'refuser',invitation:crown})
    const races=await Promise.allSettled([reserve(manager,next,stranger.email),reserve(manager,next,player.email)])
    assert.equal(races.filter(r=>r.status==='fulfilled').length,1)
    await assert.rejects(designate(player.id),{code:'mandat'})
    await designate(manager.id,'revoquer-mandat')
    assert.equal(await houseAdministrator(db,manager,'aelys'),false)
    assert.equal(await canRecruitHouse(db,manager,'aelys'),false)
    for(const role of [...localMandates,'fiscalité','lettre-de-course',houseCastingMandate])
      assert.equal(await allowed(db,manager,role,'aelys'),false,role)
    await designate(player.id)
    assert.equal(await houseAdministrator(db,player,'aelys'),true)

    const mailbox=await mkdtemp(join(tmpdir(),'outreciel-casting-courrier-'))
    try {
      Object.assign(process.env,{OUTRECIEL_INSCRIPTIONS_AUTORISEES:'1',MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:mailbox})
      const newEmail='nouveau-casting@example.test', newRole=await role('AE-NEW')
      assert.equal(await one(db,'SELECT 1 FROM approved_registrations WHERE email=$1',[newEmail]),undefined)
      const invitation=await reserve(player,newRole,newEmail)
      assert.ok(invitation)
      await register({email:newEmail,pseudonyme:'Nouvelle recrue',password:'Mot de passe fictif long',conditions:'oui',suite:'/invitation/'+invitation})
      const account=await one<{id:string;verified:boolean}>(db,'SELECT id,verified FROM accounts WHERE email=$1',[newEmail])
      assert.ok(account)
      assert.equal(account.verified,false)
      const mailDir=join(mailbox,'courrier')
      const files=await readdir(mailDir)
      assert.equal(files.length,1)
      const mail=JSON.parse(await readFile(join(mailDir,files[0]),'utf8'))
      assert.equal(mail.to,newEmail)
      const verification=new URL(mail.body).searchParams.get('jeton')
      assert.ok(verification)
      await consume({jeton:verification},'verification')
      assert.equal((await one(db,'SELECT verified FROM accounts WHERE id=$1',[account.id]))?.verified,true)
      assert.equal((await pendingCanonicalInvitation(db,account.id))?.name,'AE-NEW')
      assert.equal((await login({email:newEmail,password:'Mot de passe fictif long',suite:'/maisons'})).dest,'/accueil')
    } finally {await rm(mailbox,{recursive:true,force:true})}
    // L’attribution directe doit reprendre l’accord exact, jamais un autre destinataire.
    const manual=await newAccount('Accord Ordan')
    const legacy=await reserve(staff,ducal,manual.email)
    const legacyId=(await pendingCanonicalInvitation(db,manual.id))!.id
    assert.ok(legacy)
    const direct=(compte:string,role:string)=>transaction(c=>assignCanonicalPlayer(c,staff,{compte,role,confirmer:'oui'}))
    await assert.rejects(direct(manual.id,ducal),/accepter/)
    await run(manual,{operation:'accepter',invitation:legacyId,confirmer:'oui'})
    await assert.rejects(direct(manual.id,imperial),/autre compte ou personnage/)
    await assert.rejects(direct(foreign.id,ducal))
    await direct(manual.id,ducal)
    assert.equal((await one(db,'SELECT used_by FROM invitations WHERE id=$1',[legacyId]))?.used_by,manual.id)
    assert.equal((await one(db,'SELECT house FROM seats WHERE account=$1',[manual.id]))?.house,'aelys')
    assert.equal(await one(db,'SELECT 1 FROM titles WHERE person=$1',[ducal]),undefined)

    const guest=await newAccount('Invitation rapide'), quick=await role('AE-QUICK')
    await run(player,{operation:'reserver',role:quick,email:guest.email,automatique:'oui'})
    const accept={operation:'accepter',confirmer:'oui',invitation:(await pendingCanonicalInvitation(db,guest.id))!.id}
    await assert.rejects(run(stranger,accept))
    const attempts=await Promise.allSettled([run(guest,{...accept,duc:'oui'}),run(guest,accept)])
    assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1)
    assert.equal(await pendingCanonicalInvitation(db,guest.id),undefined)
    assert.equal((await one(db,"SELECT house FROM seats WHERE account=$1 AND state='actif'",[guest.id]))?.house,'aelys')
    assert.equal((await one(db,"SELECT id FROM people WHERE account=$1 AND state='actif'",[guest.id]))?.id,quick)
    assert.equal((await one(db,"SELECT decided_by FROM casting_requests WHERE candidate=$1 AND state='attribué'",[quick]))?.decided_by,player.id)
    assert.equal(await one(db,'SELECT 1 FROM titles WHERE person=$1',[quick]),undefined)
    assert.equal(await one(db,"SELECT 1 FROM mandates WHERE account=$1 AND role='administration-maison'",[guest.id]),undefined)

    const waiting=await newAccount('Ancienne réservation'), oldRole=await role('AE-OLD')
    await reserve(staff,oldRole,waiting.email)
    const pending=(await pendingCanonicalInvitation(db,waiting.id))!.id
    await assert.rejects(run(foreign,{operation:'prevalider',invitation:pending}),{code:'mandat_absent'})
    await run(staff,{operation:'prevalider',invitation:pending})
    await run(waiting,{operation:'accepter',invitation:pending,confirmer:'oui'})
    assert.equal((await one(db,'SELECT account FROM people WHERE id=$1',[oldRole]))?.account,waiting.id)

    const changed=await newAccount('Changement de mandat'), former=await role('AE-FORMER')
    await run(player,{operation:'reserver',role:former,email:changed.email,automatique:'oui'})
    const inviteId=(await pendingCanonicalInvitation(db,changed.id))!.id
    await designate(player.id,'revoquer-mandat')
    await run(changed,{operation:'accepter',invitation:inviteId,confirmer:'oui'})
    assert.ok((await pendingCanonicalInvitation(db,changed.id))?.canonical_accepted_at)
    assert.equal(await one(db,'SELECT 1 FROM people WHERE account=$1',[changed.id]),undefined)
    await direct(changed.id,former)
    assert.equal(await pendingCanonicalInvitation(db,changed.id),undefined)
  } finally {await closeTestPool(db);await cluster.stop()}
})
