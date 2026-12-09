import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { consume, identitySession, openSession, register, session, token, digest, TERMS } from '../lib/auth'
import { accountLegalStatus, acceptLegalTerms, legalEdition, legalFingerprint, legalVersion, reviewAccountAge } from '../lib/legal-access'
import { auraBalance, awardAura, awardCycleAura } from '../lib/aura'
import { one, pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof landFixture>>, mail:string
const agreement={conditions:'oui',majeur:'oui',edition:legalFingerprint}
before(async()=>{
  cluster=await startCluster()
  mail=await mkdtemp(join(tmpdir(),'outreciel-legal-v51-'))
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_V51_LEGAL:'1',
    MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:mail})
  await migrate()
  f=await landFixture()
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'comptes')",[f.staff.id])
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}if(mail)await rm(mail,{recursive:true,force:true})})

test('LEG-T01–04 · l’inscription exige les deux validations et la version effectivement montrée',async()=>{
  const base={email:'nouveau@example.test',pseudonyme:'Compte neuf',password:'Mot de passe de recette'}
  await assert.rejects(register({...base,...agreement,majeur:''}),{code:'majorité'})
  await assert.rejects(register({...base,...agreement,majeur:'non'}),{code:'majorité'})
  await assert.rejects(register({...base,...agreement,conditions:''}),{code:'conditions'})
  await assert.rejects(register({...base,...agreement,edition:'obsolète'}),{code:'conditions'})
  assert.equal(await one(pool(),'SELECT id FROM accounts WHERE email=$1',[base.email]),undefined)
  await register({...base,...agreement})
  assert.equal((await readdir(join(mail,'courrier'))).length,1)
  const account=await one(pool(),'SELECT id,terms,verified FROM accounts WHERE email=$1',[base.email])
  assert.equal(account?.terms,TERMS)
  assert.equal(account?.verified,false)
  const document=await one(pool(),'SELECT title,body FROM legal_documents_v51 WHERE version=$1 AND fingerprint=$2',
    [legalVersion,legalFingerprint])
  assert.deepEqual(document,legalEdition('conditions'))
  const verifications=await one(pool(),'SELECT account FROM account_legal_acceptances_v51 WHERE account=$1',[account!.id])
  assert.equal(verifications?.account,account?.id)
  const raw=token()
  await pool().query("INSERT INTO tokens(digest,account,purpose,expires) VALUES($1,$2,'verification',now()+interval '1 hour')",[digest(raw),account!.id])
  await consume({jeton:raw},'verification')
  assert.equal(await accountLegalStatus(pool(),account!.id),'admis')
})

test('LEG-T21 · les sessions anciennes et le mécanisme partagé par Google ouvrent seulement la reprise des conditions',async()=>{
  await pool().query("UPDATE accounts SET terms='ancienne-édition-16+' WHERE id=$1",[f.member.id])
  const legacySession=token()
  await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '1 day')",[digest(legacySession),f.member.id])
  assert.equal(await session(legacySession),null)
  assert.equal((await identitySession(legacySession))?.id,f.member.id)
  const destination='/invitation/'+token()
  const step=await transaction(db=>openSession(db,{id:f.member.id,email:f.member.id+'@example.test',resume:destination},true))
  assert.equal(step.dest,'/compte/conditions?suite='+encodeURIComponent(destination))
  assert.equal(await session(step.raw),null)
  await assert.rejects(transaction(db=>acceptLegalTerms(db,f.member.id,{...agreement,conditions:''},'reprise')),{code:'conditions'})
  for(let n=0;n<2;n++)await transaction(db=>acceptLegalTerms(db,f.member.id,agreement,'reprise'))
  assert.equal((await session(legacySession))?.id,f.member.id)
  assert.equal((await session(step.raw))?.elevated,true)
  const history=await one(pool(),'SELECT count(*)::int AS n FROM account_legal_acceptances_v51 WHERE account=$1',[f.member.id])
  assert.equal(history?.n,1)
  assert.equal((await one(pool(),'SELECT terms FROM accounts WHERE id=$1',[f.member.id]))?.terms,'ancienne-édition-16+')
})

test('LEG-T22 · restriction par un agent habilité, accès d’assistance conservé et Aura acquise préservée',async()=>{
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(db=>awardAura(db,f.member.person,4,'test/'+randomUUID(),'Dotation préalable'))
  const info={compte:f.member.id,motif:'Une restriction est nécessaire après examen du dossier.',operation:'restreindre'}
  await assert.rejects(transaction(db=>reviewAccountAge(db,f.lord,info)),{code:'mandat_absent'})
  await transaction(db=>reviewAccountAge(db,f.staff,info))
  await assert.rejects(transaction(db=>acceptLegalTerms(db,f.member.id,agreement,'reprise')),{code:'majorité'})
  assert.equal(await accountLegalStatus(pool(),f.member.id),'restreint')
  const s=await transaction(db=>openSession(db,{id:f.member.id,email:f.member.id+'@example.test',resume:'/jeu'},false))
  assert.equal(await session(s.raw),null)
  assert.ok(await identitySession(s.raw))
  await assert.rejects(transaction(db=>awardAura(db,f.member.person,4,'test/'+randomUUID(),'Dotation refusée')),{code:'majorité'})
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(99,'publié')")
  assert.equal(await transaction(db=>awardCycleAura(db,99)),0)
  assert.equal((await one(pool(),'SELECT state FROM people WHERE id=$1',[f.member.person]))?.state,'actif')
  await transaction(db=>reviewAccountAge(db,f.staff,{...info,operation:'lever'}))
  assert.equal((await session(s.raw))?.id,f.member.id)
  assert.equal((await auraBalance(pool(),f.member,f.member.person))?.total,4)
})
