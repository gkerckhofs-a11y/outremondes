import { audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields } from './db'
import { economyTest } from './economy-ledger'
import { mayContact,uuid,type Professional } from './professional'
import { fencingSchools,folding,advancedBottes,fencingPolicy } from './escrime-catalogue'
import { assertFundingOpen,cancelDuelFunding,checkFencingStake,fencingAmount,reserveDuelPatron,reserveDuelStakes,settleDuelFunding,verifyDuelFunding,type DuelFunding } from './escrime-aura'
export type FencingSchool={id:string;name:string;virtue:string;house?:string;planet?:string;heading?:string;lore?:string;weapon?:string;style?:string}
export type Grade={id:string;person:string;school:string;grade:number;source_school:string|null;new_name:string|null;credo:string|null;proof:string;state:string;reviewer:string|null;reason:string|null}
export type Duel=DuelFunding&{id:string;proposer:string;invited:string;title:string;terms:string;format:string;state:string;authorization_note:string|null;resolution:string|null;winner:string|null;proposer_botte:string|null;invited_botte:string|null;proposer_botte_used:boolean;invited_botte_used:boolean;proposer_name?:string;invited_name?:string;patron_name?:string; cancellation_note:string|null}
export const fencingPlayer=(db:Db,account:string)=>one<Professional>(db,`SELECT p.* FROM pro_players p JOIN accounts a ON a.id=p.account
 WHERE p.account=$1 AND a.kind<>'npc' AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)`,[account])
const livePerson=(db:Db,id:string)=>one<Professional>(db,`SELECT p.* FROM pro_players p JOIN accounts a ON a.id=p.account
 WHERE p.id=$1 AND a.kind<>'npc' AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)`,[id])
export async function fencingSchoolList(db:Db):Promise<FencingSchool[]>{
 return [...fencingSchools,...await rows<FencingSchool>(db,"SELECT school AS id,new_name AS name,credo AS virtue FROM fencing_grades_v55 WHERE grade=3 AND state='reconnu' ORDER BY new_name")]
}
export async function fencingRank(db:Db,person:string,school:string){
 return Number((await one(db,"SELECT COALESCE(max(grade),-1) AS rank FROM fencing_grades_v55 WHERE person=$1 AND school=$2 AND state='reconnu'",[person,school]))?.rank??-1)
}
export async function availableFencingBottes(db:Db,p:Professional){
 if(!fencingPolicy.advancedBottesEnabled||!p.skills.includes('ESCRIME')||!p.skills.includes('BOTTES_ESCRIME'))return []
 const ranks=await rows<{school:string;grade:number}>(db,"SELECT school,max(grade)::int AS grade FROM fencing_grades_v55 WHERE person=$1 AND state='reconnu' GROUP BY school",[p.id])
 return advancedBottes.filter(b=>b.enabled&&(ranks.find(r=>r.school===b.school)?.grade??-1)>=b.minimumGrade)
}
async function validatedBotte(db:Db,p:Professional,raw:string|null|undefined){
 const id=(raw||'').trim()
 if(!id)return null
 requireThat((await availableFencingBottes(db,p)).some(b=>b.id===id),'botte','Cette botte exige la compétence Bottes d’escrime et le grade reconnu dans son école.')
 return id
}
// The actual exchange is counted by the independent arbiter in the
// authorized encounter. This records the single selection and whether
// it was announced; it never simulates or awards a real-world hit.
function attestedBotteUse(selected:string|null,raw:string|undefined){
 if(!selected){
  requireThat(!raw||raw==='non','botte','Aucune botte n’a été choisie par ce participant.')
  return false
 }
 requireThat(raw==='oui'||raw==='non','botte','Précisez si la botte choisie a été utilisée.')
 return raw==='oui'
}
export const ownFencingGrades=(db:Db,person:string)=>rows<Grade>(db,'SELECT * FROM fencing_grades_v55 WHERE person=$1 ORDER BY created_at DESC',[person])
export const ownFencingDuels=(db:Db,person:string)=>rows<Duel>(db,`SELECT d.*,p.name AS proposer_name,i.name AS invited_name,m.name AS patron_name FROM fencing_duels_v55 d LEFT JOIN pro_players p ON p.id=d.proposer LEFT JOIN pro_players i ON i.id=d.invited LEFT JOIN pro_players m ON m.id=d.patron WHERE $1 IN(d.proposer,d.invited) ORDER BY d.created_at DESC`,[person])
export const ownFencingPatronages=(db:Db,person:string)=>rows<Duel>(db,`SELECT d.*,p.name AS proposer_name,i.name AS invited_name
 FROM fencing_duels_v55 d LEFT JOIN pro_players p ON p.id=d.proposer LEFT JOIN pro_players i ON i.id=d.invited
 WHERE d.patron=$1 AND d.accepted_at IS NOT NULL ORDER BY d.created_at DESC`,[person])
