import { audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields } from './db'
import { economyTest } from './economy-ledger'
import { mayContact,uuid,type Professional } from './professional'
import { fencingSchools,folding } from './escrime-catalogue'
export type FencingSchool={id:string;name:string;virtue:string;house?:string;planet?:string;heading?:string;lore?:string}
export type Grade={id:string;person:string;school:string;grade:number;source_school:string|null;new_name:string|null;credo:string|null;proof:string;state:string;reviewer:string|null;reason:string|null}
export type Duel={id:string;proposer:string;invited:string;title:string;terms:string;format:string;state:string;authorization:string|null;resolution:string|null;winner:string|null;proposer_name?:string;invited_name?:string}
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
export const ownFencingGrades=(db:Db,person:string)=>rows<Grade>(db,'SELECT * FROM fencing_grades_v55 WHERE person=$1 ORDER BY created_at DESC',[person])
export const ownFencingDuels=(db:Db,person:string)=>rows<Duel>(db,`SELECT d.*,p.name AS proposer_name,i.name AS invited_name FROM fencing_duels_v55 d LEFT JOIN pro_players p ON p.id=d.proposer LEFT JOIN pro_players i ON i.id=d.invited WHERE $1 IN(d.proposer,d.invited) ORDER BY d.created_at DESC`,[person])
const gradeById=(db:Db,id:string)=>one<Grade>(db,'SELECT * FROM fencing_grades_v55 WHERE id=$1 FOR UPDATE',[id])
const duelById=(db:Db,id:string)=>one<Duel>(db,'SELECT * FROM fencing_duels_v55 WHERE id=$1 FOR UPDATE',[id])
async function availableSchool(db:Db,id:string){requireThat((await fencingSchoolList(db)).some(s=>s.id===id),'école','Cette école est indisponible.')}
async function nameAvailable(db:Db,name:string,except?:string){
 const existing=await rows<{id:string;new_name:string}>(db,"SELECT id,new_name FROM fencing_grades_v55 WHERE grade=3 AND state IN ('demandé','reconnu')")
 requireThat(!fencingSchools.some(s=>folding(s.name)===folding(name))&&!existing.some(s=>s.id!==except&&folding(s.new_name)===folding(name)),'école','Ce nom d’école existe déjà.')
}
async function eligiblePair(db:Db,proposer:string,invited:string){
 const p=await livePerson(db,proposer),q=await livePerson(db,invited)
 requireThat(p&&q&&p.id!==q.id&&await mayContact(db,p.id,q.id),'destinataire','Les deux personnages doivent être actifs et pouvoir communiquer.')
 return {p,q}
}
export async function fencingAction(db:Db,a:Actor,f:Fields){
 requireThat(await economyTest(db),'campagne','Le registre des lames est fermé.')
 const p=await fencingPlayer(db,a.id)
 requireThat(p,'personnage','Un personnage joueur actif est nécessaire.')
 const id=uuid(f.id),op=f.operation
 if(op==='escrime-grade'||op==='escrime-fondation'){
  requireThat(p.skills.includes('ESCRIME'),'compétence','La compétence Escrime est nécessaire.')
  const source=field(f,'ecole',100),proof=field(f,'preuve',1200),found=op==='escrime-fondation'
  const name=found?field(f,'nom',80):null,credo=found?field(f,'credo',500):null
  const existing=await gradeById(db,id)
  if(existing){
   requireThat(existing.person===p.id&&existing.proof===proof&&(found?existing.grade===3&&existing.source_school===source&&existing.new_name===name&&existing.credo===credo:existing.grade<3&&existing.school===source),'référence','Ce dossier existe déjà.')
   return
  }
  await availableSchool(db,source)
  requireThat(!await one(db,"SELECT 1 FROM fencing_grades_v55 WHERE person=$1 AND state='demandé'",[p.id]),'dossier','Une demande est déjà en cours.')
  const rank=await fencingRank(db,p.id,source)
  if(found){requireThat(rank>=2,'grade','La maîtrise est nécessaire pour fonder une école.');await nameAvailable(db,name!)}
  else requireThat(rank<2,'grade','La maîtrise est déjà reconnue dans cette école.')
  await db.query('INSERT INTO fencing_grades_v55(id,person,school,grade,source_school,new_name,credo,proof) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,p.id,found?'fondation-'+id:source,found?3:rank+1,found?source:null,name,credo,proof])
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
  const existing=await duelById(db,id)
  if(existing){requireThat(existing.proposer===p.id&&existing.invited===q.id&&existing.title===title&&existing.terms===terms&&existing.format===format,'référence','Ce dossier existe déjà.');return}
  await eligiblePair(db,p.id,q.id)
  await db.query('INSERT INTO fencing_duels_v55(id,proposer,invited,title,terms,format) VALUES($1,$2,$3,$4,$5,$6)',[id,p.id,q.id,title,terms,format])
  await notify(db,q.account,'Une invitation au Ballet des Lames vous attend dans votre parcours de formation.')
  await audit(db,a.id,op,id);return
 }
 const d=await duelById(db,id)
 requireThat(d&&[d.proposer,d.invited].includes(p.id),'dossier','Défi indisponible.')
 if(op==='escrime-repondre'){
  requireThat(d.invited===p.id,'destinataire','Seul le personnage invité peut répondre.')
  requireThat(['accepter','refuser'].includes(f.choix),'choix','Choisissez une réponse.')
  const target=f.choix==='accepter'?'accepté':'refusé'
  if(d.state===target)return
  requireThat(d.state==='proposé','état','Cette invitation n’est plus ouverte.')
  if(target==='accepté'){
   requireThat(f.accord==='oui','consentement','Confirmez votre accord explicite.')
   await eligiblePair(db,d.proposer,d.invited)
   await db.query("UPDATE fencing_duels_v55 SET state='accepté',accepted_at=now() WHERE id=$1",[id])
  }else await db.query("UPDATE fencing_duels_v55 SET state='refusé',ended_at=now() WHERE id=$1",[id])
  await audit(db,a.id,op,id);return
 }
 requireThat(op==='escrime-retirer-duel','opération','Action indisponible.')
 if(d.state==='retiré')return
 requireThat(['proposé','accepté','autorisé'].includes(d.state),'état','Ce défi est terminé.')
 await db.query("UPDATE fencing_duels_v55 SET state='retiré',ended_at=now() WHERE id=$1",[id])
 await audit(db,a.id,op,id)
}
export async function fencingStaff(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 requireThat(await economyTest(db),'campagne','Le registre des lames est fermé.')
 const id=uuid(f.id),op=f.operation
 if(op==='escrime-examiner-grade'){
  const g=await gradeById(db,id)
  requireThat(g,'dossier','Demande indisponible.')
  requireThat(!await one(db,'SELECT 1 FROM people WHERE id=$1 AND account=$2',[g.person,a.id]),'indépendance','Vous ne pouvez pas juger votre propre dossier.')
  const reason=field(f,'motif',1000)
  requireThat(['reconnaître','refuser'].includes(f.choix),'choix','Choisissez une décision.')
  const target=f.choix==='reconnaître'?'reconnu':'refusé'
  if(g.state===target){requireThat(g.reviewer===a.id&&g.reason===reason,'état','Décision déjà enregistrée.');return}
  requireThat(g.state==='demandé','état','Demande terminée.')
  if(target==='reconnu'){
   const p=await livePerson(db,g.person)
   requireThat(p?.skills.includes('ESCRIME'),'compétence','Le candidat doit être actif et posséder Escrime.')
   if(g.grade===3){await availableSchool(db,g.source_school!);requireThat(await fencingRank(db,g.person,g.source_school!)>=2,'grade','Maîtrise nécessaire.');await nameAvailable(db,g.new_name!,id)}
   else {await availableSchool(db,g.school);requireThat(await fencingRank(db,g.person,g.school)===g.grade-1,'grade','Le parcours doit respecter chaque étape.')}
  }
  await db.query('UPDATE fencing_grades_v55 SET state=$2,reviewer=$3,reason=$4,decided_at=now() WHERE id=$1',[id,target,a.id,reason])
  const p=await livePerson(db,g.person);if(p)await notify(db,p.account,'La Régie a examiné votre demande au Ballet des Lames.')
  await audit(db,a.id,op,id,reason);return
 }
 const d=await duelById(db,id)
 requireThat(d,'dossier','Défi indisponible.')
 requireThat(!await one(db,'SELECT 1 FROM people WHERE account=$1 AND id=ANY($2::uuid[])',[a.id,[d.proposer,d.invited]]),'indépendance','La décision doit être indépendante des participants.')
 const source=field(f,'source',1000)
 requireThat(f.verifie==='oui','attestation','Vérifiez et confirmez le justificatif.')
 if(op==='escrime-autoriser-duel'){
  if(d.state==='autorisé'){requireThat(d.authorization===source,'état','Attestation déjà enregistrée.');return}
  requireThat(d.state==='accepté','consentement','Les deux participants doivent avoir consenti.')
  await eligiblePair(db,d.proposer,d.invited)
  // Consigne une autorisation préalable, sans se substituer à la validation GN.
  await db.query("UPDATE fencing_duels_v55 SET state='autorisé',authorized_by=$2,authorization=$3 WHERE id=$1",[id,a.id,source])
 }else{
  requireThat(op==='escrime-constater-duel'&&['proposant','invité','nul'].includes(f.resultat),'choix','Choisissez le résultat attesté.')
  const winner=f.resultat==='proposant'?d.proposer:f.resultat==='invité'?d.invited:null
  if(d.state==='constaté'){requireThat(d.resolution===source&&d.winner===winner,'état','Résultat déjà enregistré.');return}
  requireThat(d.state==='autorisé','état','Le cadre doit avoir été préalablement autorisé.')
  await eligiblePair(db,d.proposer,d.invited)
  await db.query("UPDATE fencing_duels_v55 SET state='constaté',resolved_by=$2,resolution=$3,winner=$4,ended_at=now() WHERE id=$1",[id,a.id,source,winner])
 }
 await audit(db,a.id,op,id,source)
 // Aucun transfert d’Aura, de crédits, de titres ou de biens dans ce registre.
}
