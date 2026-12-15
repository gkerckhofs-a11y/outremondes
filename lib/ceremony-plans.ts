import { createHash } from 'node:crypto'
import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { representative, representatives, type Representative } from './representation'
import { eventAccess, type GuestActor, type EventView } from './encounter-access'
import { accepted } from './encounter-events'
import { eventUrl } from './encounter-formats'
import { economyTest } from './economy-ledger'
import { uuid } from './professional'
import { canPrepareCeremony, chosenOrder, type CeremonyPayload } from './ceremonial-rules'

type Plan={id:string;event:string;slot:string;host_person:string;host_account:string;host_house:string;
 preparer_person:string;preparer_account:string;preparer_house:string;preparer_name:string;request:string;
 state:'demandé'|'brouillon'|'transmis'|'à corriger'|'validé'|'retiré';revision:number;event_revision:number;context_hash:string;
 payload:Partial<CeremonyPayload>;decision_note:string;chosen:'A'|'B'|null;shared:boolean;updated_at:Date}
type Slot={id:string;label:string;starts:number;duration:number;room:string}
const mine=(r:Plan,p:Representative)=>r.preparer_person===p.person&&r.preparer_account===p.account&&r.preparer_house===p.house
const hosts=(r:Plan,p:Representative)=>r.host_person===p.person&&r.host_account===p.account&&r.host_house===p.house
const open=(v:EventView)=>Boolean(v.e.current&&!v.e.cancelled&&['brouillon','publié'].includes(v.e.state))
const guest=(a:Actor,p:Representative):GuestActor=>({...a,person:p.person,house:p.house,name:p.name})
const payload=(f:Fields):CeremonyPayload=>({
 deroule:field(f,'deroule',4000),ordreA:field(f,'ordreA',2400),ordreB:field(f,'ordreB',2400,false),carton:field(f,'carton',2500,false)
})
const contextHash=(v:EventView,s:Slot)=>createHash('sha256').update(JSON.stringify([
 v.e.event,v.e.title,v.e.kind,new Date(v.e.starts_at).toISOString(),new Date(v.e.ends_at).toISOString(),s.id,s.label,s.starts,s.duration,s.room
])).digest('hex')
async function slots(db:Db,event:string){
 return rows<Slot>(db,'SELECT id,label,starts,duration,room FROM gn_programme WHERE event=$1 AND NOT withdrawn ORDER BY starts,label,id',[event])
}
async function archive(db:Db,a:Actor,id:string,op:string){
 await db.query(`INSERT INTO ceremony_plan_history_v64(plan,revision,actor,action,record)
  SELECT id,revision,$2,$3,to_jsonb(p) FROM ceremony_plans_v64 p WHERE id=$1`,[id,a.id,op])
 await audit(db,a.id,'ceremonial.'+op,id)
}
async function mayContact(db:Db,a:string,b:string){
 return a===b||!await one(db,'SELECT 1 FROM social_blocks WHERE (owner=$1 AND contact=$2) OR (owner=$2 AND contact=$1)',[a,b])
}
async function currentPreparer(db:Db,r:Plan,host:Representative){
 const p=await representative(db,r.preparer_account)
 return p&&mine(r,p)&&canPrepareCeremony(p)&&await accepted(db,r.event,p.account)&&await mayContact(db,p.account,host.account)&&
  await eventAccess(db,guest({id:p.account,elevated:false},p),r.event)?p:undefined
}
export async function ceremonyAction(db:Db,a:Actor,f:Fields){
 const actor=await representative(db,a.id)
 requireThat(actor&&await economyTest(db),'cérémonial-accès','Un personnage actif dans la campagne d’essai est nécessaire.')
 const id=uuid(f.id).toLowerCase(),event=uuid(f.rencontre).toLowerCase()
 const v=await eventAccess(db,guest(a,actor),event)
 requireThat(v&&v.admitted,'cérémonial-accès','Ce dossier de rencontre est indisponible.')
 const host=await representative(db,v.e.host)
 requireThat(host,'cérémonial-accès','L’hôte de cette rencontre doit encore disposer d’un personnage actif.')
 if(f.operation==='commander'){
  requireThat(v.host&&actor.house===v.e.house_scope&&open(v),'cérémonial-hôte','Seul l’hôte actuel peut confier une préparation pour une rencontre ouverte.')
  requireThat(String(v.e.revision)===f.evenement_version,'cérémonial-version','Le programme a changé. Rechargez la rencontre.')
  const slot=(await slots(db,event)).find(s=>s.id===f.sequence)
  requireThat(slot,'cérémonial-séquence','Choisissez une séquence existante du programme.')
  const preparer=(await representatives(db,{person:uuid(f.destinataire)}))[0]
  requireThat(preparer&&canPrepareCeremony(preparer)&&await accepted(db,event,preparer.account)&&await mayContact(db,actor.account,preparer.account),
   'cérémonial-préparateur','Choisissez un invité confirmé possédant Protocole ou Cérémonial, ou vous-même si vous êtes habilité.')
  requireThat(await eventAccess(db,guest({id:preparer.account,elevated:false},preparer),event),'cérémonial-préparateur','Le préparateur ne peut pas accéder à cette rencontre.')
  const request=field(f,'motif',1600)
  requireThat(!await one(db,"SELECT 1 FROM ceremony_plans_v64 WHERE event=$1 AND slot=$2 AND state<>'retiré'",[event,slot.id]),'cérémonial-séquence','Un dossier existe déjà pour cette séquence.')
  const inserted=await one(db,`INSERT INTO ceremony_plans_v64(id,event,slot,host_person,host_account,host_house,preparer_person,preparer_account,preparer_house,preparer_name,request,event_revision,context_hash)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(id) DO NOTHING RETURNING id`,
   [id,event,slot.id,actor.person,a.id,actor.house,preparer.person,preparer.account,preparer.house,preparer.name,request,v.e.revision,contextHash(v,slot)])
  requireThat(inserted,'cérémonial-référence','Cette référence existe déjà.')
  await archive(db,a,id,'commander')
  if(preparer.account!==a.id)await notify(db,preparer.account,'Une préparation de cérémonie vous a été confiée. Consultez le registre des cérémonials.')
  return eventUrl(event,'programme')
 }
 const r=await one<Plan>(db,'SELECT * FROM ceremony_plans_v64 WHERE id=$1 AND event=$2 FOR UPDATE',[id,event])
 requireThat(r&&hosts(r,host)&&(hosts(r,actor)||mine(r,actor)),'cérémonial-accès','Ce dossier est indisponible.')
 const isHost=Boolean(v.host&&hosts(r,actor)),isPreparer=mine(r,actor)
 requireThat(String(r.revision)===f.version,'cérémonial-version','Le dossier a changé. Rechargez sa dernière version.')
 if(f.operation==='retirer'){
  requireThat(r.state!=='retiré'&&(isHost||isPreparer&&r.state!=='validé'),'cérémonial-état','Ce dossier ne peut pas être retiré par ce personnage.')
  await db.query("UPDATE ceremony_plans_v64 SET state='retiré',chosen=NULL,shared=false,revision=revision+1,updated_at=now() WHERE id=$1",[id])
  await archive(db,a,id,'retirer')
  return eventUrl(event,'programme')
 }
 requireThat(open(v),'cérémonial-état','La rencontre est close ou annulée.')
 if(f.operation==='corriger'){
  requireThat(isHost&&r.state==='transmis','cérémonial-hôte','L’hôte doit examiner un dossier transmis.')
  await db.query("UPDATE ceremony_plans_v64 SET state='à corriger',decision_note=$2,revision=revision+1,updated_at=now() WHERE id=$1",[id,field(f,'motif',1600)])
  await archive(db,a,id,'corriger')
  if(await currentPreparer(db,r,host))await notify(db,r.preparer_account,'L’hôte a demandé une correction de votre feuille de cérémonie.')
  return eventUrl(event,'programme')
 }
 const slot=(await slots(db,event)).find(s=>s.id===r.slot)
 requireThat(slot,'cérémonial-séquence','La séquence a été retirée. Retirez aussi le dossier et préparez-en un autre.')
 const active=await currentPreparer(db,r,host)
 requireThat(active,'cérémonial-préparateur','Le préparateur doit encore être invité, actif et compétent.')
 if(f.operation==='préparer'){
  requireThat(isPreparer&&['demandé','brouillon','à corriger'].includes(r.state),'cérémonial-état','Seul le préparateur peut reprendre son brouillon.')
  await db.query("UPDATE ceremony_plans_v64 SET payload=$2,event_revision=$3,context_hash=$4,state='brouillon',revision=revision+1,updated_at=now() WHERE id=$1",
   [id,JSON.stringify(payload(f)),v.e.revision,contextHash(v,slot)])
 }else if(f.operation==='transmettre'){
  requireThat(isPreparer&&r.state==='brouillon','cérémonial-état','Seul le préparateur peut transmettre un brouillon.')
  requireThat(r.context_hash===contextHash(v,slot),'cérémonial-version','Le programme a changé. Relisez et réenregistrez le brouillon.')
  payload(r.payload as Fields)
  await db.query("UPDATE ceremony_plans_v64 SET state='transmis',decision_note='',revision=revision+1,updated_at=now() WHERE id=$1",[id])
  if(host.account!==a.id)await notify(db,host.account,'Une feuille de cérémonie attend votre décision dans le programme de la rencontre.')
 }else{
  requireThat(f.operation==='valider'&&isHost&&r.state==='transmis'&&f.confirmer==='oui','cérémonial-hôte','L’hôte doit valider explicitement un dossier transmis.')
  requireThat(r.context_hash===contextHash(v,slot),'cérémonial-version','Le programme a changé. Demandez une correction au préparateur.')
  requireThat((f.choix==='A'||f.choix==='B')&&chosenOrder(payload(r.payload as Fields),f.choix).length>0,'cérémonial-choix','Choisissez un ordre effectivement proposé.')
  await db.query("UPDATE ceremony_plans_v64 SET state='validé',chosen=$2,shared=$3,revision=revision+1,updated_at=now() WHERE id=$1",[id,f.choix,f.diffuser==='oui'])
  if(active.account!==a.id)await notify(db,active.account,'L’hôte a validé votre feuille de cérémonie.')
 }
 await archive(db,a,id,f.operation)
 return eventUrl(event,'programme')
}
type ApprovedSheet={id:string;slot:string;preparer:string;deroule:string;order:string}
export async function approvedCeremonies(db:Db,a:GuestActor,v:EventView):Promise<ApprovedSheet[]>{
 if(!v.admitted||!v.host&&!v.live||!await economyTest(db))return []
 const actor=await representative(db,a.id),host=await representative(db,v.e.host)
 if(!actor||!host)return []
 const current=await rows<Plan>(db,`SELECT p.* FROM ceremony_plans_v64 p JOIN gn_programme s ON s.id=p.slot AND s.event=p.event AND NOT s.withdrawn
  WHERE p.event=$1 AND p.state='validé' AND (p.shared OR p.host_account=$2)`,[v.e.event,a.id])
 const currentSlots=await slots(db,v.e.event)
 return current.filter(r=>{const s=currentSlots.find(x=>x.id===r.slot);return s&&r.context_hash===contextHash(v,s)&&hosts(r,host)&&(v.host&&hosts(r,actor)||v.live&&r.shared)}).map(r=>({
  id:r.id,slot:r.slot,preparer:r.preparer_name,deroule:r.payload.deroule||'',order:chosenOrder(r.payload as CeremonyPayload,r.chosen!)
 }))
}
export async function ceremonyEventDesk(db:Db,a:GuestActor,v:EventView){
 const actor=await representative(db,a.id),host=await representative(db,v.e.host)
 if(!actor||!host||!v.admitted||!await economyTest(db))return null
 const currentSlots=await slots(db,v.e.event)
 const records=await rows<Plan>(db,`SELECT * FROM ceremony_plans_v64 WHERE event=$1 AND host_person=$2 AND host_account=$3 AND host_house=$4
  AND ($5 OR preparer_person=$6 AND preparer_account=$7 AND preparer_house=$8) ORDER BY updated_at DESC,id`,
  [v.e.event,host.person,host.account,host.house,v.host,actor.person,a.id,actor.house])
 const eligible=open(v)&&v.host&&actor.house===v.e.house_scope
 const guestAccounts=eligible?await rows<{guest:string}>(db,"SELECT guest FROM social_guests WHERE reception=$1 AND reply='accepté'",[v.e.event]):[]
 const allowedAccounts=new Set([a.id,...guestAccounts.map(g=>g.guest)])
 const candidates=eligible?(await representatives(db)).filter(p=>allowedAccounts.has(p.account)&&canPrepareCeremony(p)):[]
 const available=await Promise.all(candidates.map(async p=>await mayContact(db,a.id,p.account)&&
   await eventAccess(db,guest({id:p.account,elevated:false},p),v.e.event)?{id:p.person,name:p.name}:null))
 const showQualities=v.host||records.some(r=>mine(r,actor)&&r.state!=='retiré'&&canPrepareCeremony(actor))
 const qualities=showQualities?await rows<{name:string;house_name:string;titled:boolean;represents:boolean}>(db,`SELECT p.sheet->>'nom' name,h.name house_name,
  EXISTS(SELECT FROM titles t WHERE t.house=p.house AND t.person=p.id AND t.ended_at IS NULL) titled,
  EXISTS(SELECT FROM political_seats s WHERE s.holder=p.account) represents
  FROM social_guests g JOIN people p ON p.account=g.guest
  JOIN accounts u ON u.id=p.account JOIN houses h ON h.id=p.house JOIN seats z ON z.account=p.account AND z.house=p.house
  LEFT JOIN gn_guest_options o ON o.event=g.reception AND o.account=g.guest
  WHERE g.reception=$1 AND g.reply='accepté' AND p.state='actif' AND u.verified AND NOT u.suspended AND u.kind<>'npc'
  AND z.state='actif' AND NOT EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=p.id)
  AND ($2 OR o.in_directory OR p.account=$3) ORDER BY titled DESC,represents DESC,name`,[v.e.event,v.host,a.id]):[]
 return {canRequest:eligible,slots:currentSlots.filter(s=>!records.some(r=>r.slot===s.id&&r.state!=='retiré')),candidates:available.filter((x):x is {id:string;name:string}=>x!==null),qualities,
  plans:records.map(r=>{
   const own=mine(r,actor),isHost=v.host&&hosts(r,actor),slot=currentSlots.find(s=>s.id===r.slot)
   const fresh=Boolean(slot&&r.context_hash===contextHash(v,slot))
   const visible=own||isHost&&['transmis','à corriger','validé'].includes(r.state)
   return {id:r.id,slot:currentSlots.find(s=>s.id===r.slot)?.label??'Séquence retirée',preparer:r.preparer_name,request:r.request,state:r.state,revision:r.revision,
    payload:visible?r.payload:null,note:own||isHost?r.decision_note:'',chosen:r.chosen,shared:r.shared,stale:!fresh,
    mayPrepare:own&&canPrepareCeremony(actor)&&open(v)&&['demandé','brouillon','à corriger'].includes(r.state),
    mayTransmit:own&&canPrepareCeremony(actor)&&open(v)&&r.state==='brouillon'&&fresh,
    mayReview:isHost&&open(v)&&r.state==='transmis',mayWithdraw:r.state!=='retiré'&&(isHost||own&&r.state!=='validé')}
  })}
}
export async function ceremonyEvents(db:Db,a:Actor){
 const actor=await representative(db,a.id)
 if(!actor||!await economyTest(db))return []
 const events=await rows<{id:string;title:string;starts_at:Date;host:boolean}>(db,`SELECT r.id,r.title,r.starts_at,r.host=$1 host FROM social_receptions r JOIN gn_events e ON e.event=r.id
 WHERE (r.host=$1 AND e.house_scope=$2 AND e.state IN ('brouillon','publié') AND e.ends_at>now())
 OR EXISTS(SELECT FROM ceremony_plans_v64 p WHERE p.event=r.id AND p.preparer_person=$3 AND p.preparer_account=$1 AND p.preparer_house=$2 AND p.state<>'retiré')
 ORDER BY r.starts_at,r.id`,[a.id,actor.house,actor.person])
 const visible=await Promise.all(events.map(async e=>(await eventAccess(db,guest(a,actor),e.id))?.admitted?e:null))
 return visible.filter((e):e is NonNullable<typeof e>=>e!==null)
}
