import {test} from 'node:test'
import assert from 'node:assert/strict'
import {closeTestPool,startCluster} from './cluster'
import {landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,transaction,one} from '../lib/db'
import {inboxAction} from '../lib/nexus-inbox'
import {tmpdir} from 'node:os'
test('Le résumé est facultatif, sans texte privé et limité à un envoi par période',async()=>{
 const {dailyDigest}=await import('../lib/nexus-inbox')
 const {mkdtemp,readFile,readdir,rm}=await import('node:fs/promises')
 const pg=await startCluster(),dir=await mkdtemp(tmpdir()+'/nexus-mail-')
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:dir})
 const db=pool()
 try{
  await migrate()
  const {lord,other}=await landFixture()
  await db.query("UPDATE accounts SET kind='player' WHERE id=ANY($1)",[[lord.id,other.id]])
  await transaction(t=>inboxAction(t,lord,{choix:'courriel',digest:'oui'}))
  await db.query("UPDATE nexus_digest SET next_at=now()-interval '1 minute'")
  await db.query("INSERT INTO notifications(account,body) VALUES($1,'Secret de cour'),($2,'Secret de cour')",[lord.id,other.id])
  await Promise.all([dailyDigest(),dailyDigest()])
  const files=await readdir(dir+'/courrier')
  assert.equal(files.length,1)
  const mail=JSON.parse(await readFile(dir+'/courrier/'+files[0],'utf8'))
  assert.match(mail.body,/Notifications · 1/)
  assert.doesNotMatch(mail.body,/Secret de cour/)
  await transaction(t=>inboxAction(t,lord,{choix:'courriel'}))
  assert.equal((await one(db,'SELECT enabled FROM nexus_digest'))?.enabled,false)
 }finally{await closeTestPool(db);await pg.stop();await rm(dir,{recursive:true,force:true})}
})
