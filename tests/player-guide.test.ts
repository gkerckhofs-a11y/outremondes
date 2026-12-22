import {test} from 'node:test'
import assert from 'node:assert/strict'
import {migrate} from '../lib/setup'
import {pool,transaction} from '../lib/db'
import {guideMarks,markGuide,steps,suggestions,guideProgress,guideJourney,welcomeMark,welcomeOpen} from '../lib/player-guide'
import {professionOffices} from '../lib/profession-office'
import {skills} from '../lib/catalogue'
import {lessons} from '../lib/activity-lessons'
import {careerFacts} from '../lib/career-context'
import {makeFixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'

test('Le parcours reste privé et révocable. Les suggestions respectent les mandats.',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 try{
   await migrate()
   const a=await makeFixtureActor('varkhan','Luce')
   const b=await makeFixtureActor('varkhan','Isaline')
   const change=(repere:string,operation='cocher',personnage=a.person)=>transaction(db=>markGuide(db,a,{repere,operation,personnage}))
   const read=()=>guideMarks(pool(),a.id,a.person)
   assert.equal(new Set(steps.map(s=>s[0])).size,10)
   await change(welcomeMark);await change(welcomeMark)
   assert.deepEqual(await read(),[welcomeMark])
   assert.equal(guideProgress(true,await read(),null).stage?.id,'premier-jour')
   await change(welcomeMark,'retirer')
   await change('identite');await change('identite')
   assert.deepEqual(await read(),['identite'])
   await assert.rejects(change('lettre','cocher',b.person),{code:'guide'})
   await assert.rejects(change('signature'),{code:'guide'})
   await assert.rejects(change('pause','supprimer'),{code:'guide'})
   await change('pause')
   assert.deepEqual(await guideMarks(pool(),b.id,b.person),[])
   assert.deepEqual(await guideMarks(pool(),b.id,a.person),[])
   await change('identite','retirer')
   assert.deepEqual(await read(),['pause'])
   const f=await careerFacts(pool(),a)
   assert.ok(f)
   const picks=suggestions(f,null)
   assert.ok(picks.some(i=>i.href.includes('onglet=rediger')))
   assert.ok(!picks.some(i=>i.href.includes('salon=ordres')||i.href.includes('/regie')||i.title.includes('Gagner de l’Aura')))
   assert.ok(suggestions({...f,pilot:true,profession:'MEDECIN',health:true},{minimum:3,maximum_per_cycle:1}).some(i=>i.href.includes('/jeu/sante')))
   assert.ok(suggestions({...f,pilot:true},{minimum:3,maximum_per_cycle:1}).some(i=>i.title.includes('Gagner de l’Aura')))
   const covered=new Set<string>()
   for(const profession of Object.keys(professionOffices)){
     for(const enabled of [false,true]){
       const activities=suggestions({...f,profession,pilot:true,skills:[...skills.keys()],voyages:enabled,health:true,exploration:true,workshop:true,apothecary:true,lineage:true,personalPlis:true,war:true,intelligence:true,council:true,treasuryRead:true,treasuryManage:true,oath:true,recruit:true,argentier:true,souffle:true,command:true},{minimum:4,maximum_per_cycle:2})
       assert.equal(activities.filter(x=>x.title==='Préparer un voyage').length,1)
       assert.equal(new Set(activities.map(x=>x.id)).size,activities.length)
       assert.match(activities.find(x=>x.id==='aura')!.note!,/4 personnages.*2 primes/)
       for(const activity of activities){
         assert.ok(Object.hasOwn(lessons,activity.id),activity.id)
         assert.equal(activity.steps.length,3)
         assert.ok(activity.steps.every(step=>step.length>35),activity.id)
         covered.add(activity.id)
       }
     }
   }
   const market=suggestions({...f,profession:'NEGOCIANT',skills:['NEGOCE'],pilot:true,treasuryRead:false,treasuryManage:false},null)
   const publicOffer=market.find(x=>x.id==='bourse')
   assert.ok(publicOffer&&!market.some(x=>x.id==='commerce'))
   assert.equal(publicOffer.href,'/jeu/comptoirs')
   assert.deepEqual(publicOffer.steps,lessons.bourse)
   assert.ok(publicOffer.steps.every(step=>step.length>35))
   covered.add(publicOffer.id)
   assert.deepEqual(Object.keys(lessons).filter(k=>!covered.has(k)),[])
   await pool().query('UPDATE accounts SET suspended=true WHERE id=$1',[a.id])
   await assert.rejects(change('lettre'),{code:'guide'})
 } finally{await closeTestPool(pool());await cluster.stop()}
})

test('Le premier jour, les repères choisis et le mode autonome ne modifient pas les droits',()=>{
 const now=Date.now(),recent=new Date(now-60*60*1000),old=new Date(now-2*24*60*60*1000)
 const status=(marks:string[],first:Date|null)=>guideProgress(true,marks,first,now)
 assert.equal(status([],null).show,true)
 assert.equal(status([],recent).show,true)
 assert.equal(status([],old).show,false)
 assert.equal(status(['identite'],old).show,true)
 assert.equal(status(['identite','maison','lettre'],recent).stage?.id,'decouverte')
 assert.equal(status(['identite','maison','lettre'],old).show,false)
 assert.equal(status(['identite','maison','lettre','epingle'],old).show,true)
 assert.equal(status(['pause','epingle'],recent).show,false)
 assert.equal(status(steps.map(s=>s[0]),recent).finished,true)
 for(const pilot of [true,false]){
   const ids=guideJourney(pilot).flatMap(s=>s.journey.map(step=>step[0]))
   assert.equal(new Set(ids).size,pilot?10:7)
   assert.equal(ids.includes('voyage'),pilot)
 }
})

test('L’accueil est facultatif, indépendant de la progression et les étapes Sans Maison restent accessibles',()=>{
 const now=Date.now(),recent=new Date(now-60*60*1000),old=new Date(now-2*24*60*60*1000)
 assert.equal(welcomeOpen([],null,now),true)
 assert.equal(welcomeOpen([],recent,now),true)
 assert.equal(welcomeOpen([welcomeMark],null,now),false)
 assert.equal(welcomeOpen([],old,now),false)
 const civil=guideJourney(true,true).flatMap(s=>s.journey)
 assert.ok(civil.some(s=>s[0]==='place'&&s[4]==='/jeu/politique?vue=sans-maison'))
 assert.ok(civil.some(s=>s[0]==='metier'))
 assert.ok(civil.every(s=>!['maison','famille','conseil'].includes(s[0])))
 assert.equal(guideProgress(true,['identite','place','lettre'],recent,now,true).stage?.id,'decouverte')
 assert.equal(guideProgress(true,['identite','place','lettre'],recent,now,false).stage?.id,'premier-jour')
})
