import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {one,pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {available,personalAccount,houseAccount} from '../lib/economy-ledger'
import {civilProfile} from '../lib/professional'
import {missionBoard} from '../lib/mission-board'
import {play,professionFixture,amber} from './campagne-professions'
import {freeze,publishStep,makeFixtureActor,type FixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'
import {restore,snapshot} from '../lib/backup'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof professionFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await professionFixture()
})
after(async()=>{await closeTestPool(pool());await cluster.stop()})
const publish=(titre:string)=>({id:randomUUID(),titre,operation:'bourse-publier',cycle:'1',competence:'ARTS',travail:'Composer une marche.',prix:'1',emetteur:'personnel'})
const bid=(id:string)=>({id,cycle:'1',operation:'bourse-postuler',motivation:'Ma proposition privée'})
const select=(id:string,a:FixtureActor)=>({id,cycle:'1',operation:'bourse-choisir',candidat:a.person})
const board=async(a:FixtureActor)=>missionBoard(pool(),(await civilProfile(pool(),a.person))!,1)
const credits=(a:FixtureActor)=>available(pool(),personalAccount(a.person),'C')
const order=async(id:string)=>(await one(pool(),'SELECT * FROM pro_contracts WHERE mission=$1',[id]))!

test('Candidatures privées, retrait, sélection unique et règlement sans annonce publique',async()=>{
  const {artist,peer,scholar,cartographer}=f,m=publish('Hymne des Verrières')
  await play(scholar,m)
  await assert.rejects(play(scholar,m))
  await assert.rejects(play(cartographer,bid(m.id)))
  await assert.rejects(play(scholar,bid(m.id)))
  await play(artist,bid(m.id))
  await assert.rejects(play(artist,bid(m.id)))
  assert.equal((await board(scholar)).applications.length,1)
  assert.ok(!JSON.stringify(await board(peer)).includes('proposition privée'))
  await play(artist,{...bid(m.id),operation:'bourse-renoncer'})
  await assert.rejects(play(scholar,select(m.id,artist)))
  await play(peer,bid(m.id))
  await assert.rejects(play(artist,select(m.id,peer)))
  const decisions=await Promise.allSettled([1,2].map(()=>play(scholar,{...select(m.id,peer),prix:'100',compte:'maison'})))
  assert.equal(decisions.filter(d=>d.status==='fulfilled').length,1)
  const c=await order(m.id)
  assert.equal(c.price,1)
  assert.equal(c.listing,null)
  assert.equal(c.payer,personalAccount(scholar.person))
  assert.equal(await credits(scholar),3)
  assert.ok(!await one(pool(),"SELECT 1 FROM pro_listings WHERE person=$1 AND kind='service'",[peer.person]))
  assert.ok(!(await board(artist)).offers.some(o=>o.id===m.id))
  const ref={id:c.id,cycle:'1'}
  await play(peer,{...ref,operation:'signer-commande',version:'1'})
  assert.equal(await credits(scholar),2)
  assert.equal(await credits(peer),3)
  await play(peer,{...ref,operation:'livrer',version:'2',preuve:'Partition remise'})
  await play(scholar,{...ref,operation:'recevoir',version:'3'})
  await assert.rejects(play(scholar,{...ref,operation:'recevoir',version:'3'}))
  assert.equal(await credits(peer),4)
})
test('Financement, identité institutionnelle, mandat révoqué et blocage social',async()=>{
  const {artist,cartographer,scholar}=f,m=publish('Défilé')
  for(const change of [{prix:'0'},{prix:'99'},{cycle:'9'},{emetteur:'maison'},{emetteur:'institution/arts'}])
    await assert.rejects(play(scholar,{...m,...change}))
  await pool().query("INSERT INTO institution_admins(institution,person) VALUES('arts',$1) ON CONFLICT(institution) DO UPDATE SET person=excluded.person",[scholar.person])
  await play(scholar,{...m,emetteur:'institution/arts'})
  await pool().query('INSERT INTO social_blocks VALUES($1,$2)',[artist.id,scholar.id])
  assert.ok(!(await board(artist)).offers.some(o=>o.id===m.id))
  await assert.rejects(play(artist,bid(m.id)))
  await pool().query('DELETE FROM social_blocks WHERE owner=$1',[artist.id])
  await play(artist,bid(m.id))
  await pool().query("UPDATE institution_admins SET person=NULL WHERE institution='arts'")
  await assert.rejects(play(f.peer,bid(m.id)),{code:'institution'})
  await assert.rejects(play(scholar,select(m.id,artist)),{code:'institution'})
  const h={...publish('Parade'),emetteur:'maison'}
  await play(cartographer,h)
  await play(artist,bid(h.id))
  await pool().query("DELETE FROM mandates WHERE account=$1 AND role='intendance'",[cartographer.id])
  await assert.rejects(play(f.peer,bid(h.id)),{code:'mandat'})
  await assert.rejects(play(cartographer,select(h.id,artist)),{code:'mandat'})
  await play(cartographer,{...bid(h.id),operation:'bourse-retirer'})
  await assert.rejects(play(f.peer,bid(h.id)))
})
test('Un Sans Maison peut postuler et recevoir une commande, puis annulation et remboursement',async()=>{
  const actor=await makeFixtureActor(amber,'Aube',['ARTS'])
  await pool().query("UPDATE launch_v54 SET mode='public'")
  await pool().query('DELETE FROM seats WHERE account=$1',[actor.id])
  await pool().query('UPDATE people SET house=NULL, active_at=now() WHERE id=$1',[actor.person])
  const m=publish('Chant des voyageurs')
  await play(f.artist,m)
  await assert.rejects(play(f.artist,bid(m.id)))
  await play(actor,bid(m.id))
  await play(f.artist,select(m.id,actor))
  const c=await order(m.id)
  await play(actor,{operation:'signer-commande',id:c.id,cycle:'1',version:'1'})
  assert.equal(await credits(f.artist),2)
  await play(actor,{operation:'annuler-commande',id:c.id,cycle:'1',version:'2'})
  assert.equal(await credits(f.artist),3)
  assert.equal((await order(m.id)).state,'annulée')
})
test('Restauration des missions, des propositions et du lien de commande',async()=>{

  const { default: pg } = await import('pg'), { readFile, readdir } = await import('node:fs/promises')
  const copy = await snapshot(pool()), target = await startCluster(), dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const m of (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + m, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [m])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const reloaded = await snapshot(dest)
    for(const name of ['pro_missions','pro_mission_bids','pro_contracts'])assert.deepEqual(reloaded.data[name],copy.data[name])
  } finally {await closeTestPool(dest);await target.stop()}
})
test('Une mission de Maison sans réception expire et rend la somme réservée',async()=>{
  const funds=()=>available(pool(),houseAccount(amber),'C')
  const before=await funds()
  const m={...publish('Marche du palais'),emetteur:'maison'}
  await play(f.lord,m)
  await play(f.artist,bid(m.id))
  await play(f.lord,select(m.id,f.artist))
  const c=await order(m.id)
  assert.equal(c.payer,houseAccount(amber))
  await play(f.artist,{operation:'signer-commande',id:c.id,cycle:'1',version:'1'})
  assert.equal(await funds(),before-1)
  await freeze(f.staff,1)
  await assert.rejects(play(f.artist,publish('Trop tard')),{code:'cycle'})
  await publishStep(f.staff,1,'publier')
  assert.equal((await order(m.id)).state,'expirée')
  assert.ok(await one(pool(),"SELECT 1 FROM eco_moves WHERE operation=$1 AND credit=$2 AND quantity=1",['profession/commande/'+c.id+'/rendre',houseAccount(amber)]))
})
