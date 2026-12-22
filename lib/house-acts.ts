import { effectiveMandatesSql } from './house-mandates'
import { randomUUID } from 'node:crypto'
import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, economyTest, latestCycle, openForOrders } from './economy-ledger'
import { freightOrder, localFreightDepots } from './economy-freight'
import { marketOrder, publicDepots, supplyOrProject } from './economy-orders'
import { canConvene, member, politicalAction } from './politics'
import { materials } from './economy-rules'
import { activeHouseMemberSql } from './feudal-v54'
import { budgetFields, canPrepareHouseAct, houseActFreight, houseActGroup, houseActKinds, houseActModel, type BudgetDraft, type HouseActGroup, type HouseActKind, type HouseActPayload, type HouseActState } from './house-act-rules'

type Draft={
 id:string;house:string;cycle:number|null;author_person:string;author_account:string;author_name:string;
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
async function targets(db:Db,house:string,group:HouseActGroup='intendance'){
 if(group==='diplomatie')return {worlds:[],depots:[],markets:[],partners:await rows<{id:string;name:string}>(db,"SELECT id,name FROM houses WHERE id<>$1 AND listed AND state IN ('reconnu','historique') ORDER BY name,id",[house])}
 const [worlds,depots,known]=await Promise.all([
  rows<{id:string;name:string}>(db,'SELECT id,name FROM fiefs WHERE holder=$1 AND controller=$1 ORDER BY name,id',[house]),
  localFreightDepots(db,house),publicDepots(db),
 ])
 const markets=await rows<{id:string;name:string}>(db,'SELECT id,name FROM fiefs WHERE id=ANY($1::text[]) ORDER BY name,id',[known])
 return {worlds,depots,markets,partners:[]}
}
async function reviewerRights(db:Db,a:Actor,m:Member){
 const current=await member(db,a.id)
 const finance=(await authority(db,a,m.house)).manage
 const council=Boolean(current&&current.house===m.house&&await canConvene(db,a,{house:m.house,lord:current.lord}))
 return {finance,council}
}
const mayReview=(rights:{finance:boolean;council:boolean},kind:HouseActKind)=>kind==='alliance'?rights.council:rights.finance
const canSign=(rights:{finance:boolean;council:boolean},m:Member,kind:HouseActKind)=>mayReview(rights,kind)&&(kind!=='vente'||m.skills.includes('NEGOCE'))
function bounded(raw:string,minimum=0,maximum=1000000){
 const n=Number(raw)
 requireThat(typeof raw==='string'&&/^[0-9]+$/.test(raw)&&Number.isSafeInteger(n)&&n>=minimum&&n<=maximum,'acte-montant','Choisissez un montant entier dans la limite indiquée.')
 return String(n)
}
// Only the requested model, own fief and local cargo are accepted. No arbitrary
// action names, accounts, prices or hidden financial data are accepted from the client.
async function draftContent(db:Db,house:string,kind:HouseActKind,f:Fields,cycle:number|null){
 const rationale=field(f,'motif',1600)
 if(kind==='budget'){
  requireThat(cycle!==null,'cycle','Un cycle économique est nécessaire.')
  const titre=field(f,'titre',140)
  const periode=bounded(f.periode,cycle,cycle+1)
  const entries=Object.fromEntries(budgetFields.map(([k])=>[k,bounded(f[k])])) as Pick<BudgetDraft,typeof budgetFields[number][0]>
  return {payload:{titre,periode,...entries} as BudgetDraft,label:'Budget prévisionnel · '+titre+' · cycle '+periode,rationale}
 }
 const {worlds,depots,markets,partners}=await targets(db,house,houseActGroup(kind))
 if(kind==='alliance'){
  const partner=partners.find(p=>p.id===f.maison)
  requireThat(partner,'acte-cible','Choisissez une autre Maison reconnue et publique.')
  const titre=field(f,'titre',140),texte=field(f,'texte',10000)
  return {payload:{maison:partner.id,titre,texte} as HouseActPayload,label:'Projet de traité · '+partner.name+' · '+titre,rationale}
 }
 if(kind==='vente'){
  const market=markets.find(w=>w.id===f.fief),asset=f.matière as typeof materials[number]
  requireThat(market&&materials.includes(asset),'acte-cible','Choisissez un dépôt publié et une matière reconnue.')
  const quantité=bounded(f.quantité,1,2147483647),prix=bounded(f.prix,1,2147483647)
  return {payload:{fief:market.id,matière:asset,quantité,prix} as HouseActPayload,label:'Offre collective · '+market.name+' · '+quantité+' '+asset,rationale}
 }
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
export async function houseReviewers(db:Db,house:string,role:string,negotiators=false){
 return rows<{account:string}>(db,`SELECT DISTINCT p.account FROM people p JOIN accounts a ON a.id=p.account
  JOIN seats s ON s.account=p.account AND s.house=p.house
  WHERE p.house=$1 AND p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended AND a.kind<>'npc'
  AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions x WHERE x.person=p.id)
  AND (($3 AND 'NEGOCE'=ANY(p.skills)) OR EXISTS(SELECT 1 FROM titles t WHERE t.house=p.house AND t.person=p.id AND t.ended_at IS NULL)
    OR EXISTS(SELECT 1 FROM ${effectiveMandatesSql} m WHERE m.account=p.account AND m.scope=p.house AND m.role=$2))`,[house,role,negotiators])
}
async function notifyReviewers(db:Db,d:Draft){
 const recipients=await houseReviewers(db,d.house,d.kind==='alliance'?'conseiller':'intendance')
 for(const p of recipients)if(p.account!==d.author_account)await db.query('INSERT INTO notifications(account,body) VALUES($1,$2)',[p.account,d.kind==='alliance'?'Un projet de traité attend votre examen dans Ma Maison → Conseil → Diplomatie.':'Un projet attend votre décision dans Ma Maison → Intendance → Actes à signer.'])
}
async function notifyAuthor(db:Db,d:Draft,message:string){
 // A reassigned character must not route a new confidential notification to an old account.
 if(await one(db,activeHouseMemberSql,[d.author_account,d.house])&&
   await one(db,'SELECT 1 FROM people WHERE id=$1 AND account=$2 AND house=$3',[d.author_person,d.author_account,d.house]))
  await db.query('INSERT INTO notifications(account,body) VALUES($1,$2)',[d.author_account,message])
}
export async function houseActAction(db:Db,a:Actor,f:Fields){
 const m=await houseActor(db,a)
 requireThat(m,'personnage','Un personnage actif de la Maison est nécessaire.')
 const id=(f.id||'').toLowerCase(),op=f.operation
 requireThat(uuidPattern.test(id),'acte-référence','Rechargez le registre.')
 const rights=await reviewerRights(db,a,m)
 const old=await one<Draft>(db,'SELECT * FROM house_act_drafts_v64 WHERE id=$1 AND house=$2 FOR UPDATE',[id,m.house])
 if(op==='créer'){
  requireThat(!old,'acte-référence','Cette référence existe déjà. Retrouvez le dossier dans le registre.')
  requireThat((houseActKinds as readonly string[]).includes(f.type),'acte-type','Choisissez un type d’acte reconnu.')
  const kind=f.type as HouseActKind
  requireThat(canPrepareHouseAct(m.skills,kind),'acte-compétence','La compétence de préparation est nécessaire.')
  const cycle=kind==='alliance'?null:await openForOrders(db,Number(f.cycle))
  const data=await draftContent(db,m.house,kind,f,cycle)
  await db.query(`INSERT INTO house_act_drafts_v64(id,house,cycle,author_person,author_account,author_name,kind,payload,label,rationale)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,m.house,cycle,m.id,a.id,m.name,kind,JSON.stringify(data.payload),data.label,data.rationale])
  await archive(db,a,id,'créer')
  return houseActGroup(kind)
 }
 requireThat(old&&(owns(old,a,m)||mayReview(rights,old.kind)&&shared(old)),'acte-acces','Ce dossier est indisponible.')
 if(old.kind!=='alliance')requireThat(await economyTest(db),'campagne','Le registre économique est fermé.')
 const revision=Number(f.version)
 // Replayed signature cannot create another order or reserve another fare.
 if(op==='signer'&&old.state==='signé'&&old.signer_account===a.id&&old.signer_person===m.id&&canSign(rights,m,old.kind)&&revision===old.revision-1&&f.confirmer==='oui')return houseActGroup(old.kind)
 requireThat(Number.isSafeInteger(revision)&&revision===old.revision,'acte-version','Le dossier a changé. Relisez sa dernière version.')
 const isAuthor=owns(old,a,m)
 if(op==='retirer'){
  requireThat(isAuthor&&['brouillon','transmis','à corriger'].includes(old.state),'acte-etat','Ce dossier ne peut plus être retiré.')
  await db.query("UPDATE house_act_drafts_v64 SET state='retiré',revision=revision+1,updated_at=now() WHERE id=$1",[id])
  await archive(db,a,id,'retirer')
  return houseActGroup(old.kind)
 }
 if(old.kind!=='alliance')await openForOrders(db,old.cycle!)
 if(op==='modifier'||op==='transmettre'){
  requireThat(isAuthor&&['brouillon','à corriger'].includes(old.state),'acte-etat','Seul l’auteur peut reprendre un brouillon ou une correction demandée.')
  requireThat(canPrepareHouseAct(m.skills,old.kind),'acte-compétence','La compétence de préparation doit encore être acquise.')
  if(op==='modifier'){
   const data=await draftContent(db,m.house,old.kind,f,old.cycle)
   await db.query(`UPDATE house_act_drafts_v64 SET payload=$2,label=$3,rationale=$4,state='brouillon',submitted_at=NULL,decision_note='',revision=revision+1,updated_at=now() WHERE id=$1`,[id,JSON.stringify(data.payload),data.label,data.rationale])
   await archive(db,a,id,'modifier')
  }else{
   // Recheck target eligibility at submission, not financial or confidential stocks.
   await draftContent(db,m.house,old.kind,{...old.payload,motif:old.rationale},old.cycle)
   await db.query("UPDATE house_act_drafts_v64 SET state='transmis',submitted_at=now(),decision_note='',revision=revision+1,updated_at=now() WHERE id=$1",[id])
   await archive(db,a,id,'transmettre')
   await notifyReviewers(db,old)
  }
  return houseActGroup(old.kind)
 }
 requireThat(mayReview(rights,old.kind)&&old.state==='transmis','acte-signature','L’autorité compétente en exercice doit examiner un dossier transmis.')
 if(op==='examiner'){
  requireThat(f.choix==='corriger'||f.choix==='refuser','acte-etat','Choisissez une décision.')
  const note=field(f,'motif',1000)
  await db.query('UPDATE house_act_drafts_v64 SET state=$2,decision_note=$3,revision=revision+1,updated_at=now() WHERE id=$1',[id,f.choix==='corriger'?'à corriger':'refusé',note])
  await archive(db,a,id,f.choix)
  await notifyAuthor(db,old,'Votre projet a reçu une décision. Consultez le registre des actes.')
  return houseActGroup(old.kind)
 }
 requireThat(op==='signer'&&f.confirmer==='oui'&&canSign(rights,m,old.kind),'acte-signature',old.kind==='vente'?'La signature de l’offre exige l’intendance et Négoce.':'Confirmez expressément l’inscription de ce projet.')
 const author=await houseActor(db,{id:old.author_account,elevated:false})
 requireThat(author&&author.id===old.author_person&&author.house===old.house&&canPrepareHouseAct(author.skills,old.kind),'acte-auteur','L’auteur doit encore être habilité dans cette Maison.')
 const data=await draftContent(db,m.house,old.kind,{...old.payload,motif:old.rationale},old.cycle)
 // Only the stored, reviewed data are forwarded. The engine is invoked as the
 // signer, never as the preparer. A fresh server reference avoids collisions.
 const execution=old.kind==='budget'?old.id:randomUUID()
 const fields:Fields={...data.payload,cycle:String(old.cycle),id:execution}
 if(old.kind==='construction')await supplyOrProject(db,a,{...fields,operation:'projet'})
 else if(old.kind==='convoi')await freightOrder(db,a,{...fields,operation:'préparer'})
 else if(old.kind==='vente')await marketOrder(db,a,{...fields,operation:'offrir',compte:'maison'})
 else if(old.kind==='alliance')await politicalAction(db,a,{...fields,operation:'proposer',type:'alliance',document:execution})
 // Budget : son approbation constitue un document de référence, sans écriture
 // dans le journal financier ni injection d'un montant dans les prévisions calculées.
 await db.query(`UPDATE house_act_drafts_v64 SET state='signé',signer_account=$2,signer_person=$3,signer_name=$4,execution_id=$5,
  decision_note='',revision=revision+1,updated_at=now() WHERE id=$1`,[id,a.id,m.id,m.name,execution])
 await archive(db,a,id,'signer')
 await notifyAuthor(db,old,old.kind==='alliance'?'Votre projet a été approuvé pour délibération. Les Conseils doivent encore statuer.':old.kind==='budget'?'Votre prévision budgétaire a été approuvée. Elle ne constitue pas un ordre de dépense.':'Votre acte d’intendance a été signé et inscrit au cycle. Consultez son suivi.')
 return houseActGroup(old.kind)
}
export async function houseActDesk(db:Db,a:Actor,group:HouseActGroup='intendance',includeTargets=true){
 if(group==='intendance'&&!await economyTest(db))return null
 const m=await houseActor(db,a)
 if(!m)return null
 const [rights,cycle]=await Promise.all([reviewerRights(db,a,m),latestCycle(db)])
 const scope=houseActKinds.filter(kind=>houseActGroup(kind)===group)
 const kinds=scope.filter(kind=>canPrepareHouseAct(m.skills,kind))
 const manage=group==='diplomatie'?rights.council:rights.finance
 const list=await rows<Draft & {motor_state:string|null;motor_reason:string|null}>(db,`SELECT d.*,CASE WHEN d.kind='budget' AND d.state='signé' THEN 'prévision approuvée' ELSE coalesce(p.state,c.state,o.state,t.state) END motor_state,
  CASE WHEN $4 THEN coalesce(p.reason,c.reason,t.reason) END motor_reason
  FROM house_act_drafts_v64 d LEFT JOIN eco_projects p ON d.kind='construction' AND p.id=d.execution_id AND p.house=d.house
  LEFT JOIN eco_freight c ON d.kind='convoi' AND c.id=d.execution_id AND c.house=d.house
  LEFT JOIN eco_offers o ON d.kind='vente' AND o.id=d.execution_id AND o.seller='maison:'||d.house
  LEFT JOIN political_texts t ON d.kind='alliance' AND t.id=d.execution_id AND t.first_house=d.house
  WHERE d.house=$1 AND d.kind=ANY($5::text[]) AND (d.author_person=$2 AND d.author_account=$3 OR $4 AND d.submitted_at IS NOT NULL AND d.state<>'brouillon')
  ORDER BY (d.state='transmis') DESC,d.updated_at DESC,d.id`,[m.house,m.id,a.id,manage,scope])
 const source=includeTargets&&(group==='diplomatie'||cycle?.trading)&&kinds.length?await targets(db,m.house,group):{worlds:[],depots:[],markets:[],partners:[]}
 return {cycle,manage,kinds,group,...source,records:list.map(d=>({...d,own:owns(d,a,m),maySign:canSign(rights,m,d.kind),open:d.kind==='alliance'||Boolean(cycle?.trading&&cycle.number===d.cycle)}))}
}
/** Les prévisions approuvées sont consultables par les lecteurs du budget
 * existant. Les versions privées et les motifs de correction ne sont pas inclus. */
export async function approvedHouseBudgets(db:Db,a:Actor,house:string){
 if(!await economyTest(db)||!(await authority(db,a,house)).read)return []
 return rows<{id:string;payload:BudgetDraft;author_name:string;signer_name:string;updated_at:Date}>(db,`SELECT id,payload,author_name,signer_name,updated_at FROM house_act_drafts_v64
 WHERE house=$1 AND kind='budget' AND state='signé' ORDER BY updated_at DESC,id`,[house])
}
