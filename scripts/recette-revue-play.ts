import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {assertReviewTarget,readReviewCredentials,reviewHost,reviewOrigin,seedReview} from './revue-play'
import {migrate} from '../lib/setup'
import {login,session,sendMail,passwordHash,register,consume,askLink} from '../lib/auth'
import {acceptLegalTerms,legalFingerprint} from '../lib/legal-access'
import {allowed,one,pool,transaction} from '../lib/db'
import {reviewPersonas,reviewRecipient} from '../lib/review-personas'
import {reviewSimulation,reviewModel,reviewRegistrationAddress} from '../lib/review-target'
import {reviewMailbox,reviewRegistrationMailbox} from '../lib/review-mail'
import {voiceOracleGemini} from '../lib/oracle-gemini'
import {sanctuaryGeminiConfig} from '../lib/oracle-sanctuary'
import {careerHome} from '../lib/career-actions'
import {professionalAction} from '../lib/professional-actions'
import {hasMandate,visitor} from '../lib/professional'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const config={DATABASE_URL:'postgresql://test:test@'+reviewHost+'/outreciel_review?sslmode=require',APP_URL:reviewOrigin,CAMPAIGN_KIND:'test',MAIL_MODE:'file',OUTRECIEL_ORACLE_GEMINI:'0',OUTRECIEL_REVUE_SIMULATION:'1'}
assertReviewTarget(config)
assert.equal(reviewSimulation(config),true)
for(const v of [{DATABASE_URL:'postgresql://test:test@production.example/neondb?sslmode=require'},{APP_URL:'https://outreciel.be'},{SMTP_URL:'smtp://smtp.example'},{OUTRECIEL_ORACLE_GEMINI:'1'},{CAMPAIGN_KIND:'production'}]){
  assert.throws(()=>assertReviewTarget({...config,...v}))
  assert.equal(reviewSimulation({...config,...v}),false)
}
assert.equal(reviewSimulation({...config,OUTRECIEL_REVUE_SIMULATION:'0'}),false)
assert.throws(()=>readReviewCredentials(undefined))
const c=readReviewCredentials(JSON.stringify({email:'revue@example.test',password:'Recette-'+randomUUID()}))
const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port,dir=await mkdtemp(join(tmpdir(),'outreciel-review-mail-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url,APP_URL:base,MAIL_MODE:'file',
  OUTRECIEL_V51_LEGAL:'1',OUTRECIEL_REVUE_LOCAL_TEST:'1',OUTRECIEL_REVUE_SIMULATION:'1',
  OUTRECIEL_ORACLE_GEMINI:'0',OUTRECIEL_ORACLE_VOIX_V2:'1',OUTRECIEL_ORACLE_RECETTE:'1',OUTRECIEL_ORACLE_SANCTUAIRE:'1',
  OUTRECIEL_PREMIUM_LAUNCH:'offert',OUTRECIEL_V51_EDITORIAL:'1',OUTRECIEL_V51_SOUFFLE:'1',OUTRECIEL_SOUFFLE_INTEGRAL:'1',
  OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_ENSEIGNES:'1',OUTRECIEL_SECRETS_V61:'1',
  OUTRECIEL_NEXUS_QR:'1',OUTRECIEL_NEXUS_HEALTH:'1',OUTRECIEL_V51_COLLECTIVE:'1',OUTRECIEL_LIGNAGES_RECETTE:'1',
  OUTRECIEL_GOUVERNEMENT_RECETTE:'1',OUTRECIEL_INSCRIPTIONS_AUTORISEES:'1',
  OUTRECIEL_REVUE_CREDENTIALS:JSON.stringify(c),OUTREMONDES_LOCAL_DIR:dir})
