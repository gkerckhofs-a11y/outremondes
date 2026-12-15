import { randomUUID } from 'node:crypto'
import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, economyTest, latestCycle, openForOrders } from './economy-ledger'
import { freightOrder, localFreightDepots } from './economy-freight'
import { supplyOrProject } from './economy-orders'
import { activeHouseMemberSql } from './feudal-v54'
import { canPrepareHouseAct, houseActFreight, houseActKinds, houseActModel, type HouseActKind, type HouseActPayload, type HouseActState } from './house-act-rules'

type Draft={
 id:string;house:string;cycle:number;author_person:string;author_account:string;author_name:string;
 kind:HouseActKind;payload:HouseActPayload;label:string;rationale:string;state:HouseActState;
 revision:number;submitted_at:Date|null;decision_note:string;signer_account:string|null;
 signer_person:string|null;signer_name:string|null;execution_id:string|null;updated_at:Date;
}
type Member={id:string;house:string;skills:string[];name:string}
const uuidPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
async function houseActor(db:Db,a:Actor):Promise<Member|undefined>{
 const m=await activeMember(db,a.id)
 if(!m||!await one(db,activeHouseMemberSql,[a.id,m.house]))return undefined
 const p=await one<{name:string}>(db,"SELECT coalesce(nullif(btrim(sheet->>'nom'),''),'Personnage') name FROM people WHERE id=$1",[m.id])
 return p?{id:m.id,house:m.house,skills:m.skills,name:p.name}:undefined
}
const owns=(d:Draft,a:Actor,m:Member)=>d.author_person===m.id&&d.author_account===a.id
const shared=(d:Draft)=>Boolean(d.submitted_at)&&d.state!=='brouillon'
async function targets(db:Db,house:string){
 const [worlds,depots]=await Promise.all([
  rows<{id:string;name:string}>(db,'SELECT id,name FROM fiefs WHERE holder=$1 AND controller=$1 ORDER BY name,id',[house]),
  localFreightDepots(db,house),
 ])
 return {worlds,depots}
}
// Only the requested model, own fief and local cargo are accepted. No arbitrary
// action names, accounts, prices or hidden financial data are accepted from the client.
async function draftContent(db:Db,house:string,kind:HouseActKind,f:Fields){
 const rationale=field(f,'motif',1600)
 const {worlds,depots}=await targets(db,house)
 if(kind==='construction'){
  const model=houseActModel(field(f,'modèle',100))
  const world=worlds.find(w=>w.id===f.fief)
  requireThat(model&&world,'acte-cible','Choisissez un ouvrage connu et un fief titré et contrôlé par votre Maison.')
  return {payload:{fief:world.id,modèle:model.id} as HouseActPayload,label:model.label+' · '+world.name,rationale}
 }
 const origin=depots.find(w=>w.source&&w.id===f.origine)
 const destination=depots.find(w=>w.id===f.destination)
 requireThat(origin&&destination&&origin.id!==destination.id&&origin.system_name===destination.system_name,'acte-cible','Choisissez deux dépôts admissibles dans le même système.')
 const amounts=[f.v,f.a,f.n]
 requireThat(amounts.every(x=>typeof x==='string'&&/^[0-8]$/.test(x)),'acte-cargaison','Indiquez les quantités entières prévues.')
 const sum=amounts.reduce((n,x)=>n+Number(x),0)
 requireThat(sum>0&&sum<=houseActFreight.capacity,'acte-cargaison','La cargaison doit comprendre de une à huit unités.')
 return {payload:{origine:origin.id,destination:destination.id,v:f.v,a:f.a,n:f.n} as HouseActPayload,label:'Convoi · '+origin.name+' → '+destination.name,rationale}
}
async function archive(db:Db,a:Actor,id:string,action:string){
 await db.query(`INSERT INTO house_act_history_v64(draft,revision,actor,action,record)
  SELECT id,revision,$2,$3,to_jsonb(d) FROM house_act_drafts_v64 d WHERE id=$1`,[id,a.id,action])
 // No dossier text, cargo, hidden site or financial details in the general audit journal.
 await audit(db,a.id,'intendance.acte.'+action,id)
}
async function notifyReviewers(db:Db,d:Draft){
 const recipients=await rows<{account:string}>(db,`SELECT DISTINCT p.account FROM people p JOIN accounts a ON a.id=p.account
  JOIN seats s ON s.account=p.account AND s.house=p.house
  WHERE p.house=$1 AND p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended AND a.kind<>'npc'
  AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions x WHERE x.person=p.id)
  AND (EXISTS(SELECT 1 FROM titles t WHERE t.house=p.house AND t.person=p.id AND t.ended_at IS NULL)
    OR EXISTS(SELECT 1 FROM mandates m WHERE m.account=p.account AND m.scope=p.house AND m.role='intendance'))`,[d.house])
 for(const p of recipients)if(p.account!==d.author_account)await db.query('INSERT INTO notifications(account,body) VALUES($1,$2)',[p.account,'Un projet attend votre décision dans Ma Maison → Intendance → Actes à signer.'])
}
async function notifyAuthor(db:Db,d:Draft,message:string){
 // A reassigned character must not route a new confidential notification to an old account.
 if(await one(db,activeHouseMemberSql,[d.author_account,d.house])&&
   await one(db,'SELECT 1 FROM people WHERE id=$1 AND account=$2 AND house=$3',[d.author_person,d.author_account,d.house]))
  await db.query('INSERT INTO notifications(account,body) VALUES($1,$2)',[d.author_account,message])
}
export async function houseActAction(db:Db,a:Actor,f:Fields){
 requireThat(await economyTest(db),'campagne','Le registre des actes économiques est fermé.')
 const m=await houseActor(db,a)
 requireThat(m,'personnage','Un personnage actif de la Maison est nécessaire.')
 const id=(f.id||'').toLowerCase(),op=f.operation
 requireThat(uuidPattern.test(id),'acte-référence','Rechargez le registre.')
 const rights=await authority(db,a,m.house)
 const old=await one<Draft>(db,'SELECT * FROM house_act_drafts_v64 WHERE id=$1 AND house=$2 FOR UPDATE',[id,m.house])
 if(op==='créer'){
  requireThat(!old,'acte-référence','Cette référence existe déjà. Retrouvez le dossier dans le registre.')
  requireThat((houseActKinds as readonly string[]).includes(f.type),'acte-type','Choisissez un type d’acte reconnu.')
  const kind=f.type as HouseActKind
  requireThat(canPrepareHouseAct(m.skills,kind),'acte-compétence','La compétence de préparation est nécessaire.')
  const cycle=await openForOrders(db,Number(f.cycle))
  const data=await draftContent(db,m.house,kind,f)
  await db.query(`INSERT INTO house_act_drafts_v64(id,house,cycle,author_person,author_account,author_name,kind,payload,label,rationale)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,m.house,cycle,m.id,a.id,m.name,kind,JSON.stringify(data.payload),data.label,data.rationale])
  await archive(db,a,id,'créer')
  return
 }
 requireThat(old&&(owns(old,a,m)||rights.manage&&shared(old)),'acte-acces','Ce dossier est indisponible.')
 const revision=Number(f.version)
 // Replayed signature cannot create another order or reserve another fare.
 if(op==='signer'&&old.state==='signé'&&old.signer_account===a.id&&old.signer_person===m.id&&rights.manage&&revision===old.revision-1&&f.confirmer==='oui')return
 requireThat(Number.isSafeInteger(revision)&&revision===old.revision,'acte-version','Le dossier a changé. Relisez sa dernière version.')
 const isAuthor=owns(old,a,m)
 if(op==='retirer'){
  requireThat(isAuthor&&['brouillon','transmis','à corriger'].includes(old.state),'acte-etat','Ce dossier ne peut plus être retiré.')
  await db.query("UPDATE house_act_drafts_v64 SET state='retiré',revision=revision+1,updated_at=now() WHERE id=$1",[id])
  await archive(db,a,id,'retirer')
  return
 }
 await openForOrders(db,old.cycle)
 if(op==='modifier'||op==='transmettre'){
  requireThat(isAuthor&&['brouillon','à corriger'].includes(old.state),'acte-etat','Seul l’auteur peut reprendre un brouillon ou une correction demandée.')
  requireThat(canPrepareHouseAct(m.skills,old.kind),'acte-compétence','La compétence de préparation doit encore être acquise.')
  if(op==='modifier'){
   const data=await draftContent(db,m.house,old.kind,f)
   await db.query(`UPDATE house_act_drafts_v64 SET payload=$2,label=$3,rationale=$4,state='brouillon',submitted_at=NULL,decision_note='',revision=revision+1,updated_at=now() WHERE id=$1`,[id,JSON.stringify(data.payload),data.label,data.rationale])
   await archive(db,a,id,'modifier')
  }else{
   // Recheck target eligibility at submission, not financial or confidential stocks.
   await draftContent(db,m.house,old.kind,{...old.payload,motif:old.rationale})
   await db.query("UPDATE house_act_drafts_v64 SET state='transmis',submitted_at=now(),decision_note='',revision=revision+1,updated_at=now() WHERE id=$1",[id])
   await archive(db,a,id,'transmettre')
   await notifyReviewers(db,old)
  }
  return
 }
 requireThat(rights.manage&&old.state==='transmis','acte-signature','Le titulaire ou un mandataire d’intendance en exercice doit examiner un dossier transmis.')
 if(op==='examiner'){
  requireThat(f.choix==='corriger'||f.choix==='refuser','acte-etat','Choisissez une décision.')
  const note=field(f,'motif',1000)
  await db.query('UPDATE house_act_drafts_v64 SET state=$2,decision_note=$3,revision=revision+1,updated_at=now() WHERE id=$1',[id,f.choix==='corriger'?'à corriger':'refusé',note])
  await archive(db,a,id,f.choix)
  await notifyAuthor(db,old,'Votre projet d’intendance a reçu une décision. Consultez le registre des actes.')
  return
 }
 requireThat(op==='signer'&&f.confirmer==='oui','acte-signature','Confirmez expressément l’inscription de ce projet.')
 const author=await houseActor(db,{id:old.author_account,elevated:false})
 requireThat(author&&author.id===old.author_person&&author.house===old.house&&canPrepareHouseAct(author.skills,old.kind),'acte-auteur','L’auteur doit encore être habilité dans cette Maison.')
 const data=await draftContent(db,m.house,old.kind,{...old.payload,motif:old.rationale})
 // Only the stored, reviewed data are forwarded. The engine is invoked as the
 // signer, never as the preparer. A fresh server reference avoids collisions.
 const execution=randomUUID()
 const fields:Fields={...data.payload,cycle:String(old.cycle),id:execution,operation:old.kind==='construction'?'projet':'préparer'}
 if(old.kind==='construction')await supplyOrProject(db,a,fields)
 else await freightOrder(db,a,fields)
 await db.query(`UPDATE house_act_drafts_v64 SET state='signé',signer_account=$2,signer_person=$3,signer_name=$4,execution_id=$5,
  decision_note='',revision=revision+1,updated_at=now() WHERE id=$1`,[id,a.id,m.id,m.name,execution])
 await archive(db,a,id,'signer')
 await notifyAuthor(db,old,'Votre acte d’intendance a été signé et inscrit au cycle. Consultez son suivi.')
}
export async function houseActDesk(db:Db,a:Actor){
 if(!await economyTest(db))return null
 const m=await houseActor(db,a)
 if(!m)return null
 const [rights,cycle]=await Promise.all([authority(db,a,m.house),latestCycle(db)])
 const kinds=houseActKinds.filter(kind=>canPrepareHouseAct(m.skills,kind))
 const list=await rows<Draft & {motor_state:string|null;motor_reason:string|null}>(db,`SELECT d.*,coalesce(p.state,c.state) motor_state,
  CASE WHEN $4 THEN coalesce(p.reason,c.reason) END motor_reason
  FROM house_act_drafts_v64 d LEFT JOIN eco_projects p ON p.id=d.execution_id AND p.house=d.house
  LEFT JOIN eco_freight c ON c.id=d.execution_id AND c.house=d.house
  WHERE d.house=$1 AND (d.author_person=$2 AND d.author_account=$3 OR $4 AND d.submitted_at IS NOT NULL AND d.state<>'brouillon')
  ORDER BY (d.state='transmis') DESC,d.updated_at DESC,d.id`,[m.house,m.id,a.id,rights.manage])
 const source=cycle?.trading&&kinds.length?await targets(db,m.house):{worlds:[],depots:[]}
 return {cycle,manage:rights.manage,kinds,...source,records:list.map(d=>({...d,own:owns(d,a,m),open:Boolean(cycle?.trading&&cycle.number===d.cycle)}))}
}
