import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, after, test } from 'node:test'
import { pool, transaction, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { collectiveAction, collectiveProjects } from '../lib/collective-expeditions'
import { auraBalance, awardAura } from '../lib/aura'
import { available, personalAccount } from '../lib/economy-ledger'
import { professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'
let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof professionFixture>>
const id=randomUUID()
before(async()=>{cluster=await startCluster();Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'});await migrate();f=await professionFixture()})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
const act=(a:{id:string;elevated:boolean},fields:Fields)=>transaction(db=>collectiveAction(db,a,{id,...fields}))
test('Préparation fermée par défaut, réservée à l’Explorateur et à une piste autorisée',async()=>{
  const fields={operation:'collectif-créer',cycle:'1',titre:'Les échos de recette',piste:f.lead}
  await assert.rejects(act(f.cartographer,fields),{code:'collectif_fermé'})
  process.env.OUTRECIEL_V51_COLLECTIVE='1'
  await assert.rejects(act(f.scholar,fields),{code:'métier'})
  await act(f.cartographer,fields);await act(f.cartographer,fields)
  assert.equal((await collectiveProjects(pool(),f.cartographer)).length,1)
  assert.deepEqual(await collectiveProjects(pool(),f.other),[])
})
test('Invitation personnelle, consentement et relève vérifiés à chaque version sans frais',async()=>{
  const before=await pool().query('SELECT count(*)::int n FROM eco_moves')
  await act(f.cartographer,{operation:'collectif-inviter',version:'0',personne:f.scholar.person,role:'Analyse du signal'})
  await assert.rejects(act(f.other,{operation:'collectif-répondre',version:'1',choix:'accepté'}),{code:'collectif_accès'})
  await assert.rejects(act(f.scholar,{operation:'collectif-répondre',version:'0',choix:'accepté'}),{code:'version'})
  await act(f.scholar,{operation:'collectif-répondre',version:'1',choix:'accepté'})
  await assert.rejects(act(f.cartographer,{operation:'collectif-relève',version:'2',personne:f.scholar.person}),{code:'relève'})
  await pool().query("UPDATE people SET profession='EXPLORATEUR' WHERE id=$1",[f.scholar.person])
  await act(f.cartographer,{operation:'collectif-relève',version:'2',personne:f.scholar.person})
  assert.equal((await collectiveProjects(pool(),f.cartographer))[0].leader,f.cartographer.person)
  await act(f.scholar,{operation:'collectif-accepter-relève',version:'3'})
  await act(f.cartographer,{operation:'collectif-répondre',version:'4',choix:'retiré'})
  assert.deepEqual(await collectiveProjects(pool(),f.cartographer),[])
  await act(f.scholar,{operation:'collectif-annuler',version:'5'})
  assert.equal((await collectiveProjects(pool(),f.scholar))[0].state,'annulée')
  assert.deepEqual((await pool().query('SELECT count(*)::int n FROM eco_moves')).rows,before.rows)
  assert.equal((await pool().query('SELECT count(*)::int n FROM aura_reservations')).rows[0].n,0)
})
test('Le partage totalise 15 points et toute révision efface les accords antérieurs',async()=>{
  const project=randomUUID()
  const run=(a:typeof f.cartographer,fields:Fields)=>act(a,{id:project,...fields})
  await run(f.cartographer,{operation:'collectif-créer',cycle:'1',titre:'Deuxième voyage',piste:f.lead})
  await run(f.cartographer,{operation:'collectif-inviter',version:'0',personne:f.scholar.person,role:'Analyse'})
  await run(f.scholar,{operation:'collectif-répondre',version:'1',choix:'accepté'})
  const parts={['part_'+f.cartographer.person]:'8',['part_'+f.scholar.person]:'7'}
  await assert.rejects(run(f.cartographer,{operation:'collectif-partage',version:'2',...parts,['part_'+f.scholar.person]:'8'}),{code:'partage'})
  await run(f.cartographer,{operation:'collectif-partage',version:'2',...parts})
  await run(f.scholar,{operation:'collectif-signer-partage',version:'3',accord:'oui'})
  await run(f.cartographer,{operation:'collectif-partage',version:'4',...parts})
  assert.equal((await pool().query('SELECT count(*)::int n FROM collective_reward_shares_v51 WHERE signed_at IS NOT NULL')).rows[0].n,0)
  await run(f.scholar,{operation:'collectif-répondre',version:'5',choix:'retiré'})
  assert.equal((await pool().query('SELECT count(*)::int n FROM collective_reward_shares_v51 WHERE expedition=$1',[project])).rows[0].n,0)
})
test('Budget plafonné, contribution privée idempotente et annulation sans perte ni double restitution',async()=>{
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(db=>awardAura(db,f.cartographer.person,10,'recette-collectif','Dotation de recette'))
  const project=randomUUID(), credit=randomUUID(), influence=randomUUID()
  const run=(fields:Fields)=>act(f.cartographer,{id:project,...fields})
  await run({operation:'collectif-créer',cycle:'1',titre:'Voyage financé',piste:f.lead})
  const initial=await available(pool(),personalAccount(f.cartographer.person),'C')
  const funds={operation:'collectif-financer',cycle:'1',accord:'oui',ressource:'C',quantite:'3',compte:'personnel',contribution:credit}
  await run({...funds,version:'0'})
  await run({...funds,version:'1'})
  assert.equal(await available(pool(),personalAccount(f.cartographer.person),'C'),initial-3)
  await assert.rejects(run({...funds,version:'2',contribution:randomUUID(),quantite:'4'}),{code:'budget'})
  await run({operation:'collectif-financer',cycle:'1',accord:'oui',ressource:'I',quantite:'8',compte:'maison',contribution:influence,version:'2'})
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))?.available,2)
  await run({operation:'collectif-annuler',version:'3'})
  assert.equal(await available(pool(),personalAccount(f.cartographer.person),'C'),initial)
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))?.available,10)
  await assert.rejects(run({operation:'collectif-annuler',version:'4'}),{code:'version'})
  assert.equal(await available(pool(),personalAccount(f.cartographer.person),'C'),initial)
})