delete process.env.SMTP_URL
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
const globalRoles=['régie','comptes','support','modération','canon','finance','assistance-achats','catalogue-marchand']
const localRoles=['recruter','hommage','conseiller','intendance','héraut']
async function admit(email:string,id:string) {
  const s=await login({email,password:c.password,suite:'/jeu'})
  assert.match(s.dest,/^\/compte\/conditions/)
  assert.equal(await session(s.raw),null)
  // Simulation du choix sur la copie jetable ; jamais sur le compte réel de revue.
  await transaction(tx=>acceptLegalTerms(tx,id,{conditions:'oui',majeur:'oui',edition:legalFingerprint},'reprise'))
  assert.equal((await session(s.raw))?.id,id)
  return s.raw
}
try {
 await migrate()
 const id=await seedReview(c)
 assert.equal(await seedReview(c),id)
 assert.equal((await one(db,'SELECT count(*)::int AS n FROM accounts'))?.n,6+reviewPersonas.length)
 assert.equal((await one(db,'SELECT state FROM seats WHERE account=$1',[id]))?.state,'actif')
 assert.equal((await one(db,"SELECT state FROM eco_cycles WHERE number=1"))?.state,'ouvert')
 assert.equal((await one(db,"SELECT count(*)::int AS n FROM individual_cycle_modules WHERE cycle=1"))?.n,15)
 const actor={id,elevated:false}
 for(const role of globalRoles) assert.equal(await allowed(db,actor,role),false)
 assert.equal(await allowed(db,actor,'administration-maison','essai-ambre'),true)
 assert.equal(await allowed(db,actor,'administration-maison','essai-opale'),false)
 assert.equal((await one(db,"SELECT count(*)::int AS n FROM mandates m JOIN accounts a ON a.id=m.account WHERE m.role='régie' AND NOT a.suspended"))?.n,0)
 const main=await admit(c.email,id)
 const tokens=new Map<string,string>()
 for(const persona of reviewPersonas){
    const who={id:persona.account,elevated:false}
    const raw=await admit(persona.email,persona.account)
    tokens.set(persona.key,raw)
    assert.equal(await reviewRecipient(db,who),persona.email)
    const p=await visitor(db,who,true)
    assert.deepEqual(p.skills,persona.skills)
    assert.equal(p.profession,persona.profession||null)
    assert.equal(p.house,persona.house)
    for(const role of globalRoles)assert.equal(await allowed(db,who,role),false)
    for(const role of localRoles){
      assert.equal(await allowed(db,who,role,'essai-ambre'),persona.roles.includes(role))
      assert.equal(await allowed(db,who,role,'essai-opale'),false)
    }
    assert.equal(await allowed(db,who,'administration-maison','essai-ambre'),false)
    if(persona.guild)assert.equal(await hasMandate(db,persona.person,'admettre',persona.guild),true)
    if(persona.skills.length){
      const own=persona.skills[0],other=own==='ARTS'?'ARCHIVES':'ARTS'
      await transaction(tx=>professionalAction(tx,who,{operation:'annonce',id:randomUUID(),
        competence:own,type:'service',description:'Service fictif du métier',disponibilite:'Recette',version:'0'}))
      if(!persona.skills.includes(other)) await assert.rejects(transaction(tx=>professionalAction(tx,who,{operation:'annonce',id:randomUUID(),
        competence:other,type:'service',description:'Droit non détenu',disponibilite:'Recette',version:'0'})),/compétence|droits/i)
    }
    console.log('Accès et mandats cloisonnés : '+persona.key)
 }
 // Une personne enregistrée hors des comptes de démonstration n'a pas accès au courrier,
 // même sur la base de revue.
 const outsider=randomUUID()
 await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,'autre@example.test','Tiers',$2,'recette',true,'test')",[outsider,await passwordHash('Recette-'+randomUUID())])
 assert.equal(await reviewRecipient(db,{id:outsider,elevated:false}),undefined)
 await assert.rejects(reviewMailbox(db,{id:outsider,elevated:false}))
 await sendMail(c.email,'Courrier réservé','Message strictement réservé au compte principal.')
 await sendMail(c.email,'Choisir un nouveau mot de passe','https://example.test?jeton='+'a'.repeat(43))
 await sendMail(reviewPersonas[0].email,'Courrier du personnage','Message du personnage uniquement.')
 const inbox=await reviewMailbox(db,actor)
 assert(inbox.some(m=>m.subject==='Courrier réservé'))
 assert(!inbox.some(m=>m.subject==='Courrier du personnage'))
 assert(!JSON.stringify(inbox).includes('a'.repeat(43)))
 const separate=await reviewMailbox(db,{id:reviewPersonas[0].account,elevated:false})
 assert(separate.some(m=>m.subject==='Courrier du personnage')&&!separate.some(m=>m.subject==='Courrier réservé'))
 const disposable=reviewRegistrationAddress()!
 assert(disposable.endsWith('@example.test'))
 const form={pseudonyme:'Compte jetable de recette',password:'Jetable-'+randomUUID(),conditions:'oui',majeur:'oui',edition:legalFingerprint,discretion:'oui'}
 await assert.rejects(register({...form,email:'inscription-interdite@example.test'}),/inscriptions/i)
 await register({...form,email:disposable})
 const disposableMail=await reviewRegistrationMailbox(db,actor)
 assert.equal(disposableMail?.address,disposable)
 const verify=disposableMail?.messages.find(m=>m.link?.includes('/confirmer-compte?'))
 assert(verify?.link)
 assert.equal(await reviewRegistrationMailbox(db,{id:reviewPersonas[0].account,elevated:false}),undefined)
 await consume({jeton:new URL(verify.link).searchParams.get('jeton')!},'verification')
 const registered=await login({email:disposable,password:form.password,suite:'/accueil'})
 assert(await session(registered.raw))
 await askLink({email:disposable},'reset')
 const recovery=(await reviewRegistrationMailbox(db,actor))?.messages.find(m=>m.link?.includes('/nouveau-mot-de-passe?'))
 assert(recovery?.link)
 const nextPassword='Recette-'+randomUUID()
 await consume({jeton:new URL(recovery.link).searchParams.get('jeton')!,password:nextPassword},'reset')
 assert.equal(await session(registered.raw),null)
 assert(await session((await login({email:disposable,password:nextPassword,suite:'/accueil'})).raw))
 assert(await session(main))
 console.log('Inscription et récupération : adresse fictive dédiée, révocation de la session et courrier strictement cloisonné.')
 const sim=sanctuaryGeminiConfig()!
 assert.equal(sim.model,reviewModel)
 const forbidTransport:typeof fetch=async()=>{throw Error('Transport interdit')}
 let external=0
 const stub=await voiceOracleGemini(sim,{mode:'méditation',question:'Comment choisir mon chemin ?'},async(...args)=>{external++;return forbidTransport(...args)},async()=>{external++;throw Error('Jeton interdit')})
 assert.equal(external,0)
 assert('answer' in stub && stub.answer)
 assert('usage' in stub && stub.usage?.input===0 && stub.usage.output===0)
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
 await expect.poll(async()=>{try{return (await fetch(base+'/')).status}catch{return 0}},{timeout:30000}).toBe(200)
 browser=await chromium.launch()
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 await p.context().addCookies([{name:'om_session',value:main,url:base}])
 const go=async(path:string,selector:string)=>{
   const res=await p.goto(base+path)
   assert(res?.ok(),'HTTP '+res?.status()+' · '+path+' → '+new URL(p.url()).pathname)
   assert.equal(new URL(p.url()).pathname,path.split('?')[0],'Destination : '+path)
   await expect(p.locator(selector).first(),path+' · '+selector).toBeVisible()
   console.log('Navigation : '+path)
 }
 for(const [path,selector] of [['/jeu','.mobile-greeting'],['/jeu/politique?vue=conseil','main'],['/jeu/correspondances?onglet=recues','.missive-preview'],
   ['/compte/revue','main'],['/jeu/oracle','#oracle-question'],['/jeu/ma-maison','main'],['/jeu/voyages','main'],
   ['/jeu/exploration','main'],['/jeu/comptoirs-imperium','main'],['/jeu/secrets','main'],['/jeu/armees','main'],['/jeu/flottilles','main'],
   ['/jeu/rencontres','main'],['/jeu/possessions','main']])await go(path,selector)
 const action=async(name:string,form:Record<string,string>)=>{
   const r=await p.request.post(base+'/action/'+encodeURIComponent(name),{headers:{origin:base,accept:'application/json'},form})
   const result=await r.json()
   assert.equal(result.ok,true,JSON.stringify(result))
   return result.destination as string
 }
 await action('revue-courrier',{retour:'/compte/revue'})
 await go('/compte/revue','main')
 await expect(p.getByText('Message de démonstration Outreciel',{exact:true})).toBeVisible()
 // Exercer la vraie préférence et la génération de verset, puis le recueil.
 await go('/jeu/oracle','#oracle-question')
 await p.locator('details.oracle-preferences').evaluate(el=>{(el as HTMLDetailsElement).open=true})
 await p.getByRole('button',{name:'Activer l’assistance IA'}).click()
 await expect(p.getByRole('button',{name:'Consulter les Chroniques'})).toBeVisible()
 await p.locator('#oracle-question').fill('Comment choisir mon chemin ?')
 await p.getByRole('button',{name:'Interroger l’Oracle'}).click()
 await expect(p.locator('[data-oracle-provenance="simulation"]')).toBeVisible()
 await expect(p.getByText('Simulation locale · aucun appel à Gemini')).toBeVisible()
 assert.equal((await one(db,"SELECT count(*)::int AS n FROM oracle_generation_ledger WHERE model=$1 AND actual=0 AND input_tokens=0 AND output_tokens=0 AND state='réglée'",[reviewModel]))?.n,1)
 await p.getByRole('button',{name:'Inscrire dans mon recueil'}).click()
 await expect(p.locator('[data-oracle-provenance="simulation"]')).toBeVisible()
 for(const persona of reviewPersonas){
    await p.context().addCookies([{name:'om_session',value:tokens.get(persona.key)!,url:base}])
    await go('/jeu/professions','main')
    if(persona.profession && persona.house)await go(careerHome,'#bureau-metier')
    if(persona.guild)await go('/jeu/professions?vue=guildes','main')
    // Un refus réel, même si le joueur demande manuellement une URL de Régie.
    const rejected=await p.goto(base+'/regie/professions')
    assert.equal(rejected?.status(),404)
    if(persona.key==='SANS_MAISON') {
      await go('/jeu/professions?vue=guildes','main')
      await expect(p.getByText('Cette activité demande une Maison reconnue.')).toBeVisible()
    }
    console.log('Navigation privée et refus Régie : '+persona.key)
 }
 assert.equal(await one(db,"SELECT 1 FROM mandates WHERE account=$1 AND role IN ('régie','comptes','support','modération','canon')",[id]),undefined)
 console.log('Revue Play : protections, 22 métiers, membre, Sans Maison, mandats, courrier cloisonné, Oracle sans réseau et navigation vérifiés sur copie jetable.')
} finally {await browser?.close();server?.kill();await closeTestPool(db);await pg.stop();await rm(dir,{recursive:true,force:true})}
