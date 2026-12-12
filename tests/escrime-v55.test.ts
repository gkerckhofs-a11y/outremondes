import assert from 'node:assert/strict'
import { after,before,test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { pool,transaction,one,type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { startCluster,closeTestPool } from './cluster'
import { makeFixtureActor,amber,opal } from './campagne-terrestre'
import { fencingAction,fencingStaff,fencingRank,fencingSchoolList,ownFencingDuels } from '../lib/escrime'
import { fencingSchools,fencingRanks,advancedBottes,fencingPolicy } from '../lib/escrime-catalogue'
import { catalogue } from '../lib/catalogue'
let cluster:Awaited<ReturnType<typeof startCluster>>
before(async()=>{cluster=await startCluster();Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'});await migrate();await pool().query("INSERT INTO houses(id,name,state,mode) VALUES($1,'Maison d’Ambre','reconnu','Expansion'),($2,'Maison d’Opale','reconnu','Conservation')",[amber,opal])})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Le canon, les métiers et les douze emplacements restent distincts des effets non validés',()=>{
 assert.equal(fencingSchools.length,6)
 assert.equal(new Set(fencingSchools.map(s=>s.house)).size,6)
 assert.equal(fencingRanks.length,4)
 assert.equal(advancedBottes.length,12)
 assert.ok(fencingSchools.every(s=>advancedBottes.filter(b=>b.school===s.id).length===2))
 assert.ok(advancedBottes.every(b=>!b.enabled))
 assert.equal(fencingPolicy.auraStakesEnabled,false)
 assert.ok(catalogue.jobs.some(j=>j.id==='DUELLISTE_COUR')&&catalogue.jobs.some(j=>j.id==='LAME_LIBRE'))
})
test('Grades successifs, décision indépendante, nouvelle école et duel volontaire',async()=>{
 const p=await makeFixtureActor(amber,'Élève des lames',['ESCRIME']),q=await makeFixtureActor(opal,'Partenaire des lames',['ESCRIME']),outsider=await makeFixtureActor(amber,'Témoin')
 const staff=await makeFixtureActor(opal,'Greffe des lames');staff.elevated=true
 await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie'),($2,'régie')",[staff.id,p.id])
 const play=(f:Fields)=>transaction(db=>fencingAction(db,p,f)),reply=(f:Fields)=>transaction(db=>fencingAction(db,q,f)),decide=(f:Fields)=>transaction(db=>fencingStaff(db,staff,f))
 const first={id:randomUUID(),operation:'escrime-grade',ecole:'varka',preuve:'Formation attestée'}
 await assert.rejects(transaction(db=>fencingAction(db,outsider,first)),/Escrime/)
 await assert.rejects(play({...first,id:randomUUID(),operation:'escrime-fondation',nom:'École de recette',credo:'Discipline'}),/maîtrise/i)
 await play(first);await play(first)
 await assert.rejects(play({...first,id:randomUUID()}),/déjà en cours/)
 const review=(id:string)=>({id,operation:'escrime-examiner-grade',choix:'reconnaître',motif:'Pièces vérifiées'})
 await assert.rejects(transaction(db=>fencingStaff(db,{...p,elevated:true},review(first.id))),/propre dossier/)
 await decide(review(first.id));await decide(review(first.id))
 assert.equal(await fencingRank(pool(),p.person,'varka'),0)
 for(const rank of [1,2]){const next={...first,id:randomUUID()};await play(next);await decide(review(next.id));assert.equal(await fencingRank(pool(),p.person,'varka'),rank)}
 await assert.rejects(play({...first,id:randomUUID(),operation:'escrime-fondation',nom:'Várka',credo:'Discipline'}),/existe déjà/)
 const foundation={...first,id:randomUUID(),operation:'escrime-fondation',nom:'École de recette',credo:'Discipline et consentement'}
 await play(foundation);await decide(review(foundation.id))
 assert.equal(await fencingRank(pool(),p.person,'fondation-'+foundation.id),3)
 assert.ok((await fencingSchoolList(pool())).some(s=>s.name===foundation.nom))
 const duel={id:randomUUID(),operation:'escrime-defi',destinataire:q.id,titre:'Un défi symbolique',conditions:'Consentement et témoin',format:'symbolique',accord:'oui'}
 const auth={id:duel.id,operation:'escrime-autoriser-duel',source:'Rencontre validée',verifie:'oui'}
 const result={id:duel.id,operation:'escrime-constater-duel',source:'Constat arbitral',verifie:'oui',resultat:'nul'}
 await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[q.id,p.id])
 await assert.rejects(play(duel),/communiquer/)
 await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[q.id,p.id])
 await play(duel);await play(duel)
 assert.equal((await ownFencingDuels(pool(),outsider.person)).length,0)
 await assert.rejects(decide(auth),/consenti/)
 await assert.rejects(reply({id:duel.id,operation:'escrime-repondre',choix:'accepter'}),/accord/)
 await reply({id:duel.id,operation:'escrime-repondre',choix:'accepter',accord:'oui'})
 await assert.rejects(decide(result),/autorisé/)
 await decide(auth);await decide(result);await decide(result)
 assert.equal((await one(pool(),'SELECT state FROM fencing_duels_v55 WHERE id=$1',[duel.id]))?.state,'constaté')
 const refused={...duel,id:randomUUID()};await play(refused)
 await reply({id:refused.id,operation:'escrime-repondre',choix:'refuser'})
 assert.equal((await one(pool(),'SELECT state FROM fencing_duels_v55 WHERE id=$1',[refused.id]))?.state,'refusé')
 const withdrawn={...duel,id:randomUUID()};await play(withdrawn);await play({id:withdrawn.id,operation:'escrime-retirer-duel'})
 assert.equal((await one(pool(),'SELECT state FROM fencing_duels_v55 WHERE id=$1',[withdrawn.id]))?.state,'retiré')
})
