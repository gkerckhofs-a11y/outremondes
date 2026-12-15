import {test} from 'node:test'
import assert from 'node:assert/strict'
import {migrate} from '../lib/setup'
import {pool,transaction} from '../lib/db'
import {guideMarks,markGuide,steps,suggestions} from '../lib/player-guide'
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
   const picks=suggestions(f,false)
   assert.ok(picks.some(i=>i.href.includes('onglet=rediger')))
   assert.ok(!picks.some(i=>i.href.includes('salon=ordres')||i.href.includes('/regie')||i.title.includes('Gagner de l’Aura')))
   assert.ok(suggestions({...f,pilot:true,profession:'MEDECIN',health:true},true).some(i=>i.href.includes('/jeu/sante')))
   assert.ok(suggestions({...f,pilot:true},true).some(i=>i.title.includes('Gagner de l’Aura')))
   await pool().query('UPDATE accounts SET suspended=true WHERE id=$1',[a.id])
   await assert.rejects(change('lettre'),{code:'guide'})
 } finally{await closeTestPool(pool());await cluster.stop()}
})
