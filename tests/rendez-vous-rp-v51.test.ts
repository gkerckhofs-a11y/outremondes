import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { claimMeetingSeal, attestMeetingPresence, issueMeetingSeal, meetingSealQueue, requestMeetingSeal } from '../lib/aura-meetings'
import { auraBalance } from '../lib/aura'
import { one, pool, transaction } from '../lib/db'
import { eventAccess, activeGuest } from '../lib/encounter-access'
import { encounterAction } from '../lib/encounter-actions'
import { available, personalAccount } from '../lib/economy-ledger'
import { rpPlayerAction, rpReview, rpAgenda, publishedMeetingAgenda, rpEventPictureVisible, rpQueue } from '../lib/rp-events'
import { rpGrantAction } from '../lib/rp-aura'
import { migrate } from '../lib/setup'
import { localTime } from '../ui/encounter-common'
import { closeTestPool, startCluster } from './cluster'
import { landFixture } from './campagne-terrestre'

let cluster: Awaited<ReturnType<typeof startCluster>>
let f: Awaited<ReturnType<typeof landFixture>>
let shared: string

before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 day',now()+interval '13 days')")
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await pool().query('UPDATE aura_meeting_rules SET enabled=true WHERE singleton')
  for (const actor of [f.lord,f.member,f.deputy,f.other])
    await transaction(db=>rpPlayerAction(db,actor,{operation:'attester',majeur:'oui'},async()=>null))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

function proposal(event:string,extra:Record<string,string>={}) {
  const start=new Date(Date.now()+4*24*3600000)
  return {operation:'soumettre',rencontre:event,version:'0',format:'Bal',titre:'Les lanternes de recette',
    texte:'Un rendez-vous des Maisons.',pratique:'Adresse strictement réservée.',
    lieu:'Solance',debut:localTime(start),fin:localTime(new Date(start.getTime()+3*3600000)),
    modalite:'en ligne',signature:'personnelle',portee:'ouverte',...extra}
}
const send = (fields:Record<string,string>,upload:Buffer|null=null) =>
  transaction(db=>rpPlayerAction(db,f.lord,fields,async()=>upload))
const review = (event:string,version:number,operation='publier',motif='') =>
  transaction(db=>rpReview(db,f.staff,{rencontre:event,version:String(version),operation,motif}))
const intent = (event:string,operation:string) => transaction(db=>rpPlayerAction(db,f.member,
  {operation,rencontre:event},async()=>null))

test('RDV-T01–02 · brouillon, liens et image privés avant la validation nominative',async()=>{
  shared=randomUUID()
  const form=proposal(shared,{experience:'salon','lien-url-1':'https://example.test/inscription','lien-titre-1':'Inscription','droits':'oui'})
  await assert.rejects(send({...form,'lien-url-1':'javascript:alert(1)'}),{code:'lien'})
  await assert.rejects(send({...form,droits:''},Buffer.from([1,2])),{code:'image'})
  await send({...form,operation:'brouillon'},Buffer.from([1,2]))
  assert.equal((await rpAgenda(pool(),f.other.id)).length,0)
  assert.deepEqual(await publishedMeetingAgenda(pool(),f.other),[])
  assert.equal(await publishedMeetingAgenda(pool(),f.officer),null)
  await send({...form,version:'1'})
  assert.deepEqual(await publishedMeetingAgenda(pool(),f.other),[])
  const [submitted]=await rpQueue(pool(),f.staff,shared)
  assert.equal(submitted.content.links[0].href,'https://example.test/inscription')
  assert.equal(submitted.content.experience,'salon')
  assert.equal(await rpEventPictureVisible(pool(),f.other,submitted.image),undefined)
  await assert.rejects(transaction(db=>rpReview(db,f.member,{rencontre:shared,version:'2',operation:'publier'})),{code:'mandat_absent'})
  await review(shared,2)
  const [shown]=await rpAgenda(pool(),f.member.id)
  assert.equal(shown.event,shared)
  assert.equal(shown.has_qr,false)
  assert.ok(await rpEventPictureVisible(pool(),f.other,submitted.image))
  assert.equal((await rpAgenda(pool(),f.other.id)).length,1)
  const agenda=await publishedMeetingAgenda(pool(),f.other)
  assert.ok(agenda)
  assert.equal(agenda.length,1)
  assert.equal(agenda[0].event,shared)
  assert.equal(agenda[0].modality,'en ligne')
  assert.equal(agenda[0].experience,'salon')
  assert.equal(agenda[0].title,'Les lanternes de recette')
  assert.ok(!JSON.stringify(agenda).includes('Adresse strictement réservée.'))
})

