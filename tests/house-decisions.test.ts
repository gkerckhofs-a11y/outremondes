import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {amber,opal,landFixture,publishStep,appoint,warrant} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,transaction,allowed,one,type Fields} from '../lib/db'
import {registeredAccountAction,listRegisteredAccounts} from '../lib/registered-accounts'
import {grantInvitedMandate} from '../lib/feudal-v54'
import {houseDecisions} from '../lib/house-decisions'
import {houseAdminAction} from '../lib/house-admin-v54'
import {credentialAction} from '../lib/diplomatic-credentials'
import {fiscalAction} from '../lib/feudal-tax'
import {configureIndividualModule} from '../lib/individual-modules'
import {distributionAction} from '../lib/individual-distribution'

test('Maison · cumul, retrait, journal confidentiel et fin de toutes les délégations à la sortie',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try{
    await migrate()
    const {staff,lord,member,other,officer,deputy}=await landFixture()
    await db.query("UPDATE accounts SET kind='player' WHERE id=ANY($1::uuid[])",[[member.id,lord.id,officer.id]])
    await db.query("UPDATE houses SET listed=true,founder=$1 WHERE id=$2",[lord.id,amber])
    await db.query("UPDATE houses SET listed=true WHERE id=$1",[opal])
    await db.query("UPDATE launch_v54 SET mode='fondateurs'")
    await db.query("UPDATE people SET skills=ARRAY['PROTOCOLE'],profession='BANQUIER_COURTIER' WHERE id=$1",[member.person])
    const staffChange=(role:string,operation='accorder-mandat',compte=member.id)=>transaction(c=>registeredAccountAction(c,staff,{operation,compte,maison:amber,role,motif:'Motif privé'}))
    const local=(fields:Fields)=>transaction(c=>houseAdminAction(c,lord,{maison:amber,compte:member.id,...fields}))
    const journal=()=>houseDecisions(db,lord,amber,true)
    assert.equal((await listRegisteredAccounts(db,'Aurore','inscrits',0)).find(p=>p.id===lord.id)?.founder_admin,true)
    await assert.rejects(staffChange('intendance','accorder-mandat',lord.id),{code:'mandat'})
    await grantInvitedMandate(db,member.id,amber,other.id,'conseiller')
    assert.ok(!await allowed(db,member,'conseiller',amber))
    await grantInvitedMandate(db,member.id,amber,lord.id,'conseiller')
    await grantInvitedMandate(db,member.id,amber,lord.id,'conseiller')
    assert.equal((await journal()).filter(e=>e.title.includes('Conseiller')).length,1)
    await staffChange('recruter')
    await staffChange('recruter')
    await staffChange('administration-maison')
    await assert.rejects(staffChange('intendance'),{code:'mandat'})
    await staffChange('administration-maison','revoquer-mandat')
    assert.ok(await allowed(db,member,'recruter',amber))
    assert.ok(!await allowed(db,member,'intendance',amber))
    assert.equal((await journal()).filter(e=>e.issuer==='Régie').length,3)
    assert.deepEqual(await houseDecisions(db,other,amber,false),[])
    assert.deepEqual(await houseDecisions(db,member,amber,true),[])
    await local({operation:'registre-interne',acte:'fonction',membre:member.person,fonction:'camp'})
    const previous=await one(db,'SELECT id FROM house_board WHERE assigned=$1',[member.person])
    await local({operation:'registre-interne',acte:'fonction',membre:member.person,fonction:'accueil',precedente:previous!.id})
    await transaction(c=>credentialAction(c,lord,{operation:'délivrer',id:randomUUID(),destinataire:member.person,maison:opal,objet:'Audience',instructions:'Instructions privées',jours:'5',confirmer:'oui'}))
    await transaction(c=>configureIndividualModule(c,staff,{module:'distribution',actif:'oui'}))
    await publishStep(staff,1,'ouvrir')
    await warrant(staff,amber,1)
    await appoint(lord,officer,deputy)
    const exit={operation:'exclure',motif:'Départ',confirmer:'oui'}
    await assert.rejects(local({...exit,compte:deputy.id}),{code:'commandement'})
    const tax=(mode:string)=>transaction(c=>fiscalAction(c,lord,{operation:'mandat',person:member.person,mode}))
    await tax('accorder')
    await tax('accorder')
    await transaction(c=>distributionAction(c,lord,{operation:'déléguer',cycle:'1',personne:member.person,plafond:'337',motif:'Aide privée'}))
    await db.query("UPDATE people SET profession='INTENDANT' WHERE id=$1",[member.person])
    await tax('retirer')
    await assert.rejects(tax('accorder'),{code:'argentier'})
    await local(exit)
    assert.ok(!await allowed(db,member,'recruter',amber))
    assert.ok(!await one(db,'SELECT FROM house_board WHERE assigned=$1 AND outcome IS NULL',[member.person]))
    assert.ok(!await one(db,'SELECT FROM diplomatic_credentials_v64 WHERE holder=$1 AND revoked_at IS NULL',[member.person]))
    assert.ok(!await one(db,'SELECT FROM individual_distribution_delegations WHERE person=$1 AND active',[member.person]))
    const log=await journal()
    assert.equal(log.filter(e=>e.title.startsWith('Mandat fiscal accordé')).length,1)
    const titles=log.map(e=>e.title).join('\n')
    for(const entry of ['Fonction retirée · Aide de camp','Mandat direct retiré · Recruteur','Lettre de créance révoquée','Délégation de versement retirée','Commandement modifié'])assert.ok(titles.includes(entry),titles)
    assert.doesNotMatch(JSON.stringify(log),/privé|337 C|v54\.|[a-f0-9]{8}-[a-f0-9]{4}-/)
    assert.equal((await houseDecisions(db,other,opal,true)).length,0)
  }finally{await closeTestPool(db);await cluster.stop()}
})