const gradeById=(db:Db,id:string)=>one<Grade>(db,'SELECT * FROM fencing_grades_v55 WHERE id=$1 FOR UPDATE',[id])
const duelById=(db:Db,id:string)=>one<Duel>(db,'SELECT * FROM fencing_duels_v55 WHERE id=$1 FOR UPDATE',[id])
async function availableSchool(db:Db,id:string){requireThat((await fencingSchoolList(db)).some(s=>s.id===id),'école','Cette école est indisponible.')}
async function nameAvailable(db:Db,name:string,except?:string){
 const existing=await rows<{id:string;new_name:string}>(db,"SELECT id,new_name FROM fencing_grades_v55 WHERE grade=3 AND state IN ('demandé','reconnu')")
 requireThat(!fencingSchools.some(s=>folding(s.name)===folding(name))&&!existing.some(s=>s.id!==except&&folding(s.new_name)===folding(name)),'école','Ce nom d’école existe déjà.')
}
async function eligiblePair(db:Db,proposer:string,invited:string){
 const p=await livePerson(db,proposer),q=await livePerson(db,invited)
 requireThat(p&&q&&p.id!==q.id&&p.account!==q.account&&await mayContact(db,p.id,q.id),'destinataire','Les deux personnages doivent être actifs et pouvoir communiquer.')
 return {p,q}
}

export type Realization={id:string;person:string;school:string;kind:'pratique'|'transmission';reference:string;reference_key:string;proof:string;state:string;reviewer:string|null;reason:string|null;used?:boolean}
type GradeReview={reviewer:string;role:string;decision:string;reason:string}
export const ownFencingRealizations=(db:Db,person:string)=>rows<Realization>(db,`SELECT r.*,
 EXISTS(SELECT 1 FROM fencing_grade_realizations_v55 l JOIN fencing_grades_v55 g ON g.id=l.dossier
 WHERE l.realization=r.id AND g.state='reconnu') AS used
 FROM fencing_realizations_v55 r WHERE r.person=$1 ORDER BY r.created_at DESC,r.id`,[person])
