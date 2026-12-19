import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToReadableStream} from 'react-dom/server'
import {registerAction,bodies} from '../lib/institution-register'
import {one,pool,transaction,type Actor} from '../lib/db'
import {hasMandate} from '../lib/professional'
import {migrate} from '../lib/setup'
import {landFixture} from './campagne-terrestre'
import {closeTestPool,startCluster} from './cluster'
import {Register,MyRegisters,Appointments} from '../ui/institution-register'
import {Codex} from '../ui/medical-codex'
import {codex,publicCodex} from '../lib/medical-codex'
import {observations,searchMedicine} from '../lib/medical-readings'
import {supplements} from '../ui/world-supplements'
import {books} from '../lib/catalogue'
import {publicPortalPath} from '../lib/portal-access'
const html=async(element:React.ReactNode)=>{
 const stream=await renderToReadableStream(element)
 await stream.allReady
 return new Response(stream).text()
}

test('Institutions · délégation, isolation, révocation, registres et affiliations',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
 const db=pool()
 try{
  await migrate()
  const {staff,member,lord,other}=await landFixture()
  const act=(a:Actor,choix:string,personne:string,version:number,institution='garde',dossier='1')=>
   transaction(c=>registerAction(c,a,{choix,personne,version:String(version),institution,dossier}))
  const office=await html(await Appointments())
  for(const name of Object.values(bodies))assert.ok(office.includes(name),name)
  await assert.rejects(act(other,'nommer',other.person,0))
  await act(staff,'nommer',other.person,0)
  assert.match(await html(await MyRegisters({a:other})),/registre-garde/)
  await assert.rejects(Register({id:'garde',a:lord}))
  await assert.rejects(act(other,'ajouter',member.person,1,'medecine'))
  await assert.rejects(act(other,'ajouter',other.person,1))
  await act(other,'ajouter',member.person,1)
  assert.match(await html(await Register({id:'garde',a:other})),/Esmée/)
  await assert.rejects(act(other,'retirer',member.person,1))
  await act(staff,'nommer',lord.person,2)
  await assert.rejects(act(other,'retirer',member.person,3))
  await act(lord,'retirer',member.person,3)
  await act(staff,'revoquer','',4)
  await assert.rejects(act(lord,'ajouter',member.person,5))
  await act(staff,'nommer',other.person,0,'arts')
  await db.query("INSERT INTO pro_affiliations(person,guild,state) VALUES($1,'arts','demandée')",[member.person])
  await act(other,'accepter',member.person,1,'arts')
  assert.equal((await one(db,"SELECT state FROM pro_affiliations WHERE guild='arts'"))?.state,'admise')
  assert.ok(await hasMandate(db,other.person,'admettre','arts'))
  assert.ok(!await hasMandate(db,other.person,'admettre','sciences'))
  await act(other,'retirer',member.person,2,'arts','2')
  await act(staff,'revoquer','',3,'arts')
  assert.ok(!await hasMandate(db,other.person,'admettre','arts'))
 }finally{await closeTestPool(db);await cluster.stop()}
})

test('Livre du Monde · renvois et confidentialité des consultations',async()=>{
 const world=await books()
 for(const [key,links] of Object.entries(supplements)){
  assert.ok(world.some(b=>b.body.some(([kind,t])=>kind==='h'&&b.slug+'/'+t===key)),key)
  for(const {href} of links){
   const path=href.split('#')[0].slice(1).split('/')
   assert.ok(publicPortalPath(path),href)
   if(path[2])assert.equal(world.find(b=>b.slug===path[1])?.body[Number(path[2].slice(1))][0],'h',href)
  }
 }
 const reader=await html(Codex({query:'',doctor:false}))
 const doctor=await html(Codex({query:'',doctor:true}))
 for(const c of publicCodex()){
  assert.ok(reader.includes(observations[c.label][0]))
  assert.ok(searchMedicine(c.label).some(r=>r.title===c.label))
 }
 for(const c of codex){
  if(c.cure){
   assert.ok(!reader.includes(c.cure),c.cure)
   assert.ok(doctor.includes(c.cure),c.cure)
  }else{
   assert.ok(!reader.includes(c.label)&&!doctor.includes(c.label))
   assert.equal(searchMedicine(c.label).length,0)
  }
 }
})
