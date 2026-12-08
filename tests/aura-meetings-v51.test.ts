import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { auraBalance } from '../lib/aura'
import { decideDeath, requestDeath } from '../lib/aura-death'
import { claimMeetingSeal, hostMeetingClaims, hostSeal, issueMeetingSeal, meetingSealPreview, revokeMeetingSeal } from '../lib/aura-meetings'
import { checkBooks } from '../lib/economy-ledger'
import { encounterAction } from '../lib/encounter-actions'
import { one, pool, rows, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { amber, landFixture, makeFixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let f: Awaited<ReturnType<typeof landFixture>>
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND:'test', DATABASE_URL:cluster.url })
  await migrate()
  f = await landFixture()
  await pool().query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 day',now()+interval '13 days')")
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  assert.deepEqual(await one(pool(),'SELECT enabled,reward,minimum,maximum_per_cycle FROM aura_meeting_rules WHERE singleton'),
    {enabled:false,reward:5,minimum:3,maximum_per_cycle:1})
  await pool().query('UPDATE aura_meeting_rules SET enabled=true WHERE singleton')
})
after(async () => { if (cluster) { await closeTestPool(pool()); await cluster.stop() } })

async function meeting(guests = [f.member.id, f.deputy.id]) {
  const id = randomUUID()
  await pool().query(`INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at)
    VALUES($1,$2,'Bal','Rencontre de recette','Un salon',now()-interval '10 minutes')`, [id, f.lord.id])
  await pool().query(`INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope)
    VALUES($1,'publié','cartons','directe',now()+interval '1 hour',$2)`, [id, amber])
  for (const guest of guests)
    await pool().query("INSERT INTO social_guests(reception,guest,reply) VALUES($1,$2,'accepté')", [id, guest])
  return id
}
const claim = (who: typeof f.member, token: string) => transaction(db => claimMeetingSeal(db, who, token))

test('Un organisateur émet un seul QR opaque ; les invités ne le lisent pas par l’interface hôte', async () => {
  const event = await meeting()
  await assert.rejects(transaction(db => issueMeetingSeal(db,f.member,event)), {code:'aura_rencontre'})
  const first = await transaction(db => issueMeetingSeal(db,f.lord,event))
  assert.match(first,/^[A-Za-z0-9_-]{32}$/)
  assert.equal(await transaction(db => issueMeetingSeal(db,f.lord,event)),first)
  assert.equal(await hostSeal(pool(),f.member,event),null)
  assert.equal((await hostSeal(pool(),f.lord,event))?.token,first)
  assert.equal((await meetingSealPreview(pool(),f.other,first)),null)
})

test('Trois présences distinctes déclenchent un seul gain par personnage, y compris hôte', async () => {
  const seal = (await one(pool(),'SELECT token FROM aura_meeting_seals LIMIT 1'))!.token
  const request = randomUUID()
  const action = {requete:request,operation:'résonance',sceau:seal}
  const destination = await transaction(db => encounterAction(db,f.lord,action))
  assert.equal(destination,'/jeu/rencontres?sceau='+seal)
  assert.equal(await transaction(db => encounterAction(db,f.lord,action)),destination)
  assert.equal(await claim(f.lord,seal),'provisional')
  assert.equal(await claim(f.member,seal),'provisional')
  assert.equal((await auraBalance(pool(),f.lord,f.lord.person))?.total,0)
  assert.equal(await claim(f.deputy,seal),'rewarded')
  for (const who of [f.lord,f.member,f.deputy]) {
    assert.equal((await auraBalance(pool(),who,who.person))?.total,5)
    assert.equal(await claim(who,seal),'rewarded')
  }
  assert.equal((await rows(pool(),"SELECT id FROM eco_operations WHERE kind='aura-attribution' AND cycle=1")).length,3)
  assert.equal((await hostMeetingClaims(pool(),f.lord,(await one(pool(),'SELECT event FROM aura_meeting_seals LIMIT 1'))!.event)).length,3)
  await assert.rejects(hostMeetingClaims(pool(),f.member,(await one(pool(),'SELECT event FROM aura_meeting_seals LIMIT 1'))!.event),
    {code:'aura_rencontre'})
  await checkBooks(pool(),1)
})

