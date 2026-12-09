import assert from 'node:assert/strict'
import test from 'node:test'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { Secret, TOTP } from 'otpauth'
import { googleStaffLogin } from '../lib/google-staff'
import { login, passwordHash, session } from '../lib/auth'
import { allowed, one, pool } from '../lib/db'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'
test('Google conserve le mandat Régie, le second facteur et le compte Outreciel existant', async (t) => {
  const projectId = 'outreciel-fixture'
  process.env.FIREBASE_WEBAPP_CONFIG = JSON.stringify({projectId, appId:'fixture', apiKey:'web-fixture', authDomain:projectId+'.firebaseapp.com'})
  const cluster = await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const totp = new TOTP({ secret: new Secret({ size: 20 }) })
  const email='recette-regie-fixture@gmail.com'
  const auth = getAuth(initializeApp({projectId},'outreciel-google'))
  const now = Math.floor(Date.now()/1000)
  const authToken = {firebase:{identities:{'google.com':['google-fixture-id']},sign_in_provider:'google.com'},email,email_verified:true,auth_time:now,sub:'firebase-fixture'}
  let payload: unknown = authToken
  t.mock.method(auth, 'verifyIdToken', async () => { if(!payload) throw new Error('Invalid');return payload })
  try {
    await migrate()
    const db = pool()
    const a = await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified,kind,otp_secret) VALUES($1,'Recette Régie',$2,'recette',true,'test',$3) RETURNING id",[email,await passwordHash('m0t de passe de recette'),totp.secret.base32])
    const request = {credential:'test-provider-token',code:totp.generate(),suite:'/regie/casting'}
    await assert.rejects(googleStaffLogin(request),{code:'accès'})
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[a!.id])
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','arts')",[a!.id])
    const password = 'm0t de passe de recette'
    const playerLogin = await login({email,password,suite:'/jeu/oracle'})
    assert.equal(playerLogin.dest,'/jeu/oracle')
    const player = await session(playerLogin.raw)
    assert.equal(player?.id,a!.id)
    assert.equal(player?.elevated,false)
    assert.equal(player?.needsSecondFactor,true)
    assert.equal(await allowed(db,player!,'régie'),false)
    assert.equal(await allowed(db,player!,'éditer','arts'),false)
    await assert.rejects(login({email,password,suite:'/regie'}),{code:'second_facteur'})
    for(const candidate of [null,{...authToken,email_verified:false},{...authToken,auth_time:now-600},{...authToken,firebase:{...authToken.firebase,sign_in_provider:'password'}}]){
      payload=candidate
      await assert.rejects(googleStaffLogin(request),{code:'accès'})
    }
    payload=authToken
    await assert.rejects(googleStaffLogin({...request,code:'bad'}),{code:'second_facteur'})
    const result=await googleStaffLogin(request)
    assert.equal(result.dest,'/regie/casting')
    assert.equal((await session(result.raw))?.id,a!.id)
    assert.equal((await session(result.raw))?.elevated,true)
    await assert.rejects(googleStaffLogin(request),{code:'second_facteur'})
    payload={...authToken,firebase:{...authToken.firebase,identities:{'google.com':['autre-compte-google']}}}
    await assert.rejects(googleStaffLogin({...request,code:totp.generate({timestamp:Date.now()+30000})}),{code:'accès'})
    const pass=await login({email,password:'m0t de passe de recette',code:totp.generate({timestamp:Date.now()+30000}),suite:'/regie'})
    assert.equal((await session(pass.raw))?.elevated,true)
    assert.equal((await session(pass.raw))?.needsSecondFactor,false)
    assert.equal((await one(db,'SELECT count(*)::int AS account_count, max(google_subject) AS bound FROM accounts'))?.bound,'google-fixture-id')
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