test('RDV-T03–05 · invitation privée, intentions idempotentes, échéance et nouveau contrôle',async()=>{
  const privateEvent=randomUUID()
  await send(proposal(privateEvent,{portee:'cartons',droits:'oui',titre:'Sur invitation'}),Buffer.from([3]))
  await review(privateEvent,1)
  assert.ok(!(await rpAgenda(pool(),f.other.id)).some(row=>row.event===privateEvent))
  assert.ok(!(await publishedMeetingAgenda(pool(),f.other))!.some(row=>row.event===privateEvent))
  const [p]=await rpQueue(pool(),f.staff,privateEvent)
  assert.equal(await rpEventPictureVisible(pool(),f.other,p.image),undefined)
  const outsider=await activeGuest(pool(),f.other)
  assert.equal(await eventAccess(pool(),outsider,privateEvent),undefined)
  await intent(shared,'participer')
  await intent(shared,'participer')
  assert.equal((await one(pool(),'SELECT count(*)::int AS n FROM rp_event_interests_v51 WHERE event=$1',[shared]))?.n,1)
  assert.equal((await auraBalance(pool(),f.member,f.member.person))?.total,0)
  await intent(shared,'se-retirer')
  assert.equal((await one(pool(),'SELECT count(*)::int AS n FROM rp_event_interests_v51 WHERE event=$1',[shared]))?.n,0)
  await intent(shared,'participer')
  await send(proposal(shared,{version:'2',titre:'Le projet corrigé'}))
  assert.equal((await rpAgenda(pool(),f.other.id))[0].title,'Les lanternes de recette')
  assert.equal((await publishedMeetingAgenda(pool(),f.other))![0].title,'Les lanternes de recette')
  await review(shared,3,'complément','Merci de préciser le programme.')
  assert.equal((await rpAgenda(pool(),f.other.id))[0].title,'Les lanternes de recette')
  await send(proposal(shared,{version:'3',titre:'L’annonce corrigée'}))
  await review(shared,4)
  assert.equal((await rpAgenda(pool(),f.other.id))[0].title,'L’annonce corrigée')
  assert.equal((await publishedMeetingAgenda(pool(),f.other))![0].title,'L’annonce corrigée')
  assert.ok(await one(pool(),"SELECT 1 FROM notifications WHERE account=$1 AND body LIKE '%a été modifié%'",[f.member.id]))
})

test('RDV-T06–07 · le kit et le QR sont distincts et le rattrapage partage le registre du scan',async()=>{
  const event=randomUUID()
  await send(proposal(event,{kit:'oui'}))
  await review(event,1)
  await transaction(db=>requestMeetingSeal(db,f.lord,event,'Accueil et présentation.'))
  const pending=(await meetingSealQueue(pool(),f.staff)).find(x=>x.event===event)!
  await assert.rejects(transaction(db=>issueMeetingSeal(db,f.staff,event,pending.id,5)),{code:'aura_demande'})
  await review(event,1,'kit-approuver')
  const seal=await transaction(db=>issueMeetingSeal(db,f.staff,event,pending.id,5))
  await pool().query("UPDATE social_receptions SET starts_at=now()-interval '10 minutes' WHERE id=$1",[event])
  const scan=(actor:typeof f.member)=>transaction(db=>claimMeetingSeal(db,actor,seal))
  const fix=()=>transaction(db=>attestMeetingPresence(db,f.staff,event,f.member.person,'Présence constatée en salle.'))
  assert.equal(await scan(f.lord),'provisional')
  assert.equal(await fix(),'provisional')
  assert.equal(await scan(f.deputy),'rewarded')
  assert.equal(await scan(f.member),'rewarded')
  assert.equal(await fix(),'rewarded')
  assert.equal((await auraBalance(pool(),f.member,f.member.person))?.total,5)
  const current=await one(pool(),'SELECT revision FROM gn_events WHERE event=$1',[event])
  await transaction(db=>encounterAction(db,f.lord,{operation:'annuler',rencontre:event,requete:randomUUID(),version:String(current!.revision)}))
  await assert.rejects(scan(f.lord),{code:'aura_sceau'})
  assert.ok(!(await rpAgenda(pool(),f.other.id)).some(row=>row.event===event))
})

