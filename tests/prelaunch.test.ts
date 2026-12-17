import test from 'node:test'
import assert from 'node:assert/strict'
import {startCluster,closeTestPool} from './cluster'
import {pool,transaction,one} from '../lib/db'
import {migrate} from '../lib/setup'
import {register} from '../lib/auth'
import {opening,setOpening} from '../lib/prelaunch'
import {foundation} from '../lib/recruit'
import {admissionHouse} from '../lib/feudal-v54'

test('Prélancement : fondation vassale, consentement et pauses indépendantes',async()=>{
 const instance=await startCluster()
 Object.assign(process.env,{DATABASE_URL:instance.url,CAMPAIGN_KIND:'test',MAIL_MODE:'file'})
 const db=pool()
 try{
  await migrate()
  await db.query("UPDATE launch_v54 SET mode='fondateurs' WHERE singleton")
  const actor=async(name:string)=>({id:(await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES($1,$2,'test','test',true) RETURNING id",[name+'@example.test',name]))!.id,elevated:true})
  const admin=await actor('staff'),founder=await actor('founder'),other=await actor('other')
  await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[admin.id])
  const config=(inscriptions:string,fondations:string)=>transaction(t=>setOpening(t,admin,{inscriptions,fondations}))
  const create=(a:typeof founder)=>transaction(t=>foundation(t,a,{suzerain:'varkhan'}))
  await assert.rejects(create(founder),{code:'campagne'})
  await assert.rejects(transaction(t=>setOpening(t,other,{inscriptions:'oui',fondations:'oui'})))
  await config('oui','oui')
  const form={pseudonyme:'Joueur',email:'nouveau@example.test',password:'Mot de passe fictif suffisamment long',conditions:'oui'}
  await assert.rejects(register(form),{code:'discretion'})
  const h=await create(founder)
  await config('oui','non')
  await assert.rejects(create(other),{code:'campagne'})
  await admissionHouse(db,h)
  assert.equal((await opening(db)).signup,true)
  await config('non','oui')
  await assert.rejects(register({...form,discretion:'oui'}),{code:'inscriptions'})
  await create(other)
  assert.equal((await one(db,'SELECT house FROM seats WHERE account=$1',[founder.id]))?.house,h)
 }finally{await closeTestPool(db);await instance.stop()}
})
