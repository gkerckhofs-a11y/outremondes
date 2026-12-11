import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { digest, identitySession, token } from '../lib/auth'
import { allowed, one, pool, transaction, type Fields } from '../lib/db'
import { authority } from '../lib/economy-ledger'
import { listRegisteredAccounts, registeredAccountAction } from '../lib/registered-accounts'
import { migrate } from '../lib/setup'
import { makeFixtureActor, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let staff: FixtureActor, verified: FixtureActor, pending: FixtureActor
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  staff = {...await makeFixtureActor('varkhan','Régie des inscrits'),elevated:true}
  verified = await makeFixtureActor('aelys','Joueur témoin inscrit')
  pending = await makeFixtureActor('aelys','Courriel en attente')
  await pool().query("UPDATE accounts SET kind='player' WHERE id=ANY($1::uuid[])", [[staff.id,verified.id,pending.id]])
  await pool().query('UPDATE accounts SET verified=false WHERE id=$1',[pending.id])
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
})
after(async () => {
  if(cluster){await closeTestPool(pool());await cluster.stop()}
})

const decide = (form: Fields, actor=staff) => transaction(db=>registeredAccountAction(db,actor,form))
const grant = () => ({compte:verified.id,operation:'accorder-mandat',maison:'aelys',role:'intendance',motif:'Délégation de recette'})

test('La liste retrouve les comptes réels par courriel et sépare les adresses à confirmer', async () => {
  assert.deepEqual((await listRegisteredAccounts(pool(),pending.id+'@example.test','attente',0)).map(a=>a.id),[pending.id])
  assert.equal((await listRegisteredAccounts(pool(),verified.id+'@example.test','attente',0)).length,0)
  assert.equal((await listRegisteredAccounts(pool(),'Joueur témoin','inscrits',0))[0]?.house,'aelys')
})

test('Les mandats restent limités à un membre confirmé et à sa Maison', async () => {
  await assert.rejects(decide(grant(),verified),/mandat en cours/)
  await assert.rejects(decide({...grant(),maison:'varkhan'}),/personnage actif/)
  await assert.rejects(decide({...grant(),compte:pending.id}),/compte doit être vérifié/)
  await assert.rejects(decide({...grant(),role:'régie'}),/mandat de Maison/)
  await decide(grant())
  assert.deepEqual(await authority(pool(),verified,'aelys'),{read:true,manage:true})
  assert.equal(await allowed(pool(),verified,'intendance','varkhan'),false)
  await decide({...grant(),operation:'revoquer-mandat'})
  assert.equal(await allowed(pool(),verified,'intendance','aelys'),false)
})

test('Retirer un compte révoque ses sessions et conserve le personnage lors du rétablissement', async () => {
  const raw = token()
  await pool().query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 hour')",[digest(raw),verified.id])
  assert.ok(await identitySession(raw))
  const removal = {compte:verified.id,operation:'retirer',motif:'Retrait de recette'}
  await assert.rejects(decide(removal),/Confirmez/)
  await assert.rejects(decide({...removal,compte:staff.id,confirmer:'oui'}),/autre compte joueur/)
  await decide({...removal,confirmer:'oui'})
  assert.equal(await identitySession(raw),null)
  assert.equal((await listRegisteredAccounts(pool(),'Joueur témoin','inscrits',0)).length,0)
  assert.equal((await listRegisteredAccounts(pool(),'Joueur témoin','retires',0))[0]?.id,verified.id)
  await decide({...removal,operation:'restaurer'})
  assert.equal(await identitySession(raw),null)
  assert.ok(await one(pool(),'SELECT 1 FROM people WHERE id=$1 AND account=$2',[verified.person,verified.id]))
  assert.equal((await listRegisteredAccounts(pool(),'Joueur témoin','inscrits',0))[0]?.id,verified.id)
})
