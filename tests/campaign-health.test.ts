import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber} from './campagne-terrestre'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {campaignHealth} from '../lib/campaign-health'

test('Santé du jeu · accès, présence, vacances et demandes anciennes',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const {lord,other,staff,member}=await landFixture()
  await assert.rejects(campaignHealth(db,lord))
  await assert.rejects(campaignHealth(db,{...staff,elevated:false}))
  await db.query("UPDATE accounts SET kind='player' WHERE id IN ($1,$2)",[lord.id,member.id])
  await db.query("INSERT INTO events(actor,target,action,created_at) VALUES($1,$2,'nexus.visite',now()-interval '16 days')",[lord.id,lord.person])
  await db.query("INSERT INTO applications(account,house,created_at) VALUES($1,$2,now()-interval '4 days')",[other.id,amber])
  await db.query("INSERT INTO institution_admins(institution,person) VALUES('medecine',$1)",[member.person])
  const s=await campaignHealth(db,staff)
  assert.deepEqual([s.active,s.unknown,s.quiet],[2,1,1])
  assert.equal(Number(s.totals.candidatures),1)
  assert.ok(!s.institutions.includes('Collège impérial de médecine'))
  await db.query("UPDATE accounts SET suspended=true WHERE id IN ($1,$2)",[lord.id,member.id])
  const after=await campaignHealth(db,staff)
  assert.ok(after.institutions.includes('Collège impérial de médecine'))
  assert.ok(after.houses.includes('Maison d’Ambre'))
 }finally{await closeTestPool(db);await pg.stop()}
})
