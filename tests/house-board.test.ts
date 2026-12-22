import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToReadableStream} from 'react-dom/server'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal} from './campagne-terrestre'
import {pool,transaction,type Actor} from '../lib/db'
import {readFile,readdir} from 'node:fs/promises'
import {installWelcome} from '../lib/welcome-catalogue'
import {migrate,installReferenceWorlds} from '../lib/setup'
import {houseAdminAction} from '../lib/house-admin-v54'
import {board} from '../lib/house-board'
import {HouseBoard} from '../ui/house-board'
import {snapshot,restore} from '../lib/backup'
import pg from 'pg'

test('Registre · droits, cycle, journal, organigramme et restauration',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
 const db=pool()
 try{
  await migrate()
  const {lord,other,member,officer,deputy}=await landFixture()
  const act=(a:Actor,acte:string,extra={})=>transaction(t=>houseAdminAction(t,a,{maison:amber,operation:'registre-interne',acte,texte:'Caravane',...extra}))
  await assert.rejects(board(db,other,amber))
  await assert.rejects(act(member,'chronique'))
  await assert.rejects(act(lord,'mission',{membre:other.person}))
  await assert.rejects(act(lord,'objectif',{cycle:'1'}))
  await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
  await act(lord,'objectif',{cycle:'1'})
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'administration-maison',$2)",[officer.id,amber])
  await act(officer,'chronique')
  await act(lord,'mission',{membre:member.person})
  const data=await board(db,member,amber)
  assert.equal(data.entries.length,3)
  assert.equal((await board(db,other,opal)).entries.length,0)
  const stream=await renderToReadableStream(await HouseBoard({a:member,home:amber}))
  const html=await new Response(stream).text()
  assert.match(html,/Mission accomplie/)
  assert.match(html,/Administration de la Maison/)
  assert.doesNotMatch(html,/Confier la mission/)
  const id=data.entries.find(e=>e.kind==='mission')!.id
  await assert.rejects(act(member,'annulé',{id}))
  await assert.rejects(act(other,'accompli',{id}))
  await act(member,'accompli',{id})
  await assert.rejects(act(member,'accompli',{id}))
  const appointment={membre:member.person,fonction:'camp'}
  await assert.rejects(act(member,'fonction',appointment))
  await assert.rejects(act(lord,'fonction',{...appointment,membre:other.person}))
  await assert.rejects(act(lord,'fonction',{...appointment,fonction:'général'}))
  await act(officer,'fonction',appointment)
  await act(officer,'fonction',appointment)
  const duties=(await board(db,member,amber)).entries.filter(e=>e.duty&&!e.outcome)
  assert.equal(duties.length,1)
  assert.equal(duties[0].cycle,null)
  await assert.rejects(act(lord,'fonction',{...appointment,fonction:'accueil'}))
  await act(lord,'fonction',{...appointment,fonction:'diplomatie',precedente:duties[0].id})
  const roster=await board(db,member,amber)
  assert.equal(roster.entries.filter(e=>e.duty&&!e.outcome).length,1)
  assert.equal(roster.members.find(m=>m.id===member.person)?.duty,'diplomatie')
  assert.deepEqual(roster.members.find(m=>m.id===member.person)?.roles,[])
  // Collective participation never grants official authority.
  const proposalData={domaine:'intendance',texte:'Construire un comptoir'}
  await act(member,'proposition',proposalData)
  const proposal=(await board(db,member,amber)).entries.find(e=>e.kind==='proposition')!
  const proposalId=proposal.id
  await assert.rejects(act(other,'proposition',proposalData),{code:'maison'})
  await assert.rejects(act(member,'coordination',{id:proposalId,membre:member.person}),{code:'mandat_absent'})
  await assert.rejects(act(member,'clore-proposition',{id:proposalId}),{code:'mandat_absent'})
  await assert.rejects(act(lord,'accompli',{id:proposalId}),{code:'mission'})
  await act(member,'contribution',{id:proposalId,texte:'Je peux aider'})
  await assert.rejects(act(other,'contribution',{id:proposalId}),{code:'maison'})
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'héraut',$2)",[member.id,amber])
  await assert.rejects(act(member,'coordination',{id:proposalId,membre:member.person}),{code:'mandat_absent'})
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)",[deputy.id,amber])
  await assert.rejects(act(deputy,'coordination',{id:proposalId,membre:other.person}),{code:'membre'})
  await act(deputy,'coordination',{id:proposalId,membre:member.person})
  await assert.rejects(act(deputy,'coordination',{id:proposalId,membre:deputy.person}),{code:'affaire'})
  await act(lord,'coordination',{id:proposalId,membre:deputy.person,precedente:member.person})
  await assert.rejects(act(deputy,'mission',{membre:member.person}),{code:'mandat_absent'})
  await act(deputy,'clore-proposition',{id:proposalId,texte:'Conclusion publique'})
  await assert.rejects(act(member,'contribution',{id:proposalId}),{code:'affaire'})
  await assert.rejects(act(deputy,'rouvrir-proposition',{id:proposalId}),{code:'mandat_absent'})
  await act(lord,'rouvrir-proposition',{id:proposalId,texte:'À reprendre'})
  await db.query("DELETE FROM mandates WHERE account=$1 AND role='intendance' AND scope=$2",[deputy.id,amber])
  await assert.rejects(act(deputy,'coordination',{id:proposalId,membre:deputy.person}),{code:'mandat_absent'})
  await act(officer,'coordination',{id:proposalId,membre:member.person})
  assert.equal((await board(db,member,amber)).entries.find(e=>e.id===proposalId)?.assigned,member.person)
  assert.equal((await board(db,member,amber)).entries.filter(e=>e.parent===proposalId).length,3)
  const memberHtml=await new Response(await renderToReadableStream(await HouseBoard({a:member,home:amber}))).text()
  assert.match(memberHtml,/Proposer une initiative/)
  assert.match(memberHtml,/Je peux aider/)
  assert.doesNotMatch(memberHtml,/Clôturer la proposition/)
  const copy=await snapshot(db)
  const target=await startCluster()
  const restored=new pg.Pool({connectionString:target.url})
  try{
   await restored.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
   for(const name of (await readdir('migrations')).filter(f=>f.endsWith('.sql')).sort()){
    await restored.query(await readFile('migrations/'+name,'utf8'))
    await restored.query('INSERT INTO migrations(name) VALUES($1)',[name])
   }
   await restored.query("INSERT INTO campaign(kind) VALUES('test')")
   await installReferenceWorlds(restored)
   await installWelcome(restored)
   await restore(restored,copy)
   assert.equal((await board(restored,member,amber)).entries.find(e=>e.id===id)?.outcome,'accompli')
   const after=await board(restored,member,amber)
   assert.equal(after.entries.find(e=>e.id===proposalId)?.assigned,member.person)
   assert.equal(after.entries.filter(e=>e.parent===proposalId).length,3)
   assert.equal(after.members.find(m=>m.id===member.person)?.duty,'diplomatie')
   await act(member,'accompli',{id:after.entries.find(e=>e.duty&&!e.outcome)!.id})
   assert.equal((await board(db,member,amber)).members.find(m=>m.id===member.person)?.duty,null)
  }finally{await closeTestPool(restored);await target.stop()}
 }finally{await closeTestPool(db);await cluster.stop()}
})
