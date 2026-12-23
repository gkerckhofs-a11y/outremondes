import {news} from '../lib/nexus-inbox'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pool,transaction,one,type Fields} from '../lib/db'
import {planetLife,planetAction} from '../lib/planet-life'
import {migrate} from '../lib/setup'
import {auraBalance,awardAura} from '../lib/aura'
import {personalAccount} from '../lib/economy-ledger'
import {makeFixtureActor,type FixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'

test('Escale, couverture et accès aux auberges',async()=>{
 const instance=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:instance.url,OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0'})
 const db=pool()
 try{
  await migrate()
  const host=await makeFixtureActor('varkhan','Louise',['HOSPITALITE'])
  const guest=await makeFixtureActor('varkhan','Philippe')
  const spy=await makeFixtureActor('varkhan','Anatole',['RENSEIGNEMENTS'])
  const view=(a:FixtureActor,inn='')=>transaction(c=>planetLife(c,a,inn)).then(r=>r.local)
  const run=async(a:FixtureActor,operation:string,f:Fields={})=>{
   const stamp=(await view(a))?.stamp||''
   return transaction(c=>planetAction(c,a,{operation,stamp,...f}))
  }
  await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
  await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await db.query('UPDATE people SET published=true')
  await db.query("UPDATE people SET profession='ECLAIREUR_COURTIER' WHERE id=$1",[spy.person])
  assert.equal(await view(guest),null)
  await db.query("INSERT INTO civil_locations(person,initial_world,world) SELECT id,'ronce','ronce' FROM people WHERE account IS NOT NULL")
  await db.query("UPDATE civil_locations SET world='meros' WHERE person=$1",[spy.person])
  assert.equal((await view(host))!.present.length,2)
  await run(host,'ecrire',{message:'Table publique'})
  assert.equal((await view(spy))!.posts.length,0)
  const code='vergers de la lune',form={nom:'Le Grand Duc',description:'Pour les hôtes',code}
  await assert.rejects(run(guest,'ouvrir',form),{code:'hospitalité'})
  const auberge=(await run(host,'ouvrir',form)).split('=')[1]
  assert.notEqual((await one(db,'SELECT password_hash FROM local_inns'))!.password_hash,code)
  await run(host,'ecrire',{auberge,message:'Secret'})
  assert.equal((await view(spy,auberge))!.room,undefined)
  await assert.rejects(run(spy,'entrer',{auberge,code}),{code:'auberge'})
  assert.equal((await view(guest,auberge))!.posts.length,0)
  await assert.rejects(run(guest,'ecrire',{auberge,message:'Sans accès'}),{code:'porte'})
  await assert.rejects(run(guest,'entrer',{auberge,code:'non'}),{code:'code'})
  const receives=async()=> (await news(db,guest.id,true)).threads.some(x=>x.topic==='auberge/'+auberge)
  assert.equal(await receives(),false)
  await run(guest,'entrer',{auberge,code})
  assert.equal(await receives(),true)
  assert.equal((await view(guest,auberge))!.posts[0].body,'Secret')
  await run(host,'changer',{auberge,code:'un autre secret'})
  assert.equal((await view(guest,auberge))!.open,false)
  assert.equal(await receives(),false)
  await run(guest,'entrer',{auberge,code:'un autre secret'})
  const alias='Le Rossignol'
  await assert.rejects(run(guest,'activer',{alias:'Louise'}),{code:'alias'})
  await assert.rejects(run(guest,'activer',{alias}),{code:'aura_insuffisante'})
  await transaction(c=>awardAura(c,guest.person,3,'initial/'+guest.person,'Ouverture'))
  const stamp=(await view(guest))!.stamp
  await run(guest,'activer',{alias})
  await assert.rejects(run(guest,'ecrire',{message:'Ancienne page',stamp}),{code:'escale'})
  await run(guest,'ecrire',{message:'Bonsoir'})
  const masked=await view(host)
  assert.equal(masked!.posts[0].signature,alias)
  assert.ok(!JSON.stringify(masked).includes('Philippe')&&!JSON.stringify(masked).includes(guest.person))
  await run(host,'bloquer',{message:masked!.posts[0].id})
  assert.equal((await view(host))!.posts.length,1)
  assert.equal((await view(guest))!.posts.length,2)
  assert.equal(await one(db,'SELECT 1 FROM social_blocks WHERE owner=$1 AND contact=$2',[host.id,guest.id]),undefined)
  await db.query("DELETE FROM content_author_blocks WHERE owner=$1 AND surface='escales'",[host.id])
  await run(guest,'retirer')
  assert.equal((await view(host))!.posts[0].signature,alias)
  await run(guest,'activer')
  assert.equal((await auraBalance(db,guest,guest.person))!.available,2)
  await run(spy,'activer',{alias:'La Brume'})
  assert.equal((await auraBalance(db,spy,spy.person))!.available,0)
  await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[host.id,guest.id])
  assert.equal((await view(host))!.present.length,1)
  assert.equal((await view(host))!.posts.length,1)
  assert.equal((await view(guest,auberge))!.open,false)
  await db.query('DELETE FROM social_blocks')
  const old=(await view(guest))!.stamp
  await db.query(`INSERT INTO civil_journeys(id,person,origin,destination,route,fare,minutes,payer_choice,payer,
    quote_cycle,quote_expires_at,state,departure_cycle,departed_at,arrives_at)
    VALUES($1,$2,'ronce','meros',ARRAY['recette'],1,1,'personnel',$3,1,now()+interval '1 hour','en cours',1,now(),now()+interval '1 minute')`,
    [randomUUID(),guest.person,personalAccount(guest.person)])
  assert.equal(await view(guest,auberge),null)
  assert.equal((await view(host))!.present.length,1)
  await assert.rejects(run(guest,'ecrire',{stamp:old,message:'En route'}),{code:'escale'})
  await db.query('DELETE FROM civil_journeys')
  await db.query('UPDATE civil_locations SET updated_at=now() WHERE person=$1',[guest.person])
  assert.equal((await view(guest,auberge))!.open,false)
  await db.query("UPDATE eco_cycles SET state='publié'")
  assert.equal((await view(guest))!.signature,'Philippe')
  assert.equal((await view(host))!.posts[0].signature,alias)
 }finally{await closeTestPool(db);await instance.stop()}
})