const realizationById=(db:Db,id:string)=>one<Realization>(db,'SELECT * FROM fencing_realizations_v55 WHERE id=$1 FOR UPDATE',[id])
// Le grade de maître/fondateur doit être reconnu dans cette école ; un compte
// actif ne peut juger son propre personnage, ni un contact bloqué.
export async function availableFencingMasters(db:Db,person:string,school:string){
 return rows<{account:string;name:string}>(db,`SELECT DISTINCT m.account,m.name
 FROM pro_players m JOIN accounts a ON a.id=m.account
 JOIN fencing_grades_v55 g ON g.person=m.id AND g.school=$2 AND g.grade>=2 AND g.state='reconnu'
 JOIN people candidate ON candidate.id=$1
 WHERE m.id<>candidate.id AND m.account<>candidate.account AND a.kind<>'npc'
 AND 'ESCRIME'=ANY(m.skills)
 AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=m.id)
 AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=m.account AND b.contact=candidate.account)
 OR (b.contact=m.account AND b.owner=candidate.account))
 ORDER BY m.name,m.account`,[person,school])
}
export const gradeReviews=(db:Db,id:string)=>rows<GradeReview>(db,'SELECT reviewer,role,decision,reason FROM fencing_grade_reviews_v55 WHERE dossier=$1 ORDER BY created_at,reviewer',[id])
export const gradeRealizations=(db:Db,id:string)=>rows<Realization>(db,`SELECT r.* FROM fencing_grade_realizations_v55 l JOIN fencing_realizations_v55 r ON r.id=l.realization WHERE l.dossier=$1 ORDER BY r.created_at,r.id`,[id])
const requiredRealizations=(grade:number)=>grade===1?2:grade===2?3:0
const requiredMasters=(grade:number)=>grade===2?2:grade<2?1:0
export async function gradeReviewStatus(db:Db,g:Grade){
 const masters=g.grade===3?[]:await availableFencingMasters(db,g.person,g.school)
 const reviews=await gradeReviews(db,g.id),required=requiredMasters(g.grade)
 const eligible=masters.map(m=>m.account)
 const peerApprovals=reviews.filter(r=>r.role==='maître'&&r.decision==='reconnaître'&&eligible.includes(r.reviewer)).length
 const staffAllowed=g.grade===3 || (eligible.length<required && peerApprovals>=eligible.length)
 return {masters,reviews,required,peerApprovals,staffAllowed}
}
async function independent(db:Db,person:string,a:Actor,f:Fields){
 requireThat(!await one(db,'SELECT 1 FROM people WHERE id=$1 AND account=$2',[person,a.id]),'indépendance','Vous ne pouvez pas juger votre propre dossier.')
 requireThat(f.independant==='oui','indépendance','Confirmez votre indépendance et la vérification des pièces.')
}
async function validateRealizations(db:Db,person:string,school:string,grade:number,ids:string[],dossier?:string){
 const n=requiredRealizations(grade)
 requireThat(ids.length===n&&new Set(ids).size===n,'réalisation',n?'Joignez exactement '+n+' réalisations distinctes et attestées.':'Ce grade ne demande pas de réalisation.')
 if(!n)return
 const found=await rows<Realization>(db,`SELECT r.* FROM fencing_realizations_v55 r
 WHERE r.id=ANY($1::uuid[]) AND r.person=$2 AND r.school=$3 AND r.state='attestée'
 AND NOT EXISTS(SELECT 1 FROM fencing_grade_realizations_v55 l JOIN fencing_grades_v55 g ON g.id=l.dossier
 WHERE l.realization=r.id AND g.state='reconnu' AND g.id IS DISTINCT FROM $4::uuid)`,[ids,person,school,dossier??null])
 requireThat(found.length===n,'réalisation','Une pièce est indisponible, non attestée ou déjà utilisée pour un grade.')
 requireThat(grade!==2||found.some(r=>r.kind==='transmission'),'transmission','La maîtrise exige au moins une réalisation de transmission de savoir attestée.')
}
async function reviewRealization(db:Db,a:Actor,f:Fields,staff:boolean){
 const r=await realizationById(db,uuid(f.id))
 requireThat(r,'dossier','Réalisation indisponible.')
 await independent(db,r.person,a,f)
 const reason=field(f,'motif',1000),choice=f.choix
 requireThat(['attester','refuser'].includes(choice),'choix','Choisissez une décision.')
 const target=choice==='attester'?'attestée':'refusée'
 if(r.state===target){requireThat(r.reviewer===a.id&&r.reason===reason,'état','Décision déjà enregistrée.');return}
 requireThat(r.state==='demandée','état','Cette réalisation a déjà été examinée.')
 const masters=await availableFencingMasters(db,r.person,r.school)
 requireThat(staff?masters.length===0:masters.some(m=>m.account===a.id),'mandat','Seul un maître de cette école peut attester cette réalisation ; la Régie intervient si aucun maître n’est disponible.')
 if(target==='attestée'){
  const p=await livePerson(db,r.person)
  requireThat(p?.skills.includes('ESCRIME')&&await fencingRank(db,r.person,r.school)>=0,'compétence','Le candidat doit encore être actif et inscrit dans cette école.')
 }
 await db.query('UPDATE fencing_realizations_v55 SET state=$2,reviewer=$3,reason=$4,decided_at=now() WHERE id=$1',[r.id,target,a.id,reason])
 const p=await livePerson(db,r.person)
 if(p)await notify(db,p.account,'Une réalisation du Ballet des Lames a été examinée.')
 await audit(db,a.id,'escrime-réalisation',r.id,reason)
}
async function reviewGrade(db:Db,a:Actor,f:Fields,staff:boolean){
 const g=await gradeById(db,uuid(f.id))
 requireThat(g,'dossier','Demande indisponible.')
 await independent(db,g.person,a,f)
 const reason=field(f,'motif',1000),choice=f.choix
 requireThat(['reconnaître','refuser'].includes(choice),'choix','Choisissez une décision.')
 const previous=(await gradeReviews(db,g.id)).find(r=>r.reviewer===a.id)
 if(previous){requireThat(previous.decision===choice&&previous.reason===reason&&previous.role===(staff?'régie':'maître'),'état','Avis déjà enregistré.');return}
 requireThat(g.state==='demandé','état','Demande terminée.')
 const status=await gradeReviewStatus(db,g)
 requireThat(staff?status.staffAllowed:status.masters.some(m=>m.account===a.id),'mandat','Avis réservé aux maîtres admissibles ; la Régie complète seulement les avis manquants si nécessaire, ou reconnaît une fondation.')
 if(choice==='reconnaître'){
  const p=await livePerson(db,g.person)
  requireThat(p?.skills.includes('ESCRIME'),'compétence','Le candidat doit être actif et posséder Escrime.')
  if(g.grade===3){
   await availableSchool(db,g.source_school!)
   requireThat(await fencingRank(db,g.person,g.source_school!)>=2,'grade','Maîtrise nécessaire.')
   await nameAvailable(db,g.new_name!,g.id)
  }else{
   await availableSchool(db,g.school)
   requireThat(await fencingRank(db,g.person,g.school)===g.grade-1,'grade','Le parcours doit respecter chaque étape.')
   await validateRealizations(db,g.person,g.school,g.grade,(await gradeRealizations(db,g.id)).map(r=>r.id),g.id)
  }
 }
 await db.query('INSERT INTO fencing_grade_reviews_v55(dossier,reviewer,role,decision,reason) VALUES($1,$2,$3,$4,$5)',[g.id,a.id,staff?'régie':'maître',choice,reason])
 await audit(db,a.id,'escrime-avis-grade',g.id,reason)
 const complete=choice==='refuser'||staff||status.peerApprovals+1>=status.required
 if(!complete)return
 const target=choice==='reconnaître'?'reconnu':'refusé'
 await db.query('UPDATE fencing_grades_v55 SET state=$2,reviewer=$3,reason=$4,decided_at=now() WHERE id=$1',[g.id,target,a.id,reason])
 const p=await livePerson(db,g.person);if(p)await notify(db,p.account,'Votre demande de grade au Ballet des Lames a été examinée.')
 await audit(db,a.id,'escrime-décision-grade',g.id,reason)
}
export async function fencingReviewQueue(db:Db,actor:Actor,staff=false){
 if(staff)await permit(db,actor,'régie')
 else {
  const p=await fencingPlayer(db,actor.id)
  if(!p?.skills.includes('ESCRIME')||!await one(db,"SELECT 1 FROM fencing_grades_v55 WHERE person=$1 AND grade>=2 AND state='reconnu'",[p.id]))return {grades:[],realizations:[]}
 }
 const pending=await rows<Grade&{name:string}>(db,`SELECT g.*,p.sheet->>'nom' AS name FROM fencing_grades_v55 g JOIN people p ON p.id=g.person WHERE g.state='demandé' AND p.account IS DISTINCT FROM $1 ORDER BY g.created_at`,[actor.id])
 const proofs=await rows<Realization&{name:string}>(db,`SELECT r.*,p.sheet->>'nom' AS name FROM fencing_realizations_v55 r JOIN people p ON p.id=r.person WHERE r.state='demandée' AND p.account IS DISTINCT FROM $1 ORDER BY r.created_at`,[actor.id])
 const grades=[]
 for(const g of pending){
  const status=await gradeReviewStatus(db,g)
  const canReview=(staff?status.staffAllowed:status.masters.some(m=>m.account===actor.id))&&!status.reviews.some(r=>r.reviewer===actor.id)
  if(staff||canReview)grades.push({...g,canReview,required:status.required,approvals:status.peerApprovals,masters:status.masters.length,realizations:await gradeRealizations(db,g.id)})
 }
 const realizations=[]
 for(const r of proofs){
  const masters=await availableFencingMasters(db,r.person,r.school),canReview=staff?masters.length===0:masters.some(m=>m.account===actor.id)
  if(staff||canReview)realizations.push({...r,canReview})
 }
 return {grades,realizations}
}