test('Le plafond du cycle empêche un deuxième gain ; révocation invalide l’ancien QR', async () => {
  const event = await meeting()
  const token = await transaction(db => issueMeetingSeal(db,f.lord,event))
  await transaction(db => revokeMeetingSeal(db,f.lord,event))
  await assert.rejects(claim(f.member,token), {code:'aura_sceau'})
  const next = await transaction(db => issueMeetingSeal(db,f.lord,event))
  assert.notEqual(next,token)
  assert.equal(await claim(f.lord,next),'provisional')
  assert.equal(await claim(f.member,next),'provisional')
  assert.equal(await claim(f.deputy,next),'capped')
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM aura_meeting_claims WHERE event=$1 AND state='capped'",[event]))?.n,3)
  assert.equal((await rows(pool(),"SELECT id FROM eco_operations WHERE kind='aura-attribution' AND cycle=1")).length,3)
})

test('Un changement du carton invalide les anciens scans provisoires et impose un nouveau sceau', async () => {
  const event = await meeting()
  const old = await transaction(db => issueMeetingSeal(db,f.lord,event))
  await claim(f.lord,old)
  await claim(f.member,old)
  await pool().query('UPDATE gn_events SET revision=revision+1 WHERE event=$1',[event])
  assert.equal((await hostSeal(pool(),f.lord,event))?.revoked,true)
  await assert.rejects(claim(f.deputy,old),{code:'aura_sceau'})
  const fresh = await transaction(db => issueMeetingSeal(db,f.lord,event))
  assert.notEqual(fresh,old)
  assert.equal(await claim(f.deputy,fresh),'provisional')
  assert.equal((await hostMeetingClaims(pool(),f.lord,event)).length,1)
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM aura_meeting_claims WHERE event=$1",[event]))?.n,3)
})

test('Deux présences, code incorrect, invitation absente et hors fenêtre ne créent rien', async () => {
  const event = await meeting([f.member.id])
  const token = await transaction(db => issueMeetingSeal(db,f.lord,event))
  assert.equal(await claim(f.lord,token),'provisional')
  assert.equal(await claim(f.member,token),'provisional')
  await assert.rejects(claim(f.other,token), {code:'aura_présence'})
  await assert.rejects(claim(f.member,'invalide'), {code:'aura_sceau'})
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM aura_meeting_claims WHERE event=$1 AND state='rewarded'",[event]))?.n,0)
  await pool().query("UPDATE gn_events SET ends_at=now()-interval '1 minute' WHERE event=$1",[event])
  await assert.rejects(claim(f.member,token), {code:'aura_présence'})
})

test('Une présence enregistrée compte après un décès reconnu, et les autres primes sont versées', async () => {
  const surviving = await makeFixtureActor(amber, 'Garde de la rencontre')
  const event = await meeting([f.officer.id, surviving.id])
  const seal = await transaction(db => issueMeetingSeal(db, f.lord, event))
  assert.equal(await claim(f.lord, seal), 'provisional')
  assert.equal(await claim(f.officer, seal), 'provisional')
  const request = await transaction(db => requestDeath(db, f.officer, f.officer.person, '', 'oui'))
  await transaction(db => decideDeath(db, f.staff, request, 'recognized', 'Décès confirmé en recette après le scan de présence.'))
  assert.equal(await claim(surviving, seal), 'rewarded')
  assert.equal((await auraBalance(pool(), surviving, surviving.person))?.total, 5)
  assert.equal((await one(pool(), 'SELECT state FROM aura_meeting_claims WHERE event=$1 AND person=$2',
    [event, f.officer.person]))?.state, 'forfeited')
  assert.ok(!(await one(pool(), 'SELECT 1 FROM eco_operations WHERE id=$1',
    ['aura/attribution/meeting/' + event + '/' + f.officer.person])))
  await checkBooks(pool(), 1)
})

test('La reprise après sauvegarde conserve QR, présences et gains sans duplication', async () => {
  const copy=await snapshot(pool()), restored=await startCluster()
  const destination=new pg.Pool({connectionString:restored.url})
  try {
    await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
      await destination.query(await readFile('migrations/'+name,'utf8'))
      await destination.query('INSERT INTO migrations(name) VALUES($1)',[name])
    }
    await destination.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(destination,copy)
    const roundtrip=await snapshot(destination)
    for(const table of ['aura_meeting_rules','aura_meeting_seals','aura_meeting_claims','eco_moves'])
      assert.deepEqual(roundtrip.data[table],copy.data[table],table)
  } finally { await closeTestPool(destination); await restored.stop() }
})
