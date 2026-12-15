import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { readdir, readFile } from 'node:fs/promises'
import { one, pool, rows, transaction, type Actor, type Fields } from '../lib/db'
import { snapshot, restore } from '../lib/backup'
import { migrate } from '../lib/setup'
import { encounterAction } from '../lib/encounter-actions'
import { activeGuest, eventAccess } from '../lib/encounter-access'
import { ceremonyAction, ceremonyEventDesk, approvedCeremonies, ceremonyEvents } from '../lib/ceremony-plans'
import { courtCustomAction, courtCustomDesk } from '../lib/court-customs'
import { canDraftEtiquette, canPrepareCeremony } from '../lib/ceremonial-rules'
import { localTime } from '../ui/encounter-common'
import { landFixture, makeFixtureActor, amber } from './campagne-terrestre'
import { startCluster,closeTestPool } from './cluster'

test('Cérémonials V6.4 : circuit de préparation, choix de l’hôte, étiquette et restauration',async()=>{
 const cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
 const db=pool()
 try{
  await migrate()
  const f=await landFixture()
  const guardian=await makeFixtureActor(amber,'Gardienne de recette',['PROTOCOLE','CEREMONIAL','HERALDIQUE'])
  const guest=await makeFixtureActor(amber,'Invité confirmé')
  const discreet=await makeFixtureActor(amber,'Invité discret')
  const protocol=await makeFixtureActor(amber,'Diplomate',['CONTRATS','PROTOCOLE'])
  const editor=await makeFixtureActor(amber,'Éditrice des Archives')
  await db.query("UPDATE people SET profession='GARDIEN_CEREMONIALS' WHERE id=$1",[guardian.person])
  await db.query("UPDATE people SET profession='DIPLOMATE' WHERE id=$1",[protocol.person])
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives'),($2,'éditer','archives')",[guardian.id,editor.id])
  assert.equal(canPrepareCeremony({skills:['PROTOCOLE']}),true)
  assert.equal(canDraftEtiquette({profession:'DIPLOMATE',skills:['PROTOCOLE']}),false)
  const send=(a:Actor,operation:string,data:Fields={})=>transaction(c=>encounterAction(c,a,{operation,requete:randomUUID(),...data}))
  const t=(n:number)=>localTime(new Date(Date.now()+n*60000))
  const url=await send(f.lord,'nouvelle',{format:'Bal',titre:'Réception privée',texte:'Carton de recette',debut:t(60),fin:t(180),portee:'cartons',admission:'directe',signature:'personnelle'})
  const event=new URL(url,'https://example.invalid').searchParams.get('rencontre')!
  const call=(a:Actor,operation:string,data:Fields={})=>send(a,operation,{rencontre:event,...data})
  await call(f.lord,'publier',{version:'1'})
  for(const a of [guardian,guest,discreet]){
   await call(f.lord,'inviter',{destinataire:a.id})
   await call(a,'répondre',{choix:'accepté'})
  }
  await call(guest,'annuaire',{choix:'oui'})
  const detail=async(a:Actor)=>{
   const p=await activeGuest(db,a),v=await eventAccess(db,p,event)
   return {p,v}
  }
  const desk=async(a:Actor)=>{const {p,v}=await detail(a);return v?ceremonyEventDesk(db,p,v):null}
  const sheets=async(a:Actor)=>{const {p,v}=await detail(a);return v?approvedCeremonies(db,p,v):[]}
  const slot=await one(db,'SELECT * FROM gn_programme WHERE event=$1 ORDER BY starts LIMIT 1',[event])
  const rev=async()=>String((await one(db,'SELECT revision FROM gn_events WHERE event=$1',[event]))!.revision)
  const id=randomUUID(),request='Instructions privées de l’hôte'
  const start={id,rencontre:event,operation:'commander',evenement_version:await rev(),sequence:slot!.id,destinataire:guardian.person,motif:request}
  const op=(a:Actor,f:Fields)=>transaction(c=>ceremonyAction(c,a,f))
  const state=()=>one(db,'SELECT * FROM ceremony_plans_v64 WHERE id=$1',[id])
  const fields=(operation:string,version:string,extra:Fields={})=>({id,rencontre:event,operation,version,...extra})
  await assert.rejects(op(guardian,start),{code:'cérémonial-hôte'})
  await assert.rejects(op(f.lord,{...start,destinataire:guest.person}),{code:'cérémonial-préparateur'})
  await assert.rejects(op(f.lord,{...start,destinataire:protocol.person}),{code:'cérémonial-préparateur'})
  await op(f.lord,start)
  assert.equal(await one(db,'SELECT 1 FROM gn_delegations WHERE event=$1',[event]),undefined)
  assert.equal((await ceremonyEvents(db,guardian))[0]?.id,event)
  assert.deepEqual(await ceremonyEvents(db,f.other),[])
  const plan={deroule:'Discours de bienvenue',ordreA:'Alternative non retenue',ordreB:'Ordre B : invités et témoins',carton:'Carton privé du préparateur'}
  await op(guardian,fields('préparer','1',plan))
  assert.equal((await desk(f.lord))?.plans[0].payload,null)
  assert.equal((await desk(guest))?.plans.length,0)
  assert.equal(await desk(f.other),null)
  assert.deepEqual((await desk(guardian))?.qualities.map(x=>x.name).sort(),['Gardienne de recette','Invité confirmé'].sort())
  await assert.rejects(op(guest,fields('transmettre','2')),{code:'cérémonial-accès'})
  await op(guardian,fields('transmettre','2'))
  assert.equal((await desk(f.lord))?.plans[0].payload?.carton,plan.carton)
  await op(f.lord,fields('corriger','3',{motif:'Préciser le déroulé.'}))
  assert.equal((await desk(guardian))?.plans[0].note,'Préciser le déroulé.')
  await op(guardian,fields('préparer','4',plan))
  await op(guardian,fields('transmettre','5'))
  await assert.rejects(op(f.lord,fields('valider','3',{choix:'B',confirmer:'oui'})),{code:'cérémonial-version'})
  await call(f.lord,'séquence',{sequence:slot!.id,version:await rev(),titre:'Accueil révisé',decalage:String(slot!.starts),duree:String(slot!.duration),salle:'Salon'})
  await assert.rejects(op(f.lord,fields('valider','6',{choix:'B',confirmer:'oui'})),{code:'cérémonial-version'})
  await op(f.lord,fields('corriger','6',{motif:'Le programme a changé.'}))
  await op(guardian,fields('préparer','7',plan))
  await op(guardian,fields('transmettre','8'))
  await assert.rejects(op(guardian,fields('valider','9',{choix:'B',confirmer:'oui'})),{code:'cérémonial-hôte'})
  await db.query("UPDATE people SET skills=ARRAY[]::text[] WHERE id=$1",[guardian.person])
  await assert.rejects(op(f.lord,fields('valider','9',{choix:'B',confirmer:'oui'})),{code:'cérémonial-préparateur'})
  await db.query("UPDATE people SET skills=ARRAY['PROTOCOLE','CEREMONIAL','HERALDIQUE']::text[] WHERE id=$1",[guardian.person])
  const before=await rows(db,'SELECT * FROM gn_programme WHERE event=$1 ORDER BY id',[event])
  await op(f.lord,fields('valider','9',{choix:'B',diffuser:'oui',confirmer:'oui'}))
  assert.equal((await state())?.state,'validé')
  const publicSheet=(await sheets(guest))[0]
  assert.equal(publicSheet.order,plan.ordreB)
  assert.equal(publicSheet.deroule,plan.deroule)
  assert.doesNotMatch(JSON.stringify(publicSheet),/Alternative non retenue|Carton privé|Instructions privées/)
  assert.deepEqual(await sheets(f.other),[])
  assert.deepEqual(await rows(db,'SELECT * FROM gn_programme WHERE event=$1 ORDER BY id',[event]),before)
  assert.equal(await one(db,'SELECT 1 FROM gn_delegations WHERE event=$1',[event]),undefined)
  await call(f.lord,'séquence',{sequence:slot!.id,version:await rev(),titre:'Accueil à revoir',decalage:String(slot!.starts),duree:String(slot!.duration),salle:'Salon'})
  assert.deepEqual(await sheets(guest),[])
  await op(f.lord,fields('retirer','10'))
  assert.equal((await state())?.state,'retiré')

  const custom=randomUUID(),idea={id:custom,operation:'proposer',titre:'Coutume des invitations',suggestion:'Témoignage privé du proposant',source:'Origine locale'}
  const etiquette=(a:Actor,fields:Fields)=>transaction(c=>courtCustomAction(c,a,fields))
  const get=async(a:Actor,id:string)=>(await courtCustomDesk(db,a))?.records.find(r=>r.id===id)
  const cfields=(operation:string,version:string,extra:Fields={})=>({id:custom,operation,version,...extra})
  await etiquette(guest,idea)
  assert.equal((await get(guardian,custom))?.suggestion,idea.suggestion)
  assert.equal(await get(protocol,custom),undefined)
  assert.equal(await get(editor,custom),undefined)
  await assert.rejects(etiquette(guest,cfields('rédiger','1',{titre:'Règle',texte:'Texte',source:'Source'})),{code:'étiquette-gardien'})
  const official={titre:'Règle de cour de recette',texte:'Présenter les invités selon l’ordre choisi par leur hôte.',source:'Source publiée de la coutume'}
  await etiquette(guardian,cfields('rédiger','1',official))
  assert.equal((await get(guest,custom))?.body,'')
  await etiquette(guardian,cfields('soumettre','2'))
  assert.equal((await get(editor,custom))?.body,official.texte)
  await assert.rejects(etiquette(guardian,cfields('publier','3',{confirmer:'oui'})),{code:'étiquette-relecture'})
  await db.query("UPDATE people SET profession='DIPLOMATE' WHERE id=$1",[guardian.person])
  await assert.rejects(etiquette(editor,cfields('publier','3',{confirmer:'oui'})),{code:'étiquette-gardien'})
  await db.query("UPDATE people SET profession='GARDIEN_CEREMONIALS' WHERE id=$1",[guardian.person])
  await etiquette(editor,cfields('publier','3',{confirmer:'oui'}))
  const rules=(await courtCustomDesk(db,f.other))!.rules
  assert.equal(rules[0].body,official.texte)
  assert.doesNotMatch(JSON.stringify(rules),/Témoignage privé/)
  const amend=randomUUID()
  await etiquette(guest,{...idea,id:amend,precedent:custom})
  await etiquette(guardian,{...cfields('rédiger','1',official),id:amend,texte:'Version révisée'})
  await etiquette(guardian,{...cfields('soumettre','2'),id:amend})
  await etiquette(editor,{...cfields('publier','3',{confirmer:'oui'}),id:amend})
  const after=(await courtCustomDesk(db,f.other))!.rules
  assert.equal(after.find(x=>x.id===custom)?.state,'remplacée')
  assert.equal(after.find(x=>x.id===amend)?.state,'publiée')
  assert.equal(after.find(x=>x.id===amend)?.body,'Version révisée')
  await assert.rejects(etiquette(guest,{...idea,id:randomUUID(),precedent:custom}),{code:'étiquette-version'})

  const copy=await snapshot(db),target=await startCluster(),dest=new pg.Pool({connectionString:target.url})
  try{
   await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
   for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()){
    await dest.query(await readFile('migrations/'+name,'utf8'))
    await dest.query('INSERT INTO migrations(name) VALUES($1)',[name])
   }
   await dest.query("INSERT INTO campaign(kind) VALUES('test')")
   await restore(dest,copy)
   const result=await snapshot(dest)
   for(const key of ['ceremony_plans_v64','ceremony_plan_history_v64','court_customs_v64','court_custom_history_v64']){
    assert.ok(copy.data[key].length>0)
    assert.deepEqual(result.data[key],copy.data[key],key)
   }
  }finally{await closeTestPool(dest);await target.stop()}
 }finally{await closeTestPool(db);await cluster.stop()}
})
