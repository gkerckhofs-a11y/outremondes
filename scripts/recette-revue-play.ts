import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {assertReviewTarget,readReviewCredentials,reviewHost,reviewOrigin,seedReview} from './revue-play'
import {migrate} from '../lib/setup'
import {login,session} from '../lib/auth'
import {acceptLegalTerms,legalFingerprint} from '../lib/legal-access'
import {allowed,one,pool,transaction} from '../lib/db'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const config={DATABASE_URL:'postgresql://test:test@'+reviewHost+'/outreciel_review?sslmode=require',APP_URL:reviewOrigin,CAMPAIGN_KIND:'test',MAIL_MODE:'file',OUTRECIEL_ORACLE_GEMINI:'0'}
assertReviewTarget(config)
for(const v of [{DATABASE_URL:'postgresql://test:test@production.example/neondb?sslmode=require'},{APP_URL:'https://outreciel.be'},{SMTP_URL:'smtp://smtp.example'},{OUTRECIEL_ORACLE_GEMINI:'1'},{CAMPAIGN_KIND:'production'}])
  assert.throws(()=>assertReviewTarget({...config,...v}))
assert.throws(()=>readReviewCredentials(undefined))
const c=readReviewCredentials(JSON.stringify({email:'revue@example.test',password:'Recette-'+randomUUID()}))
const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url,APP_URL:base,MAIL_MODE:'file',OUTRECIEL_V51_LEGAL:'1'})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try {
 await migrate()
 const id=await seedReview(c)
 assert.equal(await seedReview(c),id)
 assert.equal((await one(db,'SELECT count(*)::int AS n FROM accounts'))?.n,6)
 assert.equal((await one(db,'SELECT state FROM seats WHERE account=$1',[id]))?.state,'actif')
 const actor={id,elevated:false}
 for(const role of ['régie','comptes','support','modération','canon'])assert.equal(await allowed(db,actor,role),false)
 assert.equal((await one(db,"SELECT count(*)::int AS n FROM mandates m JOIN accounts a ON a.id=m.account WHERE m.role='régie' AND NOT a.suspended"))?.n,0)
 const s=await login({...c,suite:'/jeu'})
 assert.match(s.dest,/^\/compte\/conditions/)
 assert.equal(await session(s.raw),null)
 // Simulation des choix du testeur local ; ne pas pré-enregistrer l'acceptation d'un vrai réviseur.
 await transaction(tx=>acceptLegalTerms(tx,id,{conditions:'oui',majeur:'oui',edition:legalFingerprint},'reprise'))
 assert.equal((await session(s.raw))?.id,id)
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
 for(let i=0;i<80;i++){if(await fetch(base+'/').catch(()=>null))break;await wait(250)}
 browser=await chromium.launch()
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 await p.context().addCookies([{name:'om_session',value:s.raw,url:base}])
 for(const [path,selector] of [['/jeu','.mobile-greeting'],['/jeu/politique?vue=conseil','main'],['/jeu/correspondances?onglet=recues','.missive-preview']]){
    const res=await p.goto(base+path)
    expect(res?.ok()).toBe(true)
    expect(new URL(p.url()).pathname).toBe(path.split('?')[0])
    await expect(p.locator(selector).first()).toBeVisible()
 }
 assert.equal(await one(db,"SELECT 1 FROM mandates WHERE account=$1 AND role IN ('régie','comptes','support','modération','canon')",[id]),undefined)
 console.log('Revue Play : verrou de base, compte réutilisable non-régie, conditions, Nexus, Conseil et missives vérifiés sur copie jetable.')
} finally {await browser?.close();server?.kill();await closeTestPool(db);await pg.stop()}
