import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToReadableStream} from 'react-dom/server'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal} from './campagne-terrestre'
import {allowed,one,pool,transaction,type Actor,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {houseAdminAction} from '../lib/house-admin-v54'
import {localMandates,mandateGroups} from '../lib/house-mandates'
import {authority} from '../lib/economy-ledger'
import {HouseAdministration} from '../ui/house-admin-v54'
import {Companions} from '../ui/house-palace'

test('Chaque mandat local apparaît une seule fois dans les groupes',()=>{
  assert.deepEqual(mandateGroups.flatMap(g=>[...g.roles]).sort(),[...localMandates].sort())
})

test('Maison · sélection explicite, retrait partiel et droits hérités',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  const db=pool()
  try{
    await migrate()
    const {lord,other,member,officer}=await landFixture()
    const h=(await one(db,'SELECT * FROM houses WHERE id=$1',[amber]))!
    const screen=async(a:Actor,q:Record<string,string>={membre:member.person})=>new Response(await renderToReadableStream(await HouseAdministration({a,h,q}))).text()
    const act=(a:Actor,f:Fields)=>transaction(t=>houseAdminAction(t,a,{
      maison:amber,operation:'mandat',choix:'accorder',compte:member.id,...f,
    }))
    const batch={'mandat-recruter':'oui','mandat-héraut':'oui'}
    const count=async()=>Number((await one(db,'SELECT count(*) n FROM notifications WHERE account=$1',[member.id]))!.n)
    const before=await count()
    assert.equal(await HouseAdministration({a:member,h}),null)
    const desk=await screen(lord)
    assert.match(desk,/mandat-hommage/)
    assert.match(desk,/Général et Amiral · État-major/)
    assert.match(desk,/Diplomate · Lettre de créance/)
    assert.equal(desk.match(/name="operation" value="mandat"/g)?.length,1)
    assert.doesNotMatch(await screen(lord,{membre:other.person}),/name="mandat-hommage"|Nadir/)
    await assert.rejects(act(lord,{...batch,personnage:officer.person}),{code:'personnage'})
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'administration-maison',$2)",[officer.id,amber])
    assert.doesNotMatch(await screen(officer),/name="mandat-hommage"|Général et Amiral · État-major|Argentier · Mandat fiscal/)
    for(const f of [{},{...batch,role:'recruter'},{...batch,'mandat-hommage':'oui'},
      {...batch,'mandat-fiscalité':'oui'},{...batch,'mandat-administration-maison':'oui'},
      {...batch,'mandat-intendance':'non'}]){
      await assert.rejects(act(officer,f as Fields),{code:'mandat'})
    }
    await assert.rejects(act(member,batch),{code:'mandat_absent'})
    await assert.rejects(act(other,batch),{code:'mandat_absent'})
    await assert.rejects(act(lord,{...batch,compte:other.id}),{code:'personnage'})
    await assert.rejects(act(lord,{...batch,compte:officer.id}),{code:'mandat'})
    await db.query('UPDATE accounts SET suspended=true WHERE id=$1',[member.id])
    await assert.rejects(act(lord,batch),{code:'personnage'})
    await db.query('UPDATE accounts SET suspended=false WHERE id=$1',[member.id])
    assert.equal(await allowed(db,member,'recruter',amber),false)
    assert.equal(await count(),before)
    await act(officer,{...batch,personnage:member.person})
    const after=await screen(lord)
    assert.doesNotMatch(after,/name="mandat-recruter"/)
    const revoke=await screen(lord,{membre:member.person,decision:'retirer'})
    assert.match(revoke,/name="mandat-recruter"/)
    assert.doesNotMatch(revoke,/name="mandat-intendance"/)
    await act(officer,batch)
    assert.equal(await count(),before+1)
    assert.equal(Number((await one(db,"SELECT count(*) n FROM events WHERE action='v54.mandat' AND target=$1",[amber]))!.n),2)
    assert.equal(await allowed(db,member,'héraut',amber),true)
    assert.equal(await allowed(db,member,'recruter',opal),false)
    assert.deepEqual(await authority(db,member,amber),{manage:false,read:false})
    const html=await new Response(await renderToReadableStream(await Companions({a:lord,h}))).text()
    assert.match(html,/Héraut/)
    await act(lord,{'mandat-conseiller':'oui','mandat-hommage':'oui'})
    assert.deepEqual(await authority(db,member,amber),{manage:false,read:true})
    await act(lord,{role:'intendance'})
    assert.equal((await authority(db,member,amber)).manage,true)
    assert.equal(await allowed(db,member,'fiscalité',amber),false)
    await act(lord,{choix:'retirer','mandat-intendance':'oui','mandat-héraut':'oui'})
    assert.equal(await allowed(db,member,'héraut',amber),false)
    assert.equal(await allowed(db,member,'recruter',amber),true)
    assert.deepEqual(await authority(db,member,amber),{manage:false,read:true})
    await assert.rejects(act(officer,{choix:'retirer',compte:lord.id,...batch}),{code:'titre'})
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[officer.id,amber])
    await act(lord,{choix:'retirer',compte:officer.id,role:'recruter'})
    assert.equal(await allowed(db,officer,'recruter',amber),true)
    await db.query("DELETE FROM mandates WHERE account=$1 AND role='administration-maison'",[officer.id])
    assert.equal(await allowed(db,officer,'recruter',amber),false)
  }finally{await closeTestPool(db);await cluster.stop()}
})
