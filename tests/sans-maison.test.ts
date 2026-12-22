import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {amber,landFixture,publishStep} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {one,pool,transaction} from '../lib/db'
import {saveSheet,getPerson} from '../lib/characters'
import {catalogue} from '../lib/catalogue'
import {member,activePlayer,politicalAction,missiveContacts} from '../lib/politics'
import {activeMember,authority,available,personalAccount,onDuty,post} from '../lib/economy-ledger'
import {application,apply,availability,proposeSeat} from '../lib/recruit'
import {socialAction} from '../lib/social'
import {channels,news} from '../lib/nexus-inbox'
import {professionalAction} from '../lib/professional-actions'
import {civilTravelAction,civilPresence,civilTravelDesk} from '../lib/civil-travel'
import {explorationDesk} from '../lib/exploration'
import {configureIndividualModule} from '../lib/individual-modules'
import {activeGuest,eventAccess} from '../lib/encounter-access'
import {claimMeetingSeal,requestMeetingSeal,meetingSealQueue,issueMeetingSeal} from '../lib/aura-meetings'
import {auraBalance} from '../lib/aura'
import {guideMarks,markGuide,welcomeMark} from '../lib/player-guide'
test('Sans Maison : activation unique, droits civils, salon modéré, recrutement sans nouvelle identité',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const {lord,other,staff}=await landFixture()
  await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='public'")
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[lord.id,amber])
  const account=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('sans@example.test','Sans','-','test',true) RETURNING id")
  const a={id:account!.id,elevated:false},job=catalogue.jobs[0]
  const profile={nom:'Sélène indépendante',origine:'Ronce',présentation:'Présentation visible',histoire:'Secret absolu',ambition:'Privée',métier:job.id,complément:job.options[0],rumeur1:'A',rumeur2:'B',rumeur3:'C',cercle1:'Régie',cercle2:'Maison',cercle3:'Régie'}
  const command=(operation:string,canal:string,extra:Record<string,string>={})=>({operation,canal,document:randomUUID(),titre:'Question',texte:'Comment rejoindre une Maison ?',...extra})
  await assert.rejects(transaction(t=>saveSheet(t,a,{revision:'1',choix:'soumettre'})),{code:'fiche_incomplète'})
  await assert.rejects(transaction(t=>politicalAction(t,a,command('message','sans-maison'))))
  await transaction(t=>saveSheet(t,a,{...profile,revision:'1',choix:'autosave'}))
  await transaction(t=>saveSheet(t,a,{revision:'2',choix:'soumettre'}))
  const p=await getPerson(db,a.id)
  assert.equal(p?.state,'actif');assert.equal(p?.house,null);assert.equal(p?.published,false)
  assert.ok(p?.active_at)
  assert.deepEqual(p?.skills,[...job.initial,job.options[0]])
  assert.ok(await activePlayer(db,a.id));assert.ok(!await member(db,a.id));assert.ok(!await activeMember(db,a.id))
  for(const repere of [welcomeMark,'identite','place'])await transaction(t=>markGuide(t,a,{repere,operation:'cocher',personnage:p.id}))
  assert.deepEqual(new Set(await guideMarks(db,a.id,p.id)),new Set([welcomeMark,'identite','place']))
  await assert.rejects(transaction(t=>markGuide(t,a,{repere:welcomeMark,operation:'cocher',personnage:lord.person})),{code:'guide'})
  assert.ok(!await one(db,'SELECT 1 FROM seats WHERE account=$1',[a.id]))
  assert.ok(await one(db,'SELECT 1 FROM civil_players WHERE id=$1',[p.id]))
  assert.ok(!await one(db,'SELECT 1 FROM pro_players WHERE id=$1',[p.id]))
  assert.equal((await authority(db,a,amber)).manage,false)
  await assert.rejects(transaction(t=>onDuty(t,a,true)))
  assert.equal((await onDuty(db,a,false)).owner,personalAccount(p.id))
  const credits=await available(db,personalAccount(p.id),'C')
  await assert.rejects(transaction(t=>saveSheet(t,a,{revision:'2',choix:'soumettre'})),{code:'revision_obsolète'})
  assert.equal((await one(db,"SELECT count(*)::int n FROM grants WHERE kind='personnage' AND beneficiary=$1",[p.id]))?.n,1)
  assert.ok(await civilTravelDesk(db,a))
  assert.ok(await explorationDesk(db,a))
  const message=command('message','sans-maison')
  await transaction(t=>politicalAction(t,a,message))
  const reply=command('message','sans-maison')
  await transaction(t=>politicalAction(t,lord,reply))
  assert.equal((await channels(db,a.id)).find(x=>x.topic==='forum/sans-maison')?.mode,'suivre')
  assert.ok((await news(db,a.id)).threads.some(x=>x.id===reply.document))
  assert.ok(!(await channels(db,a.id)).some(x=>x.topic.startsWith('conseil/')))
  await transaction(t=>socialAction(t,a,{operation:'signaler',id:reply.document,vue:'sans-maison',motif:'signalement de test'}))
  const report=await one(db,'SELECT id FROM social_reports WHERE message=$1',[reply.document])
  await transaction(t=>socialAction(t,staff,{operation:'modérer',id:report!.id,choix:'masquer',motif:'test'}))
  assert.equal((await one(db,'SELECT hidden FROM political_messages WHERE id=$1',[reply.document]))?.hidden,true)
  await assert.rejects(transaction(t=>politicalAction(t,a,command('message','conseil'))))
  await assert.rejects(transaction(t=>politicalAction(t,a,command('pétition','lettre'))))
  assert.ok((await missiveContacts(db,lord)).some(x=>x.account===a.id&&x.houseName==='Sans Maison'))
  await transaction(t=>politicalAction(t,lord,command('message','lettre',{destinataire:a.id})))
  await transaction(t=>politicalAction(t,a,command('message','lettre',{destinataire:lord.id})))
  await transaction(t=>socialAction(t,a,{operation:'bloquer',id:lord.id}))
  await assert.rejects(transaction(t=>politicalAction(t,lord,command('message','lettre',{destinataire:a.id}))))
  await transaction(t=>socialAction(t,a,{operation:'débloquer',id:lord.id}))
  const listing=randomUUID()
  await transaction(t=>professionalAction(t,a,{operation:'annonce',id:listing,competence:job.initial[0],type:'service',version:'0',description:'Service',disponibilite:'Disponible'}))
  await assert.rejects(transaction(t=>professionalAction(t,a,{operation:'collectif-créer'})))
  await assert.rejects(transaction(t=>proposeSeat(t,lord,{maison:amber,compte:a.id})))
  await transaction(t=>availability(t,a,{choix:'oui'}))
  assert.ok(await one(db,'SELECT 1 FROM recruitment_profiles WHERE account=$1',[a.id]))
  await transaction(t=>availability(t,a,{choix:'non'}))
  assert.ok(!await one(db,'SELECT 1 FROM recruitment_profiles WHERE account=$1',[a.id]))
  await transaction(t=>configureIndividualModule(t,staff,{module:'voyages',actif:'oui',tarifLocal:'1',tarifPorte:'1',minutesLocal:'10',minutesPorte:'15'}))
  await publishStep(staff,1,'ouvrir')
  const beforeTrip=await available(db,personalAccount(p.id),'C')
  const voyage=(f:Record<string,string>)=>transaction(t=>civilTravelAction(t,a,{cycle:'1',...f}))
  await voyage({operation:'se-localiser',monde:'ilyne'})
  const trip=randomUUID()
  await assert.rejects(voyage({operation:'préparer',id:randomUUID(),destination:'ronce',itineraire:'meros',compte:'maison'}))
  await voyage({operation:'préparer',id:trip,destination:'ronce',itineraire:'meros',compte:'personnel'})
  await voyage({operation:'confirmer',id:trip})
  await db.query("UPDATE civil_journeys SET departed_at=now()-interval '11 minutes',arrives_at=now()-interval '1 minute' WHERE id=$1",[trip])
  assert.equal(await voyage({operation:'actualiser',id:trip}),'arrivé')
  assert.equal((await civilPresence(db,p.id)).world,'ronce')
  const afterTrip=await available(db,personalAccount(p.id),'C')
  assert.equal(afterTrip,beforeTrip-1)
  await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
  await db.query('UPDATE aura_meeting_rules SET enabled=true WHERE singleton')
  const event=randomUUID()
  await db.query("INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at) VALUES($1,$2,'Bal','Rencontre','Salon',now()-interval '10 minutes')",[event,lord.id])
  await db.query("INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope) VALUES($1,'publié','cartons','directe',now()+interval '1 hour',$2)",[event,amber])
  assert.equal(await eventAccess(db,await activeGuest(db,a),event),undefined)
  await db.query("INSERT INTO social_guests(reception,guest,reply) VALUES($1,$2,'accepté'),($1,$3,'accepté')",[event,a.id,other.id])
  assert.ok((await eventAccess(db,await activeGuest(db,a),event))?.admitted)
  await transaction(t=>requestMeetingSeal(t,lord,event,'Rencontre de recette'))
  const request=(await meetingSealQueue(db,staff)).find(x=>x.event===event)!
  const token=await transaction(t=>issueMeetingSeal(t,staff,event,request.id,5))
  const auraBefore=(await auraBalance(db,a,p.id))?.total
  await transaction(t=>claimMeetingSeal(t,a,token))
  await transaction(t=>claimMeetingSeal(t,lord,token))
  await transaction(t=>claimMeetingSeal(t,other,token))
  assert.equal((await auraBalance(db,a,p.id))?.total,(auraBefore??0)+5)
  await transaction(t=>post(t,{id:'recette-sans/'+lord.person,cycle:1,kind:'dotation',label:'Recette',detail:{}},[{asset:'C',units:3,from:'source:recette',to:personalAccount(lord.person)}]))
  const order=randomUUID()
  const pro=(who:typeof a,f:Record<string,string>)=>transaction(t=>professionalAction(t,who,{cycle:'1',id:order,...f}))
  await pro(lord,{operation:'commander',annonce:listing,prix:'1',compte:'personnel',livrable:'Service de recette',diffusion:'Privée',portee:'ordinaire'})
  await pro(a,{operation:'signer-commande',version:'1'})
  await pro(a,{operation:'livrer',version:'2',preuve:'Service rendu'})
  await pro(lord,{operation:'recevoir',version:'3'})
  assert.equal((await one(db,'SELECT state FROM pro_contracts WHERE id=$1',[order]))?.state,'réglée')
  assert.equal(await available(db,personalAccount(p.id),'C'),afterTrip+1)
  await transaction(t=>apply(t,a,{maison:amber}))
  const candidate=await one(db,'SELECT id FROM applications WHERE account=$1',[a.id])
  await transaction(t=>application(t,lord,{id:candidate!.id,choix:'accepter'}))
  const joined=await getPerson(db,a.id)
  assert.equal(joined?.id,p.id);assert.equal(joined?.house,amber);assert.equal(joined?.state,'actif')
  assert.equal(+joined?.active_at,+p.active_at)
  assert.equal(await available(db,personalAccount(p.id),'C'),afterTrip+1)
  assert.ok(await member(db,a.id));assert.ok(!await one(db,'SELECT 1 FROM independent_players WHERE account=$1',[a.id]))
  assert.equal((await one(db,"SELECT count(*)::int n FROM grants WHERE kind='personnage' AND beneficiary=$1",[p.id]))?.n,1)
 }finally{await closeTestPool(db);await pg.stop()}
})
