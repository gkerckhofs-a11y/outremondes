import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startCluster,closeTestPool} from './cluster'
import {pool,one,allowed} from '../lib/db'
import {login,matches,passwordHash,session,identitySession} from '../lib/auth'
import {assertReviewConfiguration,reviewHost,reviewDatabase,reviewRole,reviewLogin,reviewMarker} from '../lib/play-review-config'
import {opening} from '../lib/prelaunch'
import {acceptLegalTerms,legalFingerprint} from '../lib/legal-access'
import {provisionSyntheticReview} from '../scripts/seed-review-play'

test('Le démarrage de revue refuse tout environnement non isolé',()=>{
 const env={OUTRECIEL_PLAY_REVIEW_MODE:'1',CAMPAIGN_KIND:'test',MAIL_MODE:'file',OUTRECIEL_ORACLE_GEMINI:'0',APP_URL:'https://demo.hosted.app',OUTRECIEL_REVIEW_HOST:'demo.hosted.app',DATABASE_URL:'postgresql://'+reviewRole+':fake@'+reviewHost+'/'+reviewDatabase+'?sslmode=require',OUTRECIEL_PLAY_REVIEW_HASH:'a'.repeat(32)+':'+ 'b'.repeat(128)}
 assert.ok(assertReviewConfiguration(env))
 for(const overrides of [
  {OUTRECIEL_PLAY_REVIEW_MODE:'0'}, {CAMPAIGN_KIND:'production'}, {MAIL_MODE:'smtp'}, {SMTP_URL:'smtp://example.test'}, {OUTRECIEL_ORACLE_GEMINI:'1'},
  {DATABASE_URL:env.DATABASE_URL.replace(reviewHost,'production.neon.tech')}, {DATABASE_URL:env.DATABASE_URL.replace(reviewDatabase,'outremondes')},
  {DATABASE_URL:env.DATABASE_URL.replace(reviewRole,'other')}, {DATABASE_URL:env.DATABASE_URL.replace('sslmode=require','sslmode=disable')},
  {APP_URL:'https://outreciel.be',OUTRECIEL_REVIEW_HOST:'outreciel.be'}, {APP_URL:'https://review.invalid',OUTRECIEL_REVIEW_HOST:'review.invalid'}, {OUTRECIEL_PLAY_REVIEW_HASH:'secret'}
 ]) assert.throws(()=>assertReviewConfiguration({...env,...overrides}))
})

test('Compte de revue fictif, connexion ordinaire, droits limités et initialisation idempotente',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url,MAIL_MODE:'file',OUTRECIEL_V51_LEGAL:'1'})
 const db=pool()
 try{
  const password='un-mot-de-passe-de-test-seulement', hash=await passwordHash(password)
  assert.equal(await provisionSyntheticReview(hash),'initialisée avec des données fictives')
  const a=await one(db,'SELECT id,hash,kind,verified,suspended FROM accounts WHERE email=$1',[reviewLogin])
  assert.equal(a?.kind,'test'); assert.equal(a?.verified,true); assert.equal(a?.suspended,false)
  assert.ok(await matches(password,a!.hash))
  const connected=await login({email:reviewLogin,password})
  assert.ok(connected.dest.startsWith('/compte/conditions'))
  assert.equal((await identitySession(connected.raw))?.id,a!.id)
  assert.equal(await session(connected.raw),null)
  // Synthetic test-only acceptance; people must accept for themselves in the hosted copy.
  await acceptLegalTerms(db,a!.id,{majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise')
  assert.equal((await session(connected.raw))?.id,a!.id)
  assert.equal((await opening(db)).signup,false)
  assert.equal(await allowed(db,{id:a!.id,elevated:true},'régie'),false)
  assert.equal(await allowed(db,{id:a!.id,elevated:true},'modération'),false)
  assert.ok(await one(db,"SELECT 1 FROM people WHERE account=$1 AND published AND state='actif'",[a!.id]))
  assert.ok(await one(db,"SELECT 1 FROM seats WHERE account=$1 AND state='actif' AND house='essai-ambre'",[a!.id]))
  assert.equal(await one(db,"SELECT 1 FROM accounts WHERE kind='player' OR (kind='npc' AND NOT suspended) LIMIT 1"),undefined)
  assert.ok(await one(db,'SELECT 1 FROM play_review_seal WHERE marker=$1',[reviewMarker]))
  const count=(await one(db,'SELECT count(*) AS n FROM accounts'))?.n
  await db.query("UPDATE accounts SET alias='Alias modifié' WHERE id=$1",[a!.id])
  assert.equal(await provisionSyntheticReview(hash),'déjà initialisée')
  assert.equal((await one(db,'SELECT alias FROM accounts WHERE id=$1',[a!.id]))?.alias,'Alias modifié')
  assert.equal((await one(db,'SELECT count(*) AS n FROM accounts'))?.n,count)
 }finally{await closeTestPool(db);await pg.stop()}
})