test('RDV-T08–09 · crédit manuel motivé, atomique et privé',async()=>{
  const id=randomUUID()
  const inputs={demande:id,operation:'préparer',personne:f.other.person,points:'3',
    motif:'contribution',justification:'Contribution vérifiée au dossier de recette.',reference:'DOSSIER-24'}
  const before=await available(pool(),personalAccount(f.other.person),'C')
  await assert.rejects(transaction(db=>rpGrantAction(db,f.lord,inputs)),{code:'mandat_absent'})
  await assert.rejects(transaction(db=>rpGrantAction(db,f.staff,{...inputs,points:'0'})),{code:'aura_montant'})
  await assert.rejects(transaction(db=>rpGrantAction(db,f.staff,{...inputs,personne:f.officer.person})),{code:'aura_personnage'})
  await transaction(db=>rpGrantAction(db,f.staff,inputs))
  assert.equal((await auraBalance(pool(),f.other,f.other.person))?.total,0)
  for(let n=0;n<2;n++)await transaction(db=>rpGrantAction(db,f.staff,{demande:id,operation:'confirmer'}))
  assert.equal((await auraBalance(pool(),f.other,f.other.person))?.total,3)
  assert.equal(await available(pool(),personalAccount(f.other.person),'C'),before)
  assert.ok(await one(pool(),"SELECT 1 FROM notifications WHERE account=$1 AND body LIKE 'La Régie vous a attribué 3 points%'",[f.other.id]))
  await assert.rejects(transaction(db=>rpGrantAction(db,f.staff,{...inputs,demande:randomUUID(),reference:' dossier-24 '})),{code:'aura_référence'})
})

test('La Régie retire une annonce en urgence et informe l’organisateur et les intéressés',async()=>{
  await assert.rejects(transaction(db=>rpReview(db,f.member,{
    rencontre:shared,version:'4',operation:'annuler',motif:'Un motif de recette.',
  })),{code:'mandat_absent'})
  await review(shared,4,'annuler','Un motif privé de recette.')
  assert.ok(!(await rpAgenda(pool(),f.other.id)).some(row=>row.event===shared))
  assert.equal((await rpAgenda(pool(),f.member.id)).find(row=>row.event===shared)?.state,'annulé')
  assert.ok(!(await publishedMeetingAgenda(pool(),f.member))!.some(row=>row.event===shared))
  assert.ok(await one(pool(),"SELECT 1 FROM notifications WHERE account=$1 AND body LIKE 'La Régie a annulé votre rendez-vous%'",[f.lord.id]))
})


test('V5.2.2 · une aventure conserve son mode et sa demande de Kit Orga ; aucune publication avant accord',async()=>{
  const event=randomUUID()
  const form=proposal(event,{format:'Expédition',experience:'aventure',kit:'oui',titre:'Expédition de recette'})
  await assert.rejects(send({...form,experience:'salon'}),{code:'rendez-vous'})
  await assert.rejects(send({...form,format:'Bal'}),{code:'rendez-vous'})
  await send({...form,operation:'brouillon'})
  await send({...form,version:'1'})
  const [submitted]=await rpQueue(pool(),f.staff,event)
  assert.equal(submitted.content.experience,'aventure')
  assert.equal(submitted.content.fields.format,'Expédition')
  assert.equal(submitted.content.kit,true)
  assert.ok(!(await publishedMeetingAgenda(pool(),f.other))!.some(row=>row.event===event))
  await review(event,2)
  const shown=(await publishedMeetingAgenda(pool(),f.other))!.find(row=>row.event===event)
  assert.equal(shown?.experience,'aventure')
})
