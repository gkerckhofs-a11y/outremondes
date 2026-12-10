import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { before, after, test } from 'node:test'
import pg from 'pg'
import { createElement } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { ReplacementRecords } from '../ui/collective-replacements'
import { publicWorlds } from '../lib/atlas'
import { publicDiscoveryNotices } from '../lib/collective-discoveries'
import { profile } from '../lib/professional'
import { restore, snapshot } from '../lib/backup'
import { pool, transaction, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { collectiveAction, collectiveProjects } from '../lib/collective-expeditions'
import { auraBalance, awardAura } from '../lib/aura'
import { available, personalAccount, post } from '../lib/economy-ledger'
import { authorizeCollectiveMission, collectiveRendezvous } from '../lib/collective-missions'
import { a0, a1 } from './campagne-terrestre'
import { greffe, play, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'
let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof professionFixture>>
const id=randomUUID()
before(async()=>{cluster=await startCluster();Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'});await migrate();f=await professionFixture()})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
const act=(a:{id:string;elevated:boolean},fields:Fields)=>transaction(db=>collectiveAction(db,a,{id,...fields}))
test('Préparation fermée par défaut, réservée à l’Explorateur et à une piste autorisée',async()=>{
  const fields={operation:'collectif-créer',cycle:'1',titre:'Les échos de recette',piste:f.lead}
  await assert.rejects(act(f.cartographer,fields),{code:'collectif_fermé'})
  process.env.OUTRECIEL_V51_COLLECTIVE='1'
  await assert.rejects(act(f.scholar,fields),{code:'métier'})
  await act(f.cartographer,fields);await act(f.cartographer,fields)
  assert.equal((await collectiveProjects(pool(),f.cartographer)).length,1)
  assert.deepEqual(await collectiveProjects(pool(),f.other),[])
})
test('Invitation personnelle, consentement et relève vérifiés à chaque version sans frais',async()=>{
  const before=await pool().query('SELECT count(*)::int n FROM eco_moves')
  await act(f.cartographer,{operation:'collectif-inviter',version:'0',personne:f.scholar.person,role:'Analyse du signal'})
  await assert.rejects(act(f.other,{operation:'collectif-répondre',version:'1',choix:'accepté'}),{code:'collectif_accès'})
  await assert.rejects(act(f.scholar,{operation:'collectif-répondre',version:'0',choix:'accepté'}),{code:'version'})
  await act(f.scholar,{operation:'collectif-répondre',version:'1',choix:'accepté'})
  await assert.rejects(act(f.cartographer,{operation:'collectif-relève',version:'2',personne:f.scholar.person}),{code:'relève'})
  await pool().query("UPDATE people SET profession='EXPLORATEUR' WHERE id=$1",[f.scholar.person])
  await act(f.cartographer,{operation:'collectif-relève',version:'2',personne:f.scholar.person})
  assert.equal((await collectiveProjects(pool(),f.cartographer))[0].leader,f.cartographer.person)
  await act(f.scholar,{operation:'collectif-accepter-relève',version:'3'})
  await act(f.cartographer,{operation:'collectif-répondre',version:'4',choix:'retiré'})
  assert.deepEqual(await collectiveProjects(pool(),f.cartographer),[])
  await act(f.scholar,{operation:'collectif-annuler',version:'5'})
  assert.equal((await collectiveProjects(pool(),f.scholar))[0].state,'annulée')
  assert.deepEqual((await pool().query('SELECT count(*)::int n FROM eco_moves')).rows,before.rows)
  assert.equal((await pool().query('SELECT count(*)::int n FROM aura_reservations')).rows[0].n,0)
})
test('Le partage totalise 15 points et toute révision efface les accords antérieurs',async()=>{
  const project=randomUUID()
  const run=(a:typeof f.cartographer,fields:Fields)=>act(a,{id:project,...fields})
  await run(f.cartographer,{operation:'collectif-créer',cycle:'1',titre:'Deuxième voyage',piste:f.lead})
  await run(f.cartographer,{operation:'collectif-inviter',version:'0',personne:f.scholar.person,role:'Analyse'})
  await run(f.scholar,{operation:'collectif-répondre',version:'1',choix:'accepté'})
  const parts={['part_'+f.cartographer.person]:'8',['part_'+f.scholar.person]:'7'}
  await assert.rejects(run(f.cartographer,{operation:'collectif-partage',version:'2',...parts,['part_'+f.scholar.person]:'8'}),{code:'partage'})
  await run(f.cartographer,{operation:'collectif-partage',version:'2',...parts})
  await run(f.scholar,{operation:'collectif-signer-partage',version:'3',accord:'oui'})
  await run(f.cartographer,{operation:'collectif-partage',version:'4',...parts})
  assert.equal((await pool().query('SELECT count(*)::int n FROM collective_reward_shares_v51 WHERE signed_at IS NOT NULL')).rows[0].n,0)
  await run(f.scholar,{operation:'collectif-répondre',version:'5',choix:'retiré'})
  assert.equal((await pool().query('SELECT count(*)::int n FROM collective_reward_shares_v51 WHERE expedition=$1',[project])).rows[0].n,0)
})
test('Budget plafonné, contribution privée idempotente et annulation sans perte ni double restitution',async()=>{
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(db=>awardAura(db,f.cartographer.person,10,'recette-collectif','Dotation de recette'))
  const project=randomUUID(), credit=randomUUID(), influence=randomUUID()
  const run=(fields:Fields)=>act(f.cartographer,{id:project,...fields})
  await run({operation:'collectif-créer',cycle:'1',titre:'Voyage financé',piste:f.lead})
  const initial=await available(pool(),personalAccount(f.cartographer.person),'C')
  const funds={operation:'collectif-financer',cycle:'1',accord:'oui',ressource:'C',quantite:'3',compte:'personnel',contribution:credit}
  await run({...funds,version:'0'})
  await run({...funds,version:'1'})
  assert.equal(await available(pool(),personalAccount(f.cartographer.person),'C'),initial-3)
  await assert.rejects(run({...funds,version:'2',contribution:randomUUID(),quantite:'4'}),{code:'budget'})
  await run({operation:'collectif-financer',cycle:'1',accord:'oui',ressource:'I',quantite:'8',compte:'maison',contribution:influence,version:'2'})
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))?.available,2)
  await run({operation:'collectif-annuler',version:'3'})
  assert.equal(await available(pool(),personalAccount(f.cartographer.person),'C'),initial)
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))?.available,10)
  await assert.rejects(run({operation:'collectif-annuler',version:'4'}),{code:'version'})
  assert.equal(await available(pool(),personalAccount(f.cartographer.person),'C'),initial)
})
test('Un rendez-vous public ouvre le parcours civil au membre attendu', async()=>{
  const project=randomUUID()
  const [known]=await publicWorlds(pool())
  assert.ok(known)
  await act(f.cartographer,{id:project,operation:'collectif-créer',cycle:'1',titre:'Ralliement de recette',piste:f.lead})
  await transaction(db=>authorizeCollectiveMission(db,f.staff,{id:project,monde:known.id,source:'Point de rendez-vous'}))
  assert.equal((await collectiveRendezvous(pool(),project,f.cartographer.person))?.travelHref,null)
  await pool().query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(1,'voyages','{}') ON CONFLICT DO NOTHING")
  const rendezvous=await collectiveRendezvous(pool(),project,f.cartographer.person)
  assert.equal(rendezvous?.travelHref,'/jeu/voyages?destination='+encodeURIComponent(known.id))
})
test('Mission locale avec départ signé, pause, remplacement consenti et retour partiel',async()=>{
  const project=randomUUID(),owner=personalAccount(f.cartographer.person)
  const run=async(a:typeof f.cartographer,fields:Fields)=>{
    const e=(await pool().query('SELECT revision FROM collective_expeditions_v51 WHERE id=$1',[project])).rows[0]
    return act(a,{id:project,cycle:'1',version:String(e?.revision??0),...fields})
  }
  await transaction(db=>post(db,{id:'recette/collectif-stocks',cycle:1,kind:'recette',label:'Réserves de test',detail:{}},[
    {asset:'C',units:6,from:'source:recette',to:owner},{asset:'V',units:3,from:'source:recette',to:owner,fief:a0},{asset:'A',units:3,from:'source:recette',to:owner,fief:a0}]))
  for(const person of [f.cartographer.person,f.scholar.person]) await pool().query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2) ON CONFLICT(person) DO UPDATE SET world=$2',[person,a0])
  await run(f.cartographer,{operation:'collectif-créer',titre:'Mission locale',piste:f.lead})
  await run(f.cartographer,{operation:'collectif-inviter',personne:f.scholar.person,role:'Analyse'})
  await run(f.scholar,{operation:'collectif-répondre',choix:'accepté'})
  const scene={id:project,monde:a0,source:'Mission locale de recette',choix_1_a:'Relever la galerie',
    issue_1_a:'La galerie descend vers une station.',choix_1_b:'Étudier la balise',issue_1_b:'La balise porte la marque du cartographe.'}
  await assert.rejects(transaction(db=>authorizeCollectiveMission(db,f.staff,{...scene,issue_1_b:''})),{code:'scène'})
  await transaction(db=>authorizeCollectiveMission(db,f.staff,scene))

  assert.equal(await collectiveRendezvous(pool(),project,f.other.person),null)
  await pool().query('UPDATE civil_locations SET world=$2 WHERE person=$1',[f.scholar.person,a1])
  const awaiting=await collectiveRendezvous(pool(),project,f.cartographer.person)
  assert.equal(awaiting?.members.find(member=>member.person===f.scholar.person)?.status,'Attendu')
  assert.equal(awaiting?.members.find(member=>member.person===f.cartographer.person)?.status,'Sur place')
  assert.doesNotMatch(JSON.stringify(awaiting),new RegExp(a1))
  assert.equal(awaiting?.travelHref,null)
  const journey=randomUUID()
  await pool().query(`INSERT INTO civil_journeys(id,person,origin,destination,route,fare,minutes,payer_choice,payer,
    quote_cycle,quote_expires_at,state,departure_cycle,departed_at,arrives_at)
    VALUES($1,$2,$3,$4,ARRAY['recette'],1,1,'personnel',$5,1,now()+interval '1 hour','en cours',1,now(),now()+interval '1 minute')`,
    [journey,f.scholar.person,a1,a0,personalAccount(f.scholar.person)])
  const underway=await collectiveRendezvous(pool(),project,f.cartographer.person)
  assert.equal(underway?.members.find(member=>member.person===f.scholar.person)?.status,'En route vers le rendez-vous')
  await pool().query("UPDATE civil_journeys SET state='arrivé',settled_at=now() WHERE id=$1",[journey])
  await pool().query('UPDATE civil_locations SET world=$2 WHERE person=$1',[f.scholar.person,a0])

  for(const [ressource,quantite] of [['C','6'],['V','3'],['A','3'],['I','8']]) await run(f.cartographer,{operation:'collectif-financer',ressource,quantite,accord:'oui',contribution:randomUUID(),compte:'personnel',depot:a0})
  await assert.rejects(run(f.cartographer,{operation:'collectif-départ',accord:'oui'}),{code:'partage'})
  await run(f.cartographer,{operation:'collectif-partage',['part_'+f.cartographer.person]:'8',['part_'+f.scholar.person]:'7'})
  for(const who of [f.cartographer,f.scholar])await run(who,{operation:'collectif-signer-partage',accord:'oui'})
  const auraBefore=(await auraBalance(pool(),f.cartographer,f.cartographer.person))!.total
  await run(f.cartographer,{operation:'collectif-départ',accord:'oui'})
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))!.total,auraBefore-8)
  await assert.rejects(run(f.cartographer,{operation:'collectif-confirmer-phase'}),{code:'compétences'})
  await run(f.cartographer,{operation:'collectif-contribuer-phase',competence:'CARTOGRAPHIE'})
  await run(f.scholar,{operation:'collectif-contribuer-phase',competence:'RECHERCHE'})
  const preserved=async()=>({
    funds:(await pool().query('SELECT id,units,spent,state FROM collective_funding_v51 WHERE expedition=$1 ORDER BY id',[project])).rows,
    contributions:(await pool().query('SELECT phase,person,skill FROM collective_contributions_v51 WHERE expedition=$1 ORDER BY person',[project])).rows,
    shares:(await pool().query('SELECT person,points,signed_at FROM collective_reward_shares_v51 WHERE expedition=$1 ORDER BY person',[project])).rows,
    phase:(await pool().query('SELECT phase FROM collective_expeditions_v51 WHERE id=$1',[project])).rows,
    logs:(await pool().query('SELECT phase,result FROM collective_log_v51 WHERE expedition=$1 ORDER BY phase',[project])).rows,
    aura:await auraBalance(pool(),f.cartographer,f.cartographer.person),
  })
  const beforePause=await preserved()
  await assert.rejects(run(f.other,{operation:'collectif-pause'}),{code:'collectif_accès'})
  // The cycle input is deliberately invalid: availability is not an economic order.
  await run(f.scholar,{operation:'collectif-pause',cycle:'0'})
  await assert.rejects(run(f.cartographer,{operation:'collectif-confirmer-phase'}),{code:'pause'})
  await assert.rejects(run(f.cartographer,{operation:'collectif-contribuer-phase',competence:'CARTOGRAPHIE'}),{code:'pause'})
  await assert.rejects(run(f.cartographer,{operation:'collectif-prêt',personne:f.scholar.person}),{code:'pause'})
  await run(f.cartographer,{operation:'collectif-pause'})
  await run(f.scholar,{operation:'collectif-prêt',cycle:'0'})
  await assert.rejects(run(f.cartographer,{operation:'collectif-confirmer-phase'}),{code:'pause'})
  await run(f.cartographer,{operation:'collectif-prêt'})
  await assert.rejects(run(f.cartographer,{operation:'collectif-prêt'}),{code:'pause'})
  assert.deepEqual(await preserved(),beforePause)
  assert.equal((await pool().query('SELECT count(*)::int n FROM collective_pauses_v51 WHERE expedition=$1 AND NOT active AND resumed_at IS NOT NULL',[project])).rows[0].n,2)
  const revision=(await pool().query('SELECT revision FROM collective_expeditions_v51 WHERE id=$1',[project])).rows[0].revision
  await assert.rejects(run(f.cartographer,{operation:'collectif-confirmer-phase'}),{code:'scène'})
  await run(f.cartographer,{operation:'collectif-confirmer-phase',choix:'b'})
  await assert.rejects(run(f.cartographer,{operation:'collectif-confirmer-phase',choix:'a',version:String(revision)}),{code:'version'})
  assert.deepEqual((await pool().query('SELECT choice_label,result FROM collective_log_v51 WHERE expedition=$1 AND phase=1',[project])).rows,
    [{choice_label:'Étudier la balise',result:'La balise porte la marque du cartographe.'}])

  await run(f.scholar,{operation:'collectif-pause'})
  const replacementAction = async (actor: typeof f.cartographer, operation: string, fields: Fields = {}) => {
    const {revision}=(await pool().query('SELECT revision FROM collective_expeditions_v51 WHERE id=$1',[project])).rows[0]
    return play(actor,{id:project,operation,version:String(revision),...fields})
  }
  const offer = {
    sortant:f.scholar.person, volontaire:f.peer.person,
    ['part_'+f.cartographer.person]:'8', ['part_'+f.scholar.person]:'3', part_volontaire:'4',
  }
  const propose = async () => {
    await replacementAction(f.cartographer,'collectif-proposer-remplacement',offer)
    return (await pool().query("SELECT id FROM collective_replacements_v51 WHERE expedition=$1 AND state='proposé'",[project])).rows[0].id
  }
  await assert.rejects(replacementAction(f.cartographer,'collectif-proposer-remplacement',
    {...offer,volontaire:f.artist.person}),{code:'compétences'})
  const refused = await propose()
  await assert.rejects(replacementAction(f.other,'collectif-signer-remplacement',{replacement:refused,accord:'oui'}),{code:'collectif_accès'})
  await assert.rejects(run(f.peer,{operation:'collectif-contribuer-phase',competence:'RECHERCHE'}),{code:'collectif_accès'})
  await replacementAction(f.peer,'collectif-refuser-remplacement',{replacement:refused})
  const replacement = await propose()
  const records = async (person: string) => {
    const p = (await profile(pool(),person))!
    const html = await new Response(await renderToReadableStream(createElement(ReplacementRecords,{p}))).text()
    return html.replaceAll('<!-- -->','')
  }
  const invitation = await records(f.peer.person)
  assert.match(invitation, /Signer le remplacement/)
  assert.match(invitation, new RegExp(replacement))
  assert.doesNotMatch(invitation, /Rapport de la phase/)
  assert.doesNotMatch(await records(f.other.person), /Mission locale|Pour cette mission, l’équipage/)
  await assert.rejects(replacementAction(f.peer,'collectif-signer-remplacement',{replacement:refused,accord:'oui'}),{code:'collectif_accès'})
  await replacementAction(f.peer,'collectif-signer-remplacement',{replacement,accord:'oui'})
  await replacementAction(f.cartographer,'collectif-signer-remplacement',{replacement,accord:'oui'})
  await assert.rejects(replacementAction(f.cartographer,'collectif-appliquer-remplacement',{replacement}),{code:'partage'})
  await replacementAction(f.scholar,'collectif-signer-remplacement',{replacement,accord:'oui'})
  await assert.rejects(replacementAction(f.cartographer,'collectif-appliquer-remplacement',{replacement}),{code:'présence'})
  await pool().query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2)',[f.peer.person,a0])
  await run(f.cartographer,{operation:'collectif-pause'})
  const {shares: previousShares,...beforeReplacement}=await preserved()
  assert.equal(previousShares.find(share=>share.person===f.scholar.person)?.points,7)
  await replacementAction(f.cartographer,'collectif-appliquer-remplacement',{replacement})
  const {shares: updatedShares,...afterReplacement}=await preserved()
  assert.deepEqual(afterReplacement,beforeReplacement)
  assert.equal(updatedShares.find(share=>share.person===f.scholar.person)?.points,3)
  assert.equal(updatedShares.find(share=>share.person===f.peer.person)?.points,4)
  assert.ok(updatedShares.every(share=>share.signed_at))
  assert.equal((await pool().query('SELECT report_through FROM collective_replacements_v51 WHERE id=$1',[replacement])).rows[0].report_through,1)
  await assert.rejects(run(f.scholar,{operation:'collectif-contribuer-phase',competence:'RECHERCHE'}),{code:'collectif_accès'})
  await assert.rejects(run(f.peer,{operation:'collectif-contribuer-phase',competence:'RECHERCHE'}),{code:'pause'})
  await run(f.cartographer,{operation:'collectif-prêt'})
  await run(f.peer,{operation:'collectif-contribuer-phase',competence:'RECHERCHE'})
  await run(f.cartographer,{operation:'collectif-contribuer-phase',competence:'CARTOGRAPHIE'})
  await run(f.cartographer,{operation:'collectif-confirmer-phase'})
  const departure = await records(f.scholar.person)
  assert.match(departure, /Rapport de la phase 1/)
  assert.doesNotMatch(departure, /Rapport de la phase 2/)

  await run(f.cartographer,{operation:'collectif-pause'})
  const succession = {
    sortant:f.cartographer.person, volontaire:f.examiner.person, part_volontaire:'4',
    ['part_'+f.cartographer.person]:'4', ['part_'+f.peer.person]:'4',
  }
  await assert.rejects(replacementAction(f.cartographer,'collectif-proposer-remplacement',succession),{code:'compétences'})
  await pool().query("UPDATE people SET profession='EXPLORATEUR',skills=array_append(skills,'CARTOGRAPHIE') WHERE id=$1",[f.examiner.person])
  await pool().query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2)',[f.examiner.person,a0])
  await replacementAction(f.cartographer,'collectif-proposer-remplacement',succession)
  const handover = (await pool().query("SELECT id FROM collective_replacements_v51 WHERE expedition=$1 AND state='proposé'",[project])).rows[0].id
  for (const actor of [f.cartographer,f.peer,f.examiner]) {
    await replacementAction(actor,'collectif-signer-remplacement',{replacement:handover,accord:'oui'})
  }
  await replacementAction(f.cartographer,'collectif-appliquer-remplacement',{replacement:handover})
  assert.equal((await collectiveProjects(pool(),f.examiner))[0].leader,f.examiner.person)
  const finalShares=(await pool().query('SELECT person,points FROM collective_reward_shares_v51 WHERE expedition=$1',[project])).rows
  assert.equal(finalShares.find(share=>share.person===f.scholar.person)?.points,3)
  assert.equal(finalShares.reduce((total,share)=>total+share.points,0),15)
  await run(f.peer,{operation:'collectif-pause'})
  await run(f.examiner,{operation:'collectif-retour'})
  await assert.rejects(run(f.peer,{operation:'collectif-prêt'}),{code:'mission'})
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))!.total,auraBefore-8)
  assert.equal((await pool().query('SELECT count(*)::int n FROM collective_log_v51 WHERE expedition=$1',[project])).rows[0].n,2)
  const materials=(await pool().query("SELECT asset,sum(spent)::int spent FROM collective_funding_v51 WHERE expedition=$1 GROUP BY asset ORDER BY asset",[project])).rows
  assert.deepEqual(materials,[{asset:'A',spent:2},{asset:'C',spent:4},{asset:'I',spent:8},{asset:'V',spent:2}])
})
test('Première découverte reconnue une fois, notice publique seulement sur demande, dossier privé', async () => {
  const project = randomUUID()
  const run = async (actor: typeof f.cartographer, operation: string, fields: Fields = {}) => {
    const current=(await pool().query('SELECT revision FROM collective_expeditions_v51 WHERE id=$1',[project])).rows[0]
    return play(actor,{id:project,operation,cycle:'1',version:String(current?.revision??0),...fields})
  }
  const owner=personalAccount(f.cartographer.person)
  await pool().query("INSERT INTO fiefs(id,name,system_name) VALUES('recette-signal','Iris-B','Hors du registre')")
  await pool().query("INSERT INTO atlas_visibility_v51(fief) VALUES($1) ON CONFLICT DO NOTHING",[a0])
  await pool().query('UPDATE atlas_visibility_settings_v51 SET enabled=true')
  await transaction(async db=>{
    await awardAura(db,f.cartographer.person,8,'recette-découverte','Dotation de recette')
    await post(db,{id:'recette/découverte-stocks',cycle:1,kind:'recette',label:'Dotation de recette',detail:{}},[
      {asset:'C',units:6,from:'source:recette',to:owner},
      {asset:'V',units:3,from:'source:recette',to:owner,fief:a0},
      {asset:'A',units:3,from:'source:recette',to:owner,fief:a0},
    ])
  })
  await run(f.cartographer,'collectif-créer',{titre:'Découverte de recette',piste:f.lead})
  await run(f.cartographer,'collectif-inviter',{personne:f.scholar.person,role:'Analyse'})
  await run(f.scholar,'collectif-répondre',{choix:'accepté'})
  await greffe(f.staff,{id:project,operation:'collectif-autoriser-mission',monde:a0,source:'Mission de recette',
    cible:'recette-signal',type_decouverte:'système',dossier:'Rapport confidentiel',notice:'Notice publique approuvée'})
  const decision={id:project,operation:'collectif-reconnaître-découverte',sciences:'Relevé relu',passeurs:'Accès vérifié'}
  await assert.rejects(greffe(f.staff,decision),{code:'découverte'})
  await run(f.cartographer,'collectif-partage',{['part_'+f.cartographer.person]:'8',['part_'+f.scholar.person]:'7'})
  for (const actor of [f.cartographer,f.scholar]) await run(actor,'collectif-signer-partage',{accord:'oui'})
  for (const [ressource,quantite] of [['C','6'],['V','3'],['A','3'],['I','8']]) {
    await run(f.cartographer,'collectif-financer',{ressource,quantite,accord:'oui',contribution:randomUUID(),compte:'personnel',depot:a0})
  }
  await run(f.cartographer,'collectif-départ',{accord:'oui'})
  for (let phase=1;phase<=3;phase++) {
    await run(f.cartographer,'collectif-contribuer-phase',{competence:'CARTOGRAPHIE'})
    await run(f.scholar,'collectif-contribuer-phase',{competence:'RECHERCHE'})
    await run(f.cartographer,'collectif-confirmer-phase')
  }
  const leaderBefore=(await auraBalance(pool(),f.cartographer,f.cartographer.person))!.total
  const memberBefore=(await auraBalance(pool(),f.scholar,f.scholar.person))!.total
  await greffe(f.staff,decision)
  await assert.rejects(greffe(f.staff,decision),{code:'découverte'})
  assert.equal((await auraBalance(pool(),f.cartographer,f.cartographer.person))!.total,leaderBefore+8)
  assert.equal((await auraBalance(pool(),f.scholar,f.scholar.person))!.total,memberBefore+7)
  assert.deepEqual(await publicDiscoveryNotices(pool()),[])
  const publish={id:project,operation:'collectif-publier-découverte'}
  await assert.rejects(greffe(f.staff,publish),{code:'découverte'})
  await assert.rejects(run(f.scholar,'collectif-demander-publication',{accord:'oui'}),{code:'mandat'})
  await run(f.cartographer,'collectif-demander-publication',{accord:'oui'})
  assert.deepEqual(await publicDiscoveryNotices(pool()),[])
  assert.deepEqual(await publicWorlds(pool(),'recette-signal'),[])
  await greffe(f.staff,publish)
  assert.deepEqual(await publicDiscoveryNotices(pool()),[{
    expedition:project,world:'recette-signal',name:'Iris-B',system_name:'Hors du registre',public_notice:'Notice publique approuvée',
  }])
  const [world] = await publicWorlds(pool(),'recette-signal')
  assert.equal(world.record.geography,'Notice publique approuvée')
  assert.equal(world.holder,null)
  assert.equal(world.recruiting,null)
})
test('Première planète d’un système connu · partage de 3 signé avant départ et prime versée une seule fois', async()=>{
  const project=randomUUID(), world='recette-premiere-planete', owner=personalAccount(f.cartographer.person)
  const run=async(actor:typeof f.cartographer,operation:string,fields:Fields={})=>{
    const current=(await pool().query('SELECT revision FROM collective_expeditions_v51 WHERE id=$1',[project])).rows[0]
    return play(actor,{id:project,operation,cycle:'1',version:String(current?.revision??0),...fields})
  }
  await pool().query(`INSERT INTO fiefs(id,name,system_name) SELECT $1,'Aube du Levant',system_name FROM fiefs WHERE id=$2`,[world,a0])
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code='premiere-planete'")
  await transaction(async db=>{
    await awardAura(db,f.cartographer.person,8,'recette/premiere-planete','Dotation de recette')
    await post(db,{id:'recette/premiere-planete-stocks',cycle:1,kind:'recette',label:'Dotation de recette',detail:{}},[
      {asset:'C',units:6,from:'source:recette',to:owner},
      {asset:'V',units:3,from:'source:recette',to:owner,fief:a0},
      {asset:'A',units:3,from:'source:recette',to:owner,fief:a0},
    ])
  })
  for(const person of [f.cartographer.person,f.scholar.person])
    await pool().query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2) ON CONFLICT(person) DO UPDATE SET world=$2',[person,a0])
  await run(f.cartographer,'collectif-créer',{titre:'Première planète de recette',piste:f.lead})
  await run(f.cartographer,'collectif-inviter',{personne:f.scholar.person,role:'Analyse'})
  await run(f.scholar,'collectif-répondre',{choix:'accepté'})
  const previous={['part_'+f.cartographer.person]:'8',['part_'+f.scholar.person]:'7'}
  await run(f.cartographer,'collectif-partage',previous)
  for(const actor of [f.cartographer,f.scholar]) await run(actor,'collectif-signer-partage',{accord:'oui'})
  const dossier={id:project,operation:'collectif-autoriser-mission',monde:a0,source:'Mission planétaire de recette',
    cible:world,dossier:'Cartographie confidentielle',notice:'Une nouvelle planète est reconnue.'}
  await assert.rejects(greffe(f.staff,{...dossier,type_decouverte:'système'}),{code:'découverte'})
  await greffe(f.staff,{...dossier,type_decouverte:'monde'})
  assert.equal((await pool().query('SELECT reward_points FROM collective_discoveries_v51 WHERE expedition=$1',[project])).rows[0].reward_points,3)
  assert.equal((await pool().query('SELECT count(*)::int AS n FROM collective_reward_shares_v51 WHERE expedition=$1',[project])).rows[0].n,0)
  await assert.rejects(run(f.cartographer,'collectif-partage',previous),{code:'partage'})
  await run(f.cartographer,'collectif-partage',{['part_'+f.cartographer.person]:'2',['part_'+f.scholar.person]:'1'})
  await run(f.cartographer,'collectif-signer-partage',{accord:'oui'})
  await assert.rejects(run(f.cartographer,'collectif-départ',{accord:'oui'}),{code:'partage'})
  await run(f.scholar,'collectif-signer-partage',{accord:'oui'})
  for(const [ressource,quantite] of [['C','6'],['V','3'],['A','3'],['I','8']])
    await run(f.cartographer,'collectif-financer',{ressource,quantite,accord:'oui',contribution:randomUUID(),compte:'personnel',depot:a0})
  await run(f.cartographer,'collectif-départ',{accord:'oui'})
  const decision={id:project,operation:'collectif-reconnaître-découverte',sciences:'Relu et reconnu',passeurs:'Coordonnées vérifiées'}
  await assert.rejects(greffe(f.staff,decision),{code:'découverte'})
  for(let phase=1;phase<=3;phase++){
    await run(f.cartographer,'collectif-contribuer-phase',{competence:'CARTOGRAPHIE'})
    await run(f.scholar,'collectif-contribuer-phase',{competence:'RECHERCHE'})
    await run(f.cartographer,'collectif-confirmer-phase')
  }
  const wallet = (p: typeof f.cartographer) => auraBalance(pool(),p,p.person)
  const before=await Promise.all([wallet(f.cartographer),wallet(f.scholar)])
  await greffe(f.staff,decision)
  await assert.rejects(greffe(f.staff,decision),{code:'découverte'})
  assert.equal((await wallet(f.cartographer))?.total,before[0]!.total+2)
  assert.equal((await wallet(f.scholar))?.total,before[1]!.total+1)
  assert.equal((await pool().query("SELECT coalesce(sum((detail->>'units')::int),0)::int AS n FROM eco_operations WHERE id LIKE $1", ['aura/attribution/découverte/'+project+'/%'])).rows[0].n,3)
  assert.deepEqual(await publicWorlds(pool(),world),[])
  await run(f.cartographer,'collectif-demander-publication',{accord:'oui'})
  await greffe(f.staff,{id:project,operation:'collectif-publier-découverte'})
  assert.equal((await publicWorlds(pool(),world))[0].id,world)
  assert.equal((await wallet(f.cartographer))?.total,before[0]!.total+2)
})
test('Passage et objet reconnus ensemble · le registre verse seulement les 5 points du passage',async()=>{
  const project=randomUUID(), owner=personalAccount(f.cartographer.person)
  const run=async(actor:typeof f.cartographer,operation:string,fields:Fields={})=>{
    const current=(await pool().query('SELECT revision FROM collective_expeditions_v51 WHERE id=$1',[project])).rows[0]
    return play(actor,{id:project,operation,cycle:'1',version:String(current?.revision??0),...fields})
  }
  await transaction(async db=>{
    await awardAura(db,f.cartographer.person,8,'recette/passage','Dotation de recette')
    await post(db,{id:'recette/passage-stocks',cycle:1,kind:'recette',label:'Dotation de recette',detail:{}},[
      {asset:'C',units:6,from:'source:recette',to:owner},
      {asset:'V',units:3,from:'source:recette',to:owner,fief:a0},
      {asset:'A',units:3,from:'source:recette',to:owner,fief:a0},
    ])
  })
  await run(f.cartographer,'collectif-créer',{titre:'Passage et relique',piste:f.lead})
  await run(f.cartographer,'collectif-inviter',{personne:f.scholar.person,role:'Analyse'})
  await run(f.scholar,'collectif-répondre',{choix:'accepté'})
  const dossier={id:project,operation:'collectif-autoriser-mission',monde:a0,source:'Mission de recette',
    passage_a:a0,passage_b:a1,passage_dossier:'Un couloir reliant les deux lieux.',
    objet_reference:'INVENTAIRE 42',objet_dossier:'Un instrument exceptionnel décrit par le rapport.'}
  await assert.rejects(greffe(f.staff,dossier),{code:'aura-barème'})
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code IN ('premier-passage','premier-objet-remarquable')")
  await greffe(f.staff,dossier)
  await run(f.cartographer,'collectif-partage',{['part_'+f.cartographer.person]:'3',['part_'+f.scholar.person]:'2'})
  for(const actor of [f.cartographer,f.scholar]) await run(actor,'collectif-signer-partage',{accord:'oui'})
  for(const [ressource,quantite] of [['C','6'],['V','3'],['A','3'],['I','8']])
    await run(f.cartographer,'collectif-financer',{ressource,quantite,accord:'oui',contribution:randomUUID(),compte:'personnel',depot:a0})
  await run(f.cartographer,'collectif-départ',{accord:'oui'})
  for(let phase=1;phase<=3;phase++){
    await run(f.cartographer,'collectif-contribuer-phase',{competence:'CARTOGRAPHIE'})
    await run(f.scholar,'collectif-contribuer-phase',{competence:'RECHERCHE'})
    await run(f.cartographer,'collectif-confirmer-phase')
  }
  const wallet = (p: typeof f.cartographer) => auraBalance(pool(),p,p.person)
  const before=await Promise.all([wallet(f.cartographer),wallet(f.scholar)])
  const decision={id:project,operation:'collectif-reconnaître-découverte',reconnaitre_passage:'oui',reconnaitre_objet:'oui',
    preuve_passage:'Rapport des Passeurs n° 4',preuve_objet:'Inventaire attesté par les Archivistes',institution_objet:'archivistes'}
  await assert.rejects(greffe(f.staff,decision),{code:'découverte'})
  await greffe(f.staff,{...decision,trajet_reproductible:'oui'})
  assert.equal((await wallet(f.cartographer))?.total,before[0]!.total+3)
  assert.equal((await wallet(f.scholar))?.total,before[1]!.total+2)
  assert.deepEqual((await pool().query('SELECT winning_kind,points FROM collective_discovery_resolutions_v51 WHERE expedition=$1',[project])).rows,
    [{winning_kind:'passage',points:5}])
  await assert.rejects(greffe(f.staff,{...decision,reconnaitre_passage:''}),{code:'découverte'})
  assert.ok(!(await publicDiscoveryNotices(pool())).some(notice=>notice.expedition===project))
})
test('Un passage déjà reconnu reste unique dans les deux sens et la prime de repli paie les parts signées',async()=>{
  const project=randomUUID()
  await pool().query(`INSERT INTO collective_expeditions_v51(id,leader,cycle,title,scenario)
    VALUES($1,$2,1,'Mission de repli',$3)`,[project,f.cartographer.person,f.lead])
  await greffe(f.staff,{id:project,operation:'collectif-autoriser-mission',monde:a0,source:'Dossier de repli',
    passage_a:a1,passage_b:a0,passage_dossier:'Même trajet dans l’autre sens.',
    objet_reference:'INVENTAIRE 43',objet_dossier:'Objet remarquable distinct.'})
  await pool().query(`INSERT INTO collective_reward_shares_v51(expedition,person,points,signed_at)
    VALUES($1,$2,3,now()),($1,$3,2,now())`,[project,f.cartographer.person,f.scholar.person])
  await pool().query("UPDATE collective_expeditions_v51 SET state='retour',phase=3 WHERE id=$1",[project])
  await pool().query("INSERT INTO collective_log_v51(expedition,phase,result) VALUES($1,3,'Rapport de clôture')",[project])
  const report={id:project,operation:'collectif-reconnaître-découverte',reconnaitre_passage:'oui',reconnaitre_objet:'oui',
    trajet_reproductible:'oui',preuve_passage:'Avis des Passeurs',preuve_objet:'Rapport des Sciences',institution_objet:'sciences'}
  await assert.rejects(greffe(f.staff,report),{code:'découverte'})
  await assert.rejects(greffe(f.staff,{...report,reconnaitre_passage:'',institution_objet:''}),{code:'découverte'})
  const wallet = (p: typeof f.cartographer) => auraBalance(pool(),p,p.person)
  const before=await Promise.all([wallet(f.cartographer),wallet(f.scholar)])
  await greffe(f.staff,{...report,reconnaitre_passage:''})
  assert.equal((await wallet(f.cartographer))?.total,before[0]!.total+1)
  assert.equal((await wallet(f.scholar))?.total,before[1]!.total+1)
  assert.deepEqual((await pool().query('SELECT winning_kind,points FROM collective_discovery_resolutions_v51 WHERE expedition=$1',[project])).rows,
    [{winning_kind:'objet',points:2}])
})
test('La restauration conserve équipage, accords, pauses, rapports et dépenses sans réexécution',async()=>{
  const copy=await snapshot(pool()), clusterCopy=await startCluster()
  const destination=new pg.Pool({connectionString:clusterCopy.url})
  try {
    await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
      await destination.query(await readFile('migrations/'+name,'utf8'))
      await destination.query('INSERT INTO migrations(name) VALUES($1)',[name])
    }
    await destination.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(destination,copy)
    const roundtrip=await snapshot(destination)
    for(const table of ['collective_expeditions_v51','collective_crew_v51','collective_reward_shares_v51',
      'collective_funding_v51','collective_missions_v51','collective_contributions_v51','collective_log_v51',
      'collective_pauses_v51','collective_replacements_v51','collective_replacement_shares_v51','collective_discoveries_v51','collective_additional_discoveries_v51','collective_discovery_resolutions_v51','collective_scene_choices_v51','aura_reservations','eco_operations','eco_moves']) {
      assert.ok(copy.data[table].length>0,table+' doit contenir un exemple réel de recette')
      assert.deepEqual(roundtrip.data[table],copy.data[table],table)
    }
  } finally {
    await closeTestPool(destination)
    await clusterCopy.stop()
  }
})
