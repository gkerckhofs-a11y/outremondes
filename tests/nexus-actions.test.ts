import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber,opal} from './campagne-terrestre'
import {one,pool,transaction} from '../lib/db'
import {migrate} from '../lib/setup'
import {pendingActions} from '../lib/nexus-actions'
import {summarizeActions} from '../lib/nexus-action-summary'
import {inboxAction} from '../lib/nexus-inbox'
import {affiliation,profile} from '../lib/professional'
import {houseActAction} from '../lib/house-acts'
import {application} from '../lib/recruit'

test('Nexus : actions réelles, droits courants, dédoublonnage et disparition après traitement',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const f=await landFixture(),{lord,member,other,officer}=f
  const queue=async(a=lord)=>pendingActions(db,a)
  const has=(items:Awaited<ReturnType<typeof queue>>,id:string)=>items.some(x=>x.key===id)
  const letter=randomUUID(),hidden=randomUUID()
  await db.query("INSERT INTO political_messages(id,author,recipient,title,body,hidden) VALUES($1,$2,$3,'À lire','Fictif',false),($4,$2,$3,'Masqué','Privé',true)",[letter,other.id,lord.id,hidden])
  await db.query("INSERT INTO notifications(account,body) VALUES($1,'Une missive vous attend dans les Correspondances.'),($1,'Actualité de la Gazette')",[lord.id])
  await db.query("INSERT INTO political_messages(id,author,forum,title,body) VALUES(gen_random_uuid(),$1,$2,'Discussion','Simple information')",[member.id,amber])
  assert.equal(summarizeActions(await queue()).mail,1)
  assert.equal((await queue()).length,1)
  assert.equal((await queue(other)).length,0)
  await transaction(t=>inboxAction(t,lord,{choix:'lire',item:'lettre/'+letter}))
  assert.equal(summarizeActions(await queue()).mail,0)

  const text=randomUUID(),poll=randomUUID()
  await db.query("INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,fingerprint) VALUES($1,'alliance',$2,'Vote fictif','Texte',$3,$4,'débat',repeat('a',64))",[text,lord.id,amber,opal])
  await db.query("INSERT INTO political_polls(id,document,constituency,closes_at) VALUES($1,$2,$3,now()+interval '1 day')",[poll,text,amber])
  await db.query("INSERT INTO political_voters(poll,seat,account) VALUES($1,$2::text,$2::text::uuid),($1,$3::text,$3::text::uuid)",[poll,lord.id,member.id])
  assert.ok(has(await queue(),poll))
  assert.ok(has(await queue(member),poll))
  assert.ok(!has(await queue(other),poll))
  await db.query("UPDATE political_voters SET ballot='pour' WHERE poll=$1 AND account=$2",[poll,member.id])
  assert.ok(!has(await queue(member),poll))
  await db.query("INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
  await db.query("INSERT INTO aura_poll_policies(poll,quorum_numerator,quorum_denominator,majority_numerator,majority_denominator,rule_version) VALUES($1,1,2,1,2,'test')",[poll])
  assert.ok(has(await queue(),poll))
  await db.query("INSERT INTO aura_ballots(poll,person,account,choice,units) VALUES($1,$2,$3,'abstention',0)",[poll,lord.person,lord.id])
  assert.ok(!has(await queue(),poll))
  await db.query("UPDATE political_polls SET closes_at=now()-interval '1 second' WHERE id=$1",[poll])
  assert.ok(!has(await queue(member),poll))

  await db.query("UPDATE houses SET open=true WHERE id=$1",[amber])
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2),($1,'administration-maison',$2)",[lord.id,amber])
  const applicant=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('candidat@example.test','Candidat','-','test',true) RETURNING id")
  const app=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[applicant!.id,amber])
  const offer=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('invitation@example.test','Invité','-','test',true) RETURNING id")
  const invitation=await one(db,"INSERT INTO applications(account,house,state,recruiter_offer,expires) VALUES($1,$2,'proposée',true,now()+interval '1 day') RETURNING id",[offer!.id,amber])
  assert.ok(has(await queue(),app!.id))
  assert.equal((await queue()).filter(x=>x.key===app!.id).length,1)
  assert.ok(!has(await queue(member),app!.id))
  assert.ok(!has(await queue(other),app!.id))
  assert.ok(!has(await queue(),invitation!.id))
  assert.ok((await pendingActions(db,{id:offer!.id,elevated:false})).some(x=>x.key==='candidature-'+invitation!.id))
  await transaction(t=>application(t,lord,{id:app!.id,choix:'refusée',message:'Recette'}))
  assert.ok(!has(await queue(),app!.id))

  await db.query("INSERT INTO pro_affiliations(person,guild,state) VALUES($1,'arts','demandée')",[member.person])
  await db.query("INSERT INTO pro_mandates(person,role,scope,source,registrar,until_at) VALUES($1,'admettre','arts','Recette',$2,now()+interval '1 day')",[officer.person,f.staff.id])
  const guildKey='guilde-arts-'+member.person
  assert.ok(has(await queue(officer),guildKey))
  assert.ok(!has(await queue(),guildKey))
  assert.ok(!has(await queue(member),guildKey))
  await db.query("INSERT INTO institution_admins(institution,person) VALUES('arts',$1) ON CONFLICT(institution) DO UPDATE SET person=excluded.person",[officer.person])
  assert.equal((await queue(officer)).filter(x=>x.key===guildKey).length,1)
  await transaction(async t=>affiliation(t,(await profile(t,officer.person))!,{guilde:'arts',operation:'admission',personne:member.person,version:'1',choix:'accepter'}))
  assert.ok(!has(await queue(officer),guildKey))
  assert.ok(has(await queue(member),'affiliation-arts'))
  await transaction(async t=>affiliation(t,(await profile(t,member.person))!,{guilde:'arts',operation:'confirmer-affiliation',version:'2',choix:'collaboration'}))
  assert.ok(!has(await queue(member),'affiliation-arts'))
  // Preparing an act never grants review authority; the recipient and the
  // author see an action only in the stage they can actually handle.
  await db.query("UPDATE houses SET listed=true WHERE id=$1",[opal])
  await db.query("UPDATE people SET skills=ARRAY['CONTRATS'] WHERE id=$1",[member.person])
  const treaty=randomUUID(),act=(a:typeof member,operation:string,fields:Record<string,string>)=>transaction(t=>houseActAction(t,a,{id:treaty,operation,...fields}))
  await act(member,'créer',{type:'alliance',maison:opal,titre:'Traité fictif',texte:'Proposition de traité',motif:'Recette'})
  assert.ok(!has(await queue(member),'acte-'+treaty))
  await act(member,'transmettre',{version:'1'})
  assert.ok(has(await queue(),'acte-'+treaty))
  assert.ok(!has(await queue(member),'acte-'+treaty))
  assert.ok(!has(await queue(other),'acte-'+treaty))
  await act(lord,'examiner',{version:'2',choix:'corriger',motif:'Une précision'})
  assert.ok(!has(await queue(),'acte-'+treaty))
  assert.ok(has(await queue(member),'acte-'+treaty))
  await act(member,'transmettre',{version:'3'})
  await act(lord,'examiner',{version:'4',choix:'refuser',motif:'Fin de la recette'})
  assert.ok(!has(await queue(),'acte-'+treaty))
  assert.ok(!has(await queue(member),'acte-'+treaty))

  await db.query("UPDATE accounts SET suspended=true WHERE id=$1",[officer.id])
  assert.deepEqual(await queue(officer),[])
 }finally{await closeTestPool(db);await pg.stop()}
})
