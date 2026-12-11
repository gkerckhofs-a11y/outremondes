import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { allowed, one, pool, rows, transaction, type Actor, type Fields } from '../lib/db'
import { administrativeSovereign, hasImperialOffice, imperialAppointmentAction } from '../lib/imperial-appointments'
import { imperialRegieAction, isReservedDignity } from '../lib/imperial-regie'
import { imperialCommissionAction } from '../lib/imperial-commissions'
import { houseAdminAction } from '../lib/house-admin-v54'
import { launchMode } from '../lib/feudal-v54'
import { snapshot } from '../lib/backup'
import { migrate } from '../lib/setup'
import { landFixture, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Administration impériale V5.4.1 : souverain historique, installation, nominations, dignités et mandats réellement séparés',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_GOUVERNEMENT_RECETTE:'1'})
  delete process.env.OUTRECIEL_V51_LEGAL
  const db=pool()
  try {
    await migrate()
    const f=await landFixture()
    const staff:Actor={id:randomUUID(),elevated:true}
    await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,'Greffe sans personnage','-','recette',true,'test')",[staff.id,staff.id+'@example.test'])
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
    const emperor='a07824d1-8de5-5445-b96d-69c4b8f04618'
    await db.query("INSERT INTO people(id,house,state,historical,sheet,published) VALUES($1,'aelys','historique',true,$2,true) ON CONFLICT(id) DO NOTHING",[emperor,{nom:'Élian III Aelys'}])
    await db.query("INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at,approved_by) VALUES('v541-test','fictif','[]','[]',now(),$1)",[staff.id])
    await db.query("INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status) VALUES($1,'AE1','v541-test','aelys',$2,$3,'réservé')",[randomUUID(),{vie:'vivant'},emperor])
    assert.equal((await administrativeSovereign(db))?.person,emperor)
    assert.equal(await launchMode(db),'legacy')
    const reg=(fields:Fields,actor:Actor=staff)=>transaction(c=>imperialRegieAction(c,actor,fields))
    const play=(actor:Actor,document:string,operation:string,extra:Fields={})=>transaction(c=>imperialAppointmentAction(c,actor,{document,operation,...extra}))
    const herald=randomUUID()
    const proposal={operation:'nommer',document:herald,office:'heraut',titulaire:f.member.id,motif:'Nomination de recette'}
    await assert.rejects(reg(proposal,f.lord),{code:'mandat_absent'})
    await assert.rejects(reg(proposal,{...staff,elevated:false}),{code:'mandat_absent'})
    await reg(proposal);await reg(proposal)
    assert.equal((await one(db,'SELECT sovereign FROM imperial_appointments WHERE document=$1',[herald]))?.sovereign,emperor)
    assert.equal(await allowed(db,staff,'souverain'),false)
    await assert.rejects(reg({document:herald,operation:'accepter',serment:'oui'}))
    await play(f.member,herald,'accepter',{serment:'oui'})
    await play(f.member,herald,'prendre-charge')
    assert.ok(await hasImperialOffice(db,f.member,'heraut'))
    const chancellor=randomUUID()
    const install={operation:'installer',document:chancellor,office:'chancelier',titulaire:f.officer.id,motif:'Préparer la campagne',source:'fondatrice',reference:'Décision initiale de recette',confirmer:'oui',accord:'oui'}
    await assert.rejects(reg({...install,accord:'non'}))
    await reg(install);await reg(install)
    assert.ok(await hasImperialOffice(db,f.officer,'chancelier'))
    assert.ok(await allowed(db,f.officer,'chancelier'))
    assert.equal((await one(db,'SELECT count(*)::int n FROM political_polls WHERE document=$1',[chancellor]))?.n,0)
    await assert.rejects(reg({...install,document:randomUUID()}))
    const commissioner=randomUUID(), proposeCommission={operation:'commission-proposer',dossier:commissioner,ministre:chancellor,reference:'chancelier',maison:opal,titulaire:f.deputy.id,mission:'Mission de recette',motif:'Proposition administrative',confirmer:'oui'}
    await reg(proposeCommission)
    await assert.rejects(reg({operation:'commission-signer',dossier:commissioner,confirmer:'oui',motif:'Ne doit jamais signer'}))
    const publish={operation:'commission-publier',dossier:commissioner,motif:'Accords vérifiés',confirmer:'oui'}
    await assert.rejects(reg(publish))
    const commission=(actor:Actor,operation:string)=>transaction(c=>imperialCommissionAction(c,actor,{operation,dossier:commissioner}))
    await commission(f.deputy,'accepter')
    await commission(f.officer,'signer')
    await assert.rejects(reg(publish))
    await commission(f.member,'signer')
    await reg(publish)
    assert.ok((await one(db,'SELECT published_at FROM imperial_commissions WHERE id=$1',[commissioner]))?.published_at)
    assert.equal((await one(db,'SELECT count(*)::int n FROM imperial_commission_opinions WHERE commission=$1',[commissioner]))?.n,2)
    const judge={operation:'dignite',document:randomUUID(),titulaire:f.lord.id,kind:'grand-juge',reference:'Acte conjoint de recette',motif:'Collège de recette',confirmer:'oui',confirmations:'oui'}
    await assert.rejects(reg({...judge,confirmations:'non'}))
    await reg(judge);await reg(judge)
    await assert.rejects(reg({...judge,document:randomUUID(),titulaire:f.other.id}))
    assert.equal((await one(db,'SELECT label FROM imperial_dignities_v541 WHERE id=$1',[judge.document]))?.label,'Grand Juge')
    assert.ok(isReservedDignity('Grande Argentière'))
    await assert.rejects(reg({...judge,document:randomUUID(),kind:'distinction',label:'Grand Héraut'}))
    const honour={...judge,document:randomUUID(),kind:'distinction',label:'Étoile du service'}
    await reg(honour)
    assert.equal((await snapshot(db)).data.imperial_dignities_v541.length,2)
    await reg({operation:'clore-dignite',document:honour.document,confirmer:'oui',motif:'Fin de distinction'})
    assert.ok((await one(db,'SELECT ended_at FROM imperial_dignities_v541 WHERE id=$1',[honour.document]))?.ended_at)
    // Local administration does not turn on the founding campaign.
    await transaction(c=>houseAdminAction(c,f.lord,{operation:'mandat',maison:'essai-ambre',compte:f.member.id,role:'intendance',choix:'accorder'}))
    assert.ok(await allowed(db,f.member,'intendance','essai-ambre'))
    assert.equal(await launchMode(db),'legacy')
    await assert.rejects(transaction(c=>houseAdminAction(c,f.lord,{operation:'exclure',maison:'essai-ambre',compte:f.member.id,confirmer:'oui',motif:'Essai'})))
    await db.query("UPDATE launch_v54 SET mode='public' WHERE singleton")
    assert.equal(await administrativeSovereign(db),undefined)
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'souverain')",[f.other.id])
    assert.equal((await administrativeSovereign(db))?.person,f.other.person)
    const argentier={...install,document:randomUUID(),office:'argentier',titulaire:f.lord.id}
    await assert.rejects(reg(argentier))
    await assert.rejects(reg({...argentier,source:'acte'}))
    await reg({...argentier,source:'acte',confirmations:'oui'})
    assert.ok(await hasImperialOffice(db,f.lord,'argentier'))
    await reg({operation:'clore',document:chancellor,confirmer:'oui',motif:'Fin de charge'})
    assert.equal(await allowed(db,f.officer,'chancelier'),false)
    assert.equal(await hasImperialOffice(db,f.officer,'chancelier'),false)
    const newChancellor={...proposal,office:'chancelier',document:randomUUID(),titulaire:f.officer.id}
    await reg(newChancellor)
    await play(f.officer,newChancellor.document,'accepter',{serment:'oui'})
    await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
    await reg({operation:'ouvrir',document:newChancellor.document})
    assert.equal((await rows(db,'SELECT p.id FROM political_polls p JOIN aura_poll_policies a ON a.poll=p.id WHERE p.document=$1',[newChancellor.document])).length,2)
    await assert.rejects(reg({operation:'clore',document:newChancellor.document,confirmer:'oui',motif:'Scrutin en cours'}))
    assert.equal(await allowed(db,staff,'souverain'),false)
  } finally {delete process.env.OUTRECIEL_GOUVERNEMENT_RECETTE;await closeTestPool(db);await cluster.stop()}
})
