import { allowed, audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { representative, type Representative } from './representation'
import { canDraftEtiquette } from './ceremonial-rules'
import { uuid } from './professional'
type Custom={
 id:string;previous:string|null;proposer_person:string;proposer_account:string;proposer_house:string;proposer_name:string;
 topic:string;suggestion:string;basis:string;state:'proposée'|'brouillon'|'soumise'|'à corriger'|'publiée'|'refusée'|'retirée'|'remplacée';revision:number;
 writer_person:string|null;writer_account:string|null;writer_house:string|null;writer_name:string|null;
 title:string;body:string;source:string;reviewer_account:string|null;reviewer_name:string|null;decision_note:string;published_at:Date|null;updated_at:Date
}
const proposer=(r:Custom,p:Representative)=>r.proposer_person===p.person&&r.proposer_account===p.account&&r.proposer_house===p.house
const writer=(r:Custom,p:Representative)=>r.writer_person===p.person&&r.writer_account===p.account&&r.writer_house===p.house
const editable=(r:Custom)=>['proposée','brouillon','à corriger'].includes(r.state)
const independent=(r:Custom,a:Actor)=>a.id!==r.writer_account&&a.id!==r.proposer_account
const isPublic=(r:Custom)=>r.state==='publiée'||r.state==='remplacée'
async function archive(db:Db,a:Actor,id:string,op:string){
 await db.query(`INSERT INTO court_custom_history_v64(custom,revision,actor,action,record)
  SELECT id,revision,$2,$3,to_jsonb(c) FROM court_customs_v64 c WHERE id=$1`,[id,a.id,op])
 await audit(db,a.id,'étiquette.'+op,id)
}
async function checkPrevious(db:Db,previous:string|null){
 if(!previous)return
 requireThat(await one(db,"SELECT 1 FROM court_customs_v64 WHERE id=$1 AND state='publiée' FOR UPDATE",[previous]),
  'étiquette-version','Cette règle a déjà été remplacée. Proposez une modification de la version en vigueur.')
}
export async function courtCustomAction(db:Db,a:Actor,f:Fields){
 const actor=await representative(db,a.id)
 requireThat(actor,'étiquette-accès','Un personnage actif est nécessaire.')
 const id=uuid(f.id).toLowerCase(),op=f.operation
 if(op==='proposer'){
  const previous=f.precedent?uuid(f.precedent).toLowerCase():null
  await checkPrevious(db,previous)
  const inserted=await one(db,`INSERT INTO court_customs_v64(id,previous,proposer_person,proposer_account,proposer_house,proposer_name,topic,suggestion,basis)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING RETURNING id`,
   [id,previous,actor.person,a.id,actor.house,actor.name,field(f,'titre',140),field(f,'suggestion',2500),field(f,'source',1200,false)])
  requireThat(inserted,'étiquette-référence','Cette proposition existe déjà.')
  await archive(db,a,id,'proposer')
  return
 }
 const r=await one<Custom>(db,'SELECT * FROM court_customs_v64 WHERE id=$1 FOR UPDATE',[id])
 const guardian=canDraftEtiquette(actor),reviewer=await allowed(db,a,'éditer','archives')
 requireThat(r&&(proposer(r,actor)||writer(r,actor)||guardian&&r.state==='proposée'||reviewer&&r.state==='soumise'),'étiquette-accès','Cette proposition est indisponible.')
 requireThat(String(r.revision)===f.version,'étiquette-version','Le dossier a changé. Rechargez sa dernière version.')
 if(op==='retirer'){
  requireThat(['proposée','brouillon','à corriger','soumise'].includes(r.state)&&(proposer(r,actor)||writer(r,actor)),'étiquette-état','Cette proposition ne peut plus être retirée par ce personnage.')
  await db.query("UPDATE court_customs_v64 SET state='retirée',revision=revision+1,updated_at=now() WHERE id=$1",[id])
 }else if(op==='rédiger'){
  requireThat(guardian&&editable(r)&&(r.state==='proposée'||writer(r,actor)),'étiquette-gardien','Seul un Gardien des Cérémonials possédant Protocole peut rédiger une règle d’étiquette.')
  await checkPrevious(db,r.previous)
  await db.query(`UPDATE court_customs_v64 SET writer_person=$2,writer_account=$3,writer_house=$4,writer_name=$5,title=$6,body=$7,source=$8,
   state='brouillon',reviewer_account=NULL,reviewer_name=NULL,revision=revision+1,updated_at=now() WHERE id=$1`,
   [id,actor.person,a.id,actor.house,actor.name,field(f,'titre',140),field(f,'texte',5000),field(f,'source',1200)])
 }else if(op==='soumettre'){
  requireThat(guardian&&writer(r,actor)&&r.state==='brouillon','étiquette-gardien','Le Gardien auteur doit soumettre sa version.')
  await checkPrevious(db,r.previous)
  await db.query("UPDATE court_customs_v64 SET state='soumise',decision_note='',revision=revision+1,updated_at=now() WHERE id=$1",[id])
 }else{
  requireThat(reviewer&&independent(r,a)&&r.state==='soumise','étiquette-relecture','Un autre éditeur mandaté des Archives, indépendant du proposant et du rédacteur, doit examiner cette règle.')
  if(op==='publier'){
   requireThat(f.confirmer==='oui','étiquette-confirmation','Confirmez la publication de la règle.')
   const author=r.writer_account?await representative(db,r.writer_account):undefined
   requireThat(author&&writer(r,author)&&canDraftEtiquette(author),'étiquette-gardien','Le Gardien auteur doit encore être habilité.')
   await checkPrevious(db,r.previous)
   if(r.previous){
    await db.query("UPDATE court_customs_v64 SET state='remplacée',revision=revision+1,updated_at=now() WHERE id=$1",[r.previous])
    await archive(db,a,r.previous,'remplacer')
   }
   await db.query("UPDATE court_customs_v64 SET state='publiée',reviewer_account=$2,reviewer_name=$3,published_at=now(),decision_note='',revision=revision+1,updated_at=now() WHERE id=$1",[id,a.id,actor.name])
  }else{
   requireThat(op==='corriger'||op==='refuser','étiquette-état','Choisissez une décision de relecture.')
   await db.query("UPDATE court_customs_v64 SET state=$2,reviewer_account=$3,reviewer_name=$4,decision_note=$5,revision=revision+1,updated_at=now() WHERE id=$1",
    [id,op==='corriger'?'à corriger':'refusée',a.id,actor.name,field(f,'motif',1600)])
  }
  if(r.writer_account){
   const author=await representative(db,r.writer_account)
   if(author&&writer(r,author))await notify(db,r.writer_account,'Votre proposition de règle d’étiquette a reçu une décision. Consultez le registre.')
  }
 }
 await archive(db,a,id,op)
}
export async function courtCustomDesk(db:Db,a:Actor){
 const actor=await representative(db,a.id)
 if(!actor)return null
 const guardian=canDraftEtiquette(actor),reviewer=await allowed(db,a,'éditer','archives')
 const rules=await rows<{id:string;previous:string|null;title:string;body:string;source:string;writer_name:string;reviewer_name:string;published_at:Date;state:'publiée'|'remplacée'}>(db,`
  SELECT id,previous,title,body,source,writer_name,reviewer_name,published_at,state FROM court_customs_v64
  WHERE state IN ('publiée','remplacée') ORDER BY (state='publiée') DESC,published_at DESC,id`)
 const records=await rows<Custom>(db,`SELECT * FROM court_customs_v64 c
  WHERE c.proposer_person=$1 AND c.proposer_account=$2 AND c.proposer_house=$3
   OR c.writer_person=$1 AND c.writer_account=$2 AND c.writer_house=$3
   OR $4 AND c.state='proposée' OR $5 AND c.state='soumise'
  ORDER BY updated_at DESC,id`,[actor.person,a.id,actor.house,guardian,reviewer])
 return {guardian,reviewer,rules,records:records.map(r=>{
  const own=proposer(r,actor),author=writer(r,actor),canReview=reviewer&&independent(r,a)&&r.state==='soumise'
  const mayReadDraft=author||reviewer&&r.state==='soumise'||isPublic(r)
  return {id:r.id,previous:r.previous,topic:r.topic,suggestion:r.suggestion,basis:r.basis,proposer:r.proposer_name,
   state:r.state,revision:r.revision,writer:r.writer_name,title:mayReadDraft?r.title:'',body:mayReadDraft?r.body:'',source:mayReadDraft?r.source:'',
   note:author||canReview?r.decision_note:'',mayWrite:guardian&&editable(r)&&(r.state==='proposée'||author),
   maySubmit:guardian&&author&&r.state==='brouillon',mayReview:canReview,
   mayWithdraw:(own||author)&&['proposée','brouillon','à corriger','soumise'].includes(r.state)}
 })}
}
