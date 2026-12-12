import { auraBalance,awardAura,transferAura } from '../lib/aura'
import { requestDeath,decideDeath } from '../lib/aura-death'
import { checkBooks } from '../lib/economy-ledger'
import { ownFencingPatronages } from '../lib/escrime'
import assert from 'node:assert/strict'
import { after,before,test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { pool,transaction,one,type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { startCluster,closeTestPool } from './cluster'
import { makeFixtureActor,amber,opal } from './campagne-terrestre'
import { fencingAction,fencingStaff,fencingRank,fencingSchoolList,ownFencingDuels,ownFencingRealizations,fencingReviewQueue,gradeReviews } from '../lib/escrime'
import { fencingSchools,fencingRanks,advancedBottes,fencingPolicy } from '../lib/escrime-catalogue'
import { catalogue } from '../lib/catalogue'
let cluster:Awaited<ReturnType<typeof startCluster>>
before(async()=>{cluster=await startCluster();Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'});await migrate();await pool().query("INSERT INTO houses(id,name,state,mode) VALUES($1,'Maison d’Ambre','reconnu','Expansion'),($2,'Maison d’Opale','reconnu','Conservation')",[amber,opal])})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Le canon, les métiers et les douze bottes validées restent distincts des mises d’Aura',()=>{
 assert.equal(fencingSchools.length,6)
 assert.equal(new Set(fencingSchools.map(s=>s.house)).size,6)
 assert.equal(fencingRanks.length,4)
 assert.equal(advancedBottes.length,12)
 assert.ok(fencingSchools.every(s=>advancedBottes.filter(b=>b.school===s.id).length===2))
 assert.ok(advancedBottes.every(b=>b.enabled&&b.name&&b.effect&&b.timing&&b.auraCost===0&&b.maxUsesPerDuel===1))
 assert.equal(fencingPolicy.advancedBottesEnabled,true)
 assert.deepEqual(fencingSchools.map(s=>[s.id,s.weapon]),[["varka","Sabre militaire droit"],["cercle-argent","Rapière"],["deux-clefs","Rapière et main-gauche"],["gue-alren","Épée droite à garde enveloppante"],["six-mesures","Deux lames fines"],["capitaines","Sabre de bord"]])
 for(const school of fencingSchools){
  const bottes=advancedBottes.filter(b=>b.school===school.id)
  assert.deepEqual(bottes.map(b=>[b.slot,b.minimumGrade,b.requiredRank]),[[1,1,'Compagnon'],[2,2,'Maître']])
 }
 assert.equal(fencingPolicy.auraStakesEnabled,true)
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
 const review=(id:string)=>({id,operation:'escrime-examiner-grade',choix:'reconnaître',motif:'Pièces vérifiées',independant:'oui'})
 await assert.rejects(transaction(db=>fencingStaff(db,{...p,elevated:true},review(first.id))),/propre dossier/)
 await decide(review(first.id));await decide(review(first.id))
 assert.equal(await fencingRank(pool(),p.person,'varka'),0)
 // Amorçage sans maître : les pièces doivent être attestées, distinctes et non réutilisées.
 const makeProof=(reference:string,type='pratique')=>({id:randomUUID(),operation:'escrime-realisation',ecole:'varka',type,reference,preuve:'Témoin et compte rendu vérifiables'})
 const attest=(id:string)=>({id,operation:'escrime-examiner-realisation',choix:'attester',motif:'Réalisation vérifiée',independant:'oui'})
 const proof1=makeProof('Exercice I'),proof2=makeProof('Exercice II')
 await play(proof1);await play(proof1);await play(proof2)
 await assert.rejects(play({...proof1,id:randomUUID(),reference:'Éxercice I'}),/déjà été déposée/)
 await assert.rejects(play({...first,id:randomUUID(),piece1:proof1.id,piece2:proof2.id}),/non attestée/)
 await decide(attest(proof1.id));await decide(attest(proof2.id))
 await assert.rejects(play({...first,id:randomUUID()}),/exactement 2/)
 await assert.rejects(play({...first,id:randomUUID(),piece1:proof1.id,piece2:proof1.id}),/distinctes/)
 const companion={...first,id:randomUUID(),piece1:proof1.id,piece2:proof2.id}
 await play(companion);await decide(review(companion.id))
 assert.equal(await fencingRank(pool(),p.person,'varka'),1)
 const third=makeProof('Exercice III'),fourth=makeProof('Exercice IV'),fifth=makeProof('Exercice V'),transmission=makeProof('Transmission de savoir','transmission')
 for(const r of [third,fourth,fifth,transmission]){await play(r);await decide(attest(r.id))}
 await assert.rejects(play({...first,id:randomUUID(),piece1:proof1.id,piece2:third.id,piece3:transmission.id}),/déjà utilisée/)
 await assert.rejects(play({...first,id:randomUUID(),piece1:third.id,piece2:fourth.id,piece3:fifth.id}),/transmission/)
 const master={...first,id:randomUUID(),piece1:third.id,piece2:fourth.id,piece3:transmission.id}
 await play(master);await decide(review(master.id))
 assert.equal(await fencingRank(pool(),p.person,'varka'),2)
 assert.equal((await ownFencingRealizations(pool(),p.person)).filter(r=>r.used).length,5)
 // Un premier maître existe. La Régie ne peut pas évincer son avis.
 const qAdmission={...first,id:randomUUID()};await reply(qAdmission)
 assert.ok((await fencingReviewQueue(pool(),p)).grades.some(g=>g.id===qAdmission.id&&g.canReview))
 assert.equal((await fencingReviewQueue(pool(),outsider)).grades.length,0)
 await assert.rejects(decide(review(qAdmission.id)),/Avis réservé/)
 await assert.rejects(play({...review(qAdmission.id),independant:''}),/indépendance/)
 await play(review(qAdmission.id))
 assert.equal(await fencingRank(pool(),q.person,'varka'),0)
 async function advanceWithPeers(candidate:typeof p,peers:(typeof p)[],staffSupplement:boolean){
  const run=(f:Fields)=>transaction(db=>fencingAction(db,candidate,f))
  const examine=(peer:typeof p,f:Fields)=>transaction(db=>fencingAction(db,peer,f))
  const rankNow=await fencingRank(pool(),candidate.person,'varka')
  if(rankNow<0){const admission={...first,id:randomUUID()};await run(admission);await examine(peers[0],review(admission.id))}
  const pieces=[]
  for(let n=0;n<5;n++){
   const r=makeProof('Réalisation '+n,n===4?'transmission':'pratique');pieces.push(r.id);await run(r)
   await assert.rejects(decide(attest(r.id)),/Seul un maître/)
   await examine(peers[0],attest(r.id))
  }
  const c={...first,id:randomUUID(),piece1:pieces[0],piece2:pieces[1]}
  await run(c);await examine(peers[0],review(c.id));assert.equal(await fencingRank(pool(),candidate.person,'varka'),1)
  const m={...first,id:randomUUID(),piece1:pieces[2],piece2:pieces[3],piece3:pieces[4]}
  await run(m)
  await assert.rejects(decide(review(m.id)),/Avis réservé/)
  await examine(peers[0],review(m.id));await examine(peers[0],review(m.id))
  assert.equal(await fencingRank(pool(),candidate.person,'varka'),1)
  assert.equal((await gradeReviews(pool(),m.id)).length,1)
  if(staffSupplement)await decide(review(m.id))
  else{
   await assert.rejects(decide(review(m.id)),/Avis réservé/)
   await examine(peers[1],review(m.id))
  }
  assert.equal(await fencingRank(pool(),candidate.person,'varka'),2)
  assert.equal((await gradeReviews(pool(),m.id)).length,2)
 }
 await advanceWithPeers(q,[p],true)
 const thirdCandidate=await makeFixtureActor(amber,'Troisième candidat',['ESCRIME'])
 await advanceWithPeers(thirdCandidate,[p,q],false)

 await assert.rejects(play({...first,id:randomUUID(),operation:'escrime-fondation',nom:'Várka',credo:'Discipline'}),/existe déjà/)
 const foundation={...first,id:randomUUID(),operation:'escrime-fondation',nom:'École de recette',credo:'Discipline et consentement'}
 await play(foundation);await decide(review(foundation.id))
 assert.equal(await fencingRank(pool(),p.person,'fondation-'+foundation.id),3)
 assert.ok((await fencingSchoolList(pool())).some(s=>s.name===foundation.nom))
 const duel={id:randomUUID(),operation:'escrime-defi',destinataire:q.id,titre:'Un défi symbolique',conditions:'Consentement et témoin',format:'symbolique',accord:'oui'}
 // Le rang seul ne suffit pas ; la compétence et l'école doivent correspondre.
 await assert.rejects(play({...duel,id:randomUUID(),botte:'varka-1'}),/Bottes d’escrime/)
 await pool().query("UPDATE people SET skills=array_append(skills,'BOTTES_ESCRIME') WHERE id=ANY($1::uuid[])",[[p.person,q.person]])
 await assert.rejects(play({...duel,id:randomUUID(),botte:'capitaines-1'}),/grade reconnu/)
 const choice={...duel,id:randomUUID(),botte:'varka-1'}
 await play(choice);await play(choice)
 await assert.rejects(play({...choice,botte:'varka-2'}),/existe déjà/)
 await reply({id:choice.id,operation:'escrime-repondre',choix:'accepter',accord:'oui',botte:'varka-2'})
 await assert.rejects(reply({id:choice.id,operation:'escrime-repondre',choix:'accepter',accord:'oui',botte:'varka-1'}),/déjà scellé/)
 await decide({id:choice.id,operation:'escrime-autoriser-duel',source:'Rencontre validée',verifie:'oui'})
 const choiceResult={id:choice.id,operation:'escrime-constater-duel',source:'Constat arbitral',verifie:'oui',resultat:'nul'}
 await assert.rejects(decide(choiceResult),/Précisez si la botte/)
 const usage={...choiceResult,botte_proposant:'oui',botte_invite:'non'}
 await decide(usage);await decide(usage)
 await assert.rejects(decide({...usage,botte_invite:'oui'}),/déjà enregistré/)
 const saved=await one(pool(),'SELECT proposer_botte,invited_botte,proposer_botte_used,invited_botte_used FROM fencing_duels_v55 WHERE id=$1',[choice.id])
 assert.deepEqual(saved,{proposer_botte:'varka-1',invited_botte:'varka-2',proposer_botte_used:true,invited_botte_used:false})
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

test('Mises égales et mécénat volontaire : conservation de l’Aura, remboursement, confidentialité et clôture',async()=>{
 const p=await makeFixtureActor(amber,'Premier duelliste financé',['ESCRIME'])
 const q=await makeFixtureActor(opal,'Second duelliste financé',['ESCRIME'])
 const patron=await makeFixtureActor(amber,'Mécène')
 const staff=await makeFixtureActor(opal,'Arbitre indépendant');staff.elevated=true
 const outsider=await makeFixtureActor(amber,'Autre joueur')
 await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie'),($2,'régie')",[staff.id,patron.id])
 const play=(a:typeof p,f:Fields)=>transaction(db=>fencingAction(db,a,f))
 const decide=(f:Fields,a=staff)=>transaction(db=>fencingStaff(db,a,f))
 const base={operation:'escrime-defi',destinataire:q.id,titre:'Finale de recette',conditions:'Épreuve symbolique consentie',format:'symbolique',accord:'oui'}
 const balance=(a:typeof p)=>auraBalance(pool(),a,a.person)
 const assertBalance=async(a:typeof p,total:number,reserved:number)=>{
  assert.deepEqual(await balance(a),{total,reserved,available:total-reserved,closed:false})
 }
 const accept=(id:string)=>play(q,{id,operation:'escrime-repondre',choix:'accepter',accord:'oui'})
 const sponsor=(id:string)=>play(patron,{id,operation:'escrime-repondre-dotation',choix:'accepter',accord:'oui'})
 const authorize=(id:string)=>({id,operation:'escrime-autoriser-duel',source:'Rencontre validée',verifie:'oui'})
 const result=(id:string,resultat='proposant')=>({id,operation:'escrime-constater-duel',source:'Constat arbitral',verifie:'oui',resultat})
 await assert.rejects(play(p,{...base,id:randomUUID(),mise:'3'}),{code:'aura_inactive'})
 await pool().query("INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
 for(const a of [p,q,patron])await transaction(db=>awardAura(db,a.person,20,'escrime-test/'+a.person,'Dotation de recette'))
 await assert.rejects(play(p,{...base,id:randomUUID(),mise:'4'}),{code:'mise'})
 await assert.rejects(play(p,{...base,id:randomUUID(),mecene:q.id,dotation:'3'}),{code:'mécène'})
 const d={...base,id:randomUUID(),mise:'3',mecene:patron.id,dotation:'2'}
 await play(p,d);await assertBalance(p,20,0)
 assert.equal((await ownFencingPatronages(pool(),patron.person)).length,0)
 await accept(d.id);await accept(d.id)
 await assertBalance(p,20,3);await assertBalance(q,20,3);await assertBalance(patron,20,0)
 assert.equal((await ownFencingPatronages(pool(),patron.person)).length,1)
 assert.equal((await ownFencingPatronages(pool(),outsider.person)).length,0)
 await assert.rejects(decide(authorize(d.id)),{code:'mécène'})
 await assert.rejects(play(outsider,{id:d.id,operation:'escrime-repondre-dotation',choix:'accepter',accord:'oui'}),{code:'dossier'})
 await sponsor(d.id);await sponsor(d.id);await assertBalance(patron,20,2)
 await assert.rejects(decide(authorize(d.id),{...patron,elevated:true}),{code:'indépendance'})
 await decide(authorize(d.id));await decide(result(d.id));await decide(result(d.id))
 await assertBalance(p,25,0);await assertBalance(q,17,0);await assertBalance(patron,18,0)
 const journal=await one(pool(),"SELECT count(*)::int AS n FROM eco_operations WHERE id=$1",['aura/duel/'+d.id])
 assert.equal(journal?.n,1)
 await assert.rejects(decide(result(d.id,'invité')),/déjà enregistré/)
 const draw={...d,id:randomUUID()}
 await play(p,draw);await accept(draw.id);await sponsor(draw.id);await decide(authorize(draw.id));await decide(result(draw.id,'nul'))
 await assertBalance(p,25,0);await assertBalance(q,17,0);await assertBalance(patron,18,0)
 const withdrawn={...d,id:randomUUID()};await play(p,withdrawn);await accept(withdrawn.id);await sponsor(withdrawn.id)
 await play(q,{id:withdrawn.id,operation:'escrime-retirer-duel'})
 await assertBalance(p,25,0);await assertBalance(q,17,0);await assertBalance(patron,18,0)
 const refusal={...d,id:randomUUID()};await play(p,refusal);await accept(refusal.id)
 await play(patron,{id:refusal.id,operation:'escrime-repondre-dotation',choix:'refuser'})
 await assertBalance(p,25,0);await assertBalance(q,17,0)
 assert.equal((await one(pool(),'SELECT state FROM fencing_duels_v55 WHERE id=$1',[refusal.id]))?.state,'retiré')
 // The prize can be offered without any stake from the fighters.
 const prize={...d,id:randomUUID(),mise:'0',dotation:'3'};await play(p,prize);await accept(prize.id);await sponsor(prize.id)
 await assertBalance(p,25,0);await assertBalance(q,17,0);await assertBalance(patron,18,3)
 await decide(authorize(prize.id));await decide(result(prize.id,'invité'))
 await assertBalance(q,20,0);await assertBalance(patron,15,0)
 // A failed acceptance rolls back the proposer's reservation as well.
 await transaction(db=>transferAura(db,q,q.person,p.person,19,randomUUID()))
 const poor={...base,id:randomUUID(),mise:'3'};await play(p,poor)
 await assert.rejects(accept(poor.id),{code:'aura_insuffisante'})
 await assertBalance(p,44,0);await assertBalance(q,1,0)
 assert.equal((await one(pool(),'SELECT state FROM fencing_duels_v55 WHERE id=$1',[poor.id]))?.state,'proposé')
 const end={...d,id:randomUUID(),mise:'1'};await play(p,end);await accept(end.id);await sponsor(end.id)
 await decide(authorize(end.id))
 const death=await transaction(db=>requestDeath(db,patron,patron.person,'Fin du personnage','oui'))
 await transaction(db=>decideDeath(db,staff,death,'recognized','Décès reconnu en recette'))
 await assertBalance(p,44,0);await assertBalance(q,1,0)
 assert.equal((await one(pool(),'SELECT state FROM fencing_duels_v55 WHERE id=$1',[end.id]))?.state,'retiré')
 assert.equal((await one(pool(),"SELECT count(*)::int AS n FROM aura_reservations WHERE reference LIKE $1 AND state='reserved'",['escrime/%']))?.n,0)
 await checkBooks(pool(),1)
})