export async function fencingAction(db:Db,a:Actor,f:Fields){
 requireThat(await economyTest(db),'campagne','Le registre des lames est fermé.')
 const p=await fencingPlayer(db,a.id)
 requireThat(p,'personnage','Un personnage joueur actif est nécessaire.')
 const id=uuid(f.id),op=f.operation
 if(op==='escrime-examiner-grade')return reviewGrade(db,a,f,false)
 if(op==='escrime-examiner-realisation')return reviewRealization(db,a,f,false)
 if(op==='escrime-realisation'){
  requireThat(p.skills.includes('ESCRIME'),'compétence','La compétence Escrime est nécessaire.')
  const school=field(f,'ecole',100),kind=f.type,reference=field(f,'reference',200),key=folding(reference),proof=field(f,'preuve',1200)
  requireThat(['pratique','transmission'].includes(kind)&&key,'réalisation','Précisez le type de réalisation et sa référence.')
  const old=await realizationById(db,id)
  if(old){requireThat(old.person===p.id&&old.school===school&&old.kind===kind&&old.reference_key===key&&old.proof===proof,'référence','Ce dossier existe déjà.');return}
  await availableSchool(db,school)
  requireThat(await fencingRank(db,p.id,school)>=0,'grade','Une admission reconnue est nécessaire.')
  requireThat(!await one(db,'SELECT 1 FROM fencing_realizations_v55 WHERE person=$1 AND reference_key=$2',[p.id,key]),'référence','Cette réalisation a déjà été déposée.')
  await db.query('INSERT INTO fencing_realizations_v55(id,person,school,kind,reference,reference_key,proof) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,p.id,school,kind,reference,key,proof])
  await audit(db,a.id,op,id)
  for(const m of await availableFencingMasters(db,p.id,school))await notify(db,m.account,'Une réalisation de votre école attend une attestation.')
  return
 }
 if(op==='escrime-retirer-realisation'){
  const r=await realizationById(db,id)
  requireThat(r?.person===p.id,'dossier','Réalisation indisponible.')
  if(r.state==='retirée')return
  requireThat(r.state==='demandée','état','Seule une réalisation non examinée peut être retirée.')
  await db.query("UPDATE fencing_realizations_v55 SET state='retirée',decided_at=now() WHERE id=$1",[id])
  await audit(db,a.id,op,id);return
 }
 if(op==='escrime-grade'||op==='escrime-fondation'){
  requireThat(p.skills.includes('ESCRIME'),'compétence','La compétence Escrime est nécessaire.')
  const source=field(f,'ecole',100),proof=field(f,'preuve',1200),found=op==='escrime-fondation'
  const name=found?field(f,'nom',80):null,credo=found?field(f,'credo',500):null
  const pieces=[f.piece1,f.piece2,f.piece3].filter(Boolean).map(uuid)
  const existing=await gradeById(db,id)
  if(existing){
   requireThat(existing.person===p.id&&existing.proof===proof&&(found?existing.grade===3&&existing.source_school===source&&existing.new_name===name&&existing.credo===credo:existing.grade<3&&existing.school===source)&&JSON.stringify((await gradeRealizations(db,id)).map(r=>r.id).sort())===JSON.stringify([...pieces].sort()),'référence','Ce dossier existe déjà.')
   return
  }
  await availableSchool(db,source)
  requireThat(!await one(db,"SELECT 1 FROM fencing_grades_v55 WHERE person=$1 AND state='demandé'",[p.id]),'dossier','Une demande est déjà en cours.')
  const rank=await fencingRank(db,p.id,source)
  if(found){requireThat(rank>=2,'grade','La maîtrise est nécessaire pour fonder une école.');await nameAvailable(db,name!)}
  else requireThat(rank<2,'grade','La maîtrise est déjà reconnue dans cette école.')
  const grade=found?3:rank+1
  await validateRealizations(db,p.id,source,grade,pieces)
  await db.query('INSERT INTO fencing_grades_v55(id,person,school,grade,source_school,new_name,credo,proof) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,p.id,found?'fondation-'+id:source,grade,found?source:null,name,credo,proof])
  for(const piece of pieces)await db.query('INSERT INTO fencing_grade_realizations_v55(dossier,realization) VALUES($1,$2)',[id,piece])
  if(!found)for(const m of await availableFencingMasters(db,p.id,source))await notify(db,m.account,'Une demande de grade de votre école attend un avis.')
  await audit(db,a.id,op,id)
  return
 }
 if(op==='escrime-retirer-grade'){
  const g=await gradeById(db,id)
  requireThat(g?.person===p.id,'dossier','Dossier indisponible.')
  if(g.state==='retiré')return
  requireThat(g.state==='demandé','état','Cette demande est terminée.')
  await db.query("UPDATE fencing_grades_v55 SET state='retiré',decided_at=now() WHERE id=$1",[id])
  await audit(db,a.id,op,id);return
 }
 if(op==='escrime-defi'){
  requireThat(p.skills.includes('ESCRIME'),'compétence','La compétence Escrime est nécessaire.')
  const q=await fencingPlayer(db,uuid(f.destinataire)),title=field(f,'titre',140),terms=field(f,'conditions',1500),format=f.format
  requireThat(q&&q.id!==p.id,'destinataire','Choisissez un autre personnage joueur actif.')
  requireThat(['symbolique','physique'].includes(format)&&f.accord==='oui','consentement','Choisissez le format et confirmez votre accord.')
  const botte=await validatedBotte(db,p,f.botte)
  const stake=fencingAmount(f.mise),prize=fencingAmount(f.dotation)
  await assertFundingOpen(db,{stake,prize})
  const patronAccount=(f.mecene||'').trim()
  requireThat(Boolean(prize)===Boolean(patronAccount),'mécène','Choisissez ensemble le mécène et sa dotation, ou laissez les deux vides.')
  const patron=prize?await fencingPlayer(db,uuid(patronAccount)):undefined
  if(prize)requireThat(patron&&patron.id!==p.id&&patron.id!==q.id&&patron.account!==p.account&&patron.account!==q.account&&await mayContact(db,p.id,patron.id)&&await mayContact(db,q.id,patron.id),'mécène','Le mécène doit être un personnage tiers actif et joignable.')
  const existing=await duelById(db,id)
  if(existing){requireThat(existing.proposer===p.id&&existing.invited===q.id&&existing.title===title&&existing.terms===terms&&existing.format===format&&existing.proposer_botte===botte&&existing.stake===stake&&existing.prize===prize&&existing.patron===(patron?.id??null),'référence','Ce dossier existe déjà.');return}
  await eligiblePair(db,p.id,q.id)
  await checkFencingStake(db,a,p.id,stake)
  await db.query('INSERT INTO fencing_duels_v55(id,proposer,invited,title,terms,format,proposer_botte,stake,patron,prize) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,p.id,q.id,title,terms,format,botte,stake,patron?.id??null,prize])
  await notify(db,q.account,'Une invitation au Ballet des Lames vous attend dans votre parcours de formation.')
  await audit(db,a.id,op,id);return
 }
 const d=await duelById(db,id)
 if(op==='escrime-repondre-dotation'||op==='escrime-retirer-dotation'){
  requireThat(d?.patron===p.id,'dossier','Dotation indisponible.')
  requireThat(d.state==='accepté'||(op==='escrime-retirer-dotation'&&d.state==='retiré'),'état','La dotation doit être réglée avant l’autorisation du duel.')
  if(d.state==='retiré')return
  if(op==='escrime-retirer-dotation'||f.choix==='refuser'){
   await cancelDuelFunding(db,d,'Dotation refusée ou retirée par le mécène.')
   await audit(db,a.id,op,id);return
  }
  requireThat(f.choix==='accepter'&&f.accord==='oui','consentement','Confirmez votre accord à la dotation.')
  if(d.patron_accepted_at)return
  const pair=await eligiblePair(db,d.proposer,d.invited)
  requireThat(await mayContact(db,pair.p.id,p.id)&&await mayContact(db,pair.q.id,p.id),'mécène','La dotation n’est plus disponible entre ces personnages.')
  await reserveDuelPatron(db,d,a)
  await db.query('UPDATE fencing_duels_v55 SET patron_accepted_at=now() WHERE id=$1',[id])
  await audit(db,a.id,op,id);return
 }
 requireThat(d&&[d.proposer,d.invited].includes(p.id),'dossier','Défi indisponible.')
 if(op==='escrime-repondre'){
  requireThat(d.invited===p.id,'destinataire','Seul le personnage invité peut répondre.')
  requireThat(['accepter','refuser'].includes(f.choix),'choix','Choisissez une réponse.')
  const target=f.choix==='accepter'?'accepté':'refusé'
  if(d.state===target){
   requireThat(target!=='accepté'||d.invited_botte===(f.botte?.trim()||null),'référence','Le choix de botte est déjà scellé.')
   return
  }
  requireThat(d.state==='proposé','état','Cette invitation n’est plus ouverte.')
  if(target==='accepté'){
   requireThat(f.accord==='oui','consentement','Confirmez votre accord explicite.')
   const pair=await eligiblePair(db,d.proposer,d.invited)
   const botte=await validatedBotte(db,p,f.botte)
   await assertFundingOpen(db,d)
   const patron=d.patron?await livePerson(db,d.patron):undefined
   if(d.patron)requireThat(patron&&await mayContact(db,pair.p.id,patron.id)&&await mayContact(db,pair.q.id,patron.id),'mécène','Le mécène n’est plus disponible.')
   await reserveDuelStakes(db,d,a)
   await db.query("UPDATE fencing_duels_v55 SET state='accepté',accepted_at=now(),invited_botte=$2 WHERE id=$1",[id,botte])
   if(patron)await notify(db,patron.account,'Une dotation d’Aura volontaire vous est proposée au Ballet des Lames. Consultez votre parcours de formation.')
  }else await db.query("UPDATE fencing_duels_v55 SET state='refusé',ended_at=now() WHERE id=$1",[id])
  await audit(db,a.id,op,id);return
 }
 requireThat(op==='escrime-retirer-duel','opération','Action indisponible.')
 if(d.state==='retiré')return
 requireThat(['proposé','accepté','autorisé'].includes(d.state),'état','Ce défi est terminé.')
 await cancelDuelFunding(db,d,'Consentement retiré par un duelliste.')
 await audit(db,a.id,op,id)
}
export async function fencingStaff(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 requireThat(await economyTest(db),'campagne','Le registre des lames est fermé.')
 const id=uuid(f.id),op=f.operation
 if(op==='escrime-examiner-grade')return reviewGrade(db,a,f,true)
 if(op==='escrime-examiner-realisation')return reviewRealization(db,a,f,true)
 const d=await duelById(db,id)
 requireThat(d,'dossier','Défi indisponible.')
 requireThat(!await one(db,'SELECT 1 FROM people WHERE account=$1 AND id=ANY($2::uuid[])',[a.id,[d.proposer,d.invited,...(d.patron?[d.patron]:[])]]),'indépendance','La décision doit être indépendante des participants.')
 const source=field(f,'source',1000)
 requireThat(f.verifie==='oui','attestation','Vérifiez et confirmez le justificatif.')
 if(op==='escrime-annuler-duel'){
  if(d.state==='retiré')return
  requireThat(['proposé','accepté','autorisé'].includes(d.state),'état','Le dossier est clos.')
  await cancelDuelFunding(db,d,source)
  await audit(db,a.id,op,id,source);return
 }
 if(op==='escrime-autoriser-duel'){
  if(d.state==='autorisé'){requireThat(d.authorization_note===source,'état','Attestation déjà enregistrée.');return}
  requireThat(d.state==='accepté','consentement','Les deux participants doivent avoir consenti.')
  const pair=await eligiblePair(db,d.proposer,d.invited)
  await validatedBotte(db,pair.p,d.proposer_botte)
  await validatedBotte(db,pair.q,d.invited_botte)
  await verifyDuelFunding(db,d)
  // Consigne une autorisation préalable, sans se substituer à la validation GN.
  await db.query("UPDATE fencing_duels_v55 SET state='autorisé',authorized_by=$2,authorization_note=$3 WHERE id=$1",[id,a.id,source])
 }else{
  requireThat(op==='escrime-constater-duel'&&['proposant','invité','nul'].includes(f.resultat),'choix','Choisissez le résultat attesté.')
  const winner=f.resultat==='proposant'?d.proposer:f.resultat==='invité'?d.invited:null
  const pUsed=attestedBotteUse(d.proposer_botte,f.botte_proposant),qUsed=attestedBotteUse(d.invited_botte,f.botte_invite)
  if(d.state==='constaté'){requireThat(d.resolution===source&&d.winner===winner&&d.proposer_botte_used===pUsed&&d.invited_botte_used===qUsed,'état','Résultat déjà enregistré.');return}
  requireThat(d.state==='autorisé','état','Le cadre doit avoir été préalablement autorisé.')
  await eligiblePair(db,d.proposer,d.invited)
  await settleDuelFunding(db,d,a,winner)
  await db.query("UPDATE fencing_duels_v55 SET state='constaté',resolved_by=$2,resolution=$3,winner=$4,proposer_botte_used=$5,invited_botte_used=$6,ended_at=now() WHERE id=$1",[id,a.id,source,winner,pUsed,qUsed])
 }
 await audit(db,a.id,op,id,source)
 // Aucun gain d’Aura créé, transfert de crédits, titres ou biens.
}
