import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,personalAccount,post} from './economy-ledger'
import {requireIndividualModule} from './individual-modules'
import {profile,mayContact} from './professional'
import {secretPerson,secretContact,secretId as uuid,secretNumber as number,secretsOpen,destinationPreflight} from './secrets'
import {coordinateString} from './secrets-rules'
import {administerLead} from './professional-exploration'
const myNote=async(db:Db,p:string,id:string)=>{
 const note=await one(db,'SELECT * FROM secrets_notes WHERE id=$1 AND owner=$2',[id,p])
 requireThat(note,'secrets-note','Ce document ne vous appartient pas.')
 return note
}
async function circleMember(db:Db,circle:string,p:string){
 return one(db,`SELECT c.*,m.state membership FROM secrets_circles c JOIN secrets_circle_members m ON m.circle=c.id
 WHERE c.id=$1 AND m.person=$2 AND m.state='accepted' AND c.state='active'`,[circle,p])
}
const qualified=(p:{profession:string|null;skills:string[]})=>p.profession==='EXPLORATEUR'&&p.skills.some(s=>['CARTOGRAPHIE','ANALYSE','NAVIGATION'].includes(s))
async function noteAction(db:Db,a:Actor,p:string,f:Fields,id:string){
 const op=f.operation
 if(op==='document-proposer'){
  const note=await myNote(db,p,uuid(f.note)),other=await secretContact(db,p,uuid(f.personnage)),price=number(f.prix,0)
  requireThat(f.confirmation==='oui','secrets-consentement','Confirmez le document à transmettre et le prix.')
  await db.query("INSERT INTO secrets_note_offers(id,source_note,sender,recipient,title,body,pitch,price,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '7 days')",[id,note.id,p,other.id,note.title,note.body,field(f,'presentation',400,false),price])
  await notify(db,other.account,'Une proposition confidentielle de transmission vous attend dans les Secrets.');return
 }
 const o=await one(db,"SELECT * FROM secrets_note_offers WHERE id=$1 AND state='offered' AND expires_at>statement_timestamp() FOR UPDATE",[uuid(f.offre)])
 requireThat(o,'secrets-document','Offre indisponible.')
 if(op==='document-refuser'||op==='document-annuler'){
  requireThat(op==='document-refuser'?o.recipient===p:o.sender===p,'secrets-document','Offre privée.')
  await db.query('UPDATE secrets_note_offers SET state=$2 WHERE id=$1',[o.id,op==='document-refuser'?'refused':'cancelled']);return
 }
 requireThat(op==='document-accepter'&&o.recipient===p&&number(f.prix,0)===o.price&&f.confirmation==='oui','secrets-document','Confirmez le prix et la transmission.')
 await secretContact(db,p,o.sender)
 if(o.price){
  const {cycle}=await requireIndividualModule(db,'possessions')
  requireThat(await available(db,personalAccount(p),'C')>=o.price,'secrets-solde','Crédits disponibles insuffisants.')
  await post(db,{id:'secrets/document/'+id,cycle,kind:'secrets-document',actor:a.id,label:'Transmission de document',detail:{offer:o.id,price:o.price}},[{asset:'C',units:o.price,from:personalAccount(p),to:personalAccount(o.sender)}])
 }
 await db.query('INSERT INTO secrets_notes(id,owner,title,body,source_note) VALUES($1,$2,$3,$4,$5)',[id,p,o.title,o.body,o.source_note])
 await db.query("UPDATE secrets_note_offers SET state='accepted',delivered=$2 WHERE id=$1",[o.id,id])
 return 'La copie est inscrite dans votre carnet personnel.'
}
async function circleAction(db:Db,a:Actor,p:string,f:Fields,id:string){
 const op=f.operation
 if(op==='cercle-creer'){
  await db.query('INSERT INTO secrets_circles(id,founder,name,description) VALUES($1,$2,$3,$4)',[id,p,field(f,'nom',120),field(f,'description',1000,false)])
  await db.query("INSERT INTO secrets_circle_members(circle,person,invited_by,state,decided_at) VALUES($1,$2,$2,'accepted',statement_timestamp())",[id,p]);return
 }
 const circle=uuid(f.cercle)
 if(op==='cercle-accepter'||op==='cercle-refuser'){
  const m=await one(db,`SELECT m.*,c.founder FROM secrets_circle_members m JOIN secrets_circles c ON c.id=m.circle
   WHERE m.circle=$1 AND m.person=$2 AND m.state='invited' AND c.state='active' FOR UPDATE OF m`,[circle,p])
  requireThat(m,'secrets-cercle','Invitation indisponible.')
  if(op==='cercle-accepter')await secretContact(db,p,m.founder)
  await db.query('UPDATE secrets_circle_members SET state=$3,decided_at=statement_timestamp() WHERE circle=$1 AND person=$2',[circle,p,op==='cercle-accepter'?'accepted':'refused']);return
 }
 const c=await circleMember(db,circle,p)
 requireThat(c,'secrets-cercle','Cercle privé ou fermé.')
 if(op==='cercle-quitter'){
  requireThat(c.founder!==p,'secrets-cercle','Le fondateur peut archiver le cercle.')
  await db.query("UPDATE secrets_circle_members SET state='left',decided_at=statement_timestamp() WHERE circle=$1 AND person=$2",[circle,p]);return
 }
 if(op==='cercle-partager'){
  requireThat(f.confirmation==='oui','secrets-consentement','Confirmez le partage avec les membres actuels et futurs.')
  const n=await myNote(db,p,uuid(f.note))
  await db.query('INSERT INTO secrets_circle_documents(id,circle,author,source_note,title,body) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(circle,source_note) DO NOTHING',[id,circle,p,n.id,n.title,n.body]);return
 }
 if(op==='cercle-copier'){
  const d=await one(db,'SELECT * FROM secrets_circle_documents WHERE id=$1 AND circle=$2',[uuid(f.document),circle])
  requireThat(d,'secrets-document','Document du cercle indisponible.')
  await db.query('INSERT INTO secrets_notes(id,owner,title,body,source_note) VALUES($1,$2,$3,$4,$5)',[id,p,d.title,d.body,d.source_note]);return
 }
 requireThat(c.founder===p,'secrets-cercle','Seul le fondateur administre le cercle.')
 if(op==='cercle-archiver'){
  requireThat(f.confirmation==='oui','secrets-consentement','Confirmez l’archivage.')
  await db.query("UPDATE secrets_circles SET state='archived' WHERE id=$1",[circle]);return
 }
 const other=uuid(f.personnage)
 requireThat(other!==p,'secrets-cercle','Choisissez un autre personnage.')
 if(op==='cercle-inviter'){
  const member=await secretContact(db,p,other)
  await db.query(`INSERT INTO secrets_circle_members(circle,person,invited_by,state) VALUES($1,$2,$3,'invited')
   ON CONFLICT(circle,person) DO UPDATE SET state='invited',invited_by=excluded.invited_by,created_at=statement_timestamp(),decided_at=NULL
   WHERE secrets_circle_members.state IN ('left','removed','refused')`,[circle,other,p])
  await notify(db,member.account,'Vous êtes invité à rejoindre un cercle de recherche.');return
 }
 requireThat(op==='cercle-retirer','secrets-action','Action inconnue.')
 await db.query("UPDATE secrets_circle_members SET state='removed',decided_at=statement_timestamp() WHERE circle=$1 AND person=$2 AND state IN ('invited','accepted')",[circle,other])
}
async function expeditionAction(db:Db,a:Actor,p:Awaited<ReturnType<typeof secretPerson>>,f:Fields,id:string){
 const op=f.operation
 if(op==='expedition-inviter'){
  const loc=await one(db,'SELECT * FROM secrets_localizations WHERE id=$1 AND person=$2',[uuid(f.localisation),p.id])
  requireThat(loc&&await destinationPreflight(db,loc.destination,false),'secrets-expedition','Localisation indisponible.')
  const other=uuid(f.explorateur)===p.id?p:await secretContact(db,p.id,uuid(f.explorateur))
  requireThat(qualified(other),'secrets-expedition','Choisissez un Explorateur habilité.')
  requireThat(f.confirmation==='oui','secrets-consentement','Confirmez la transmission des coordonnées à cet explorateur et à la Régie.')
  await db.query('INSERT INTO secrets_expedition_requests(id,localization,explorer,requester,message,state) VALUES($1,$2,$3,$4,$5,$6)',[id,loc.id,other.id,p.id,field(f,'message',1000,false),other.id===p.id?'submitted':'invited'])
  if(other.id!==p.id)await notify(db,other.account,'Une invitation confidentielle à préparer une expédition vous attend.');return
 }
 const r=await one(db,"SELECT * FROM secrets_expedition_requests WHERE id=$1 AND state IN ('invited','submitted') FOR UPDATE",[uuid(f.demande)])
 requireThat(r&&[r.explorer,r.requester].includes(p.id),'secrets-expedition','Demande indisponible.')
 if(op==='expedition-annuler'){
  await db.query("UPDATE secrets_expedition_requests SET state='cancelled' WHERE id=$1",[r.id]);return
 }
 requireThat(r.explorer===p.id&&r.state==='invited'&&['expedition-accepter','expedition-refuser'].includes(op),'secrets-expedition','Invitation privée.')
 if(op==='expedition-accepter'){
  requireThat(qualified(p),'secrets-expedition','Un Explorateur habilité est requis.')
  await secretContact(db,p.id,r.requester)
 }
 await db.query('UPDATE secrets_expedition_requests SET state=$2 WHERE id=$1',[r.id,op==='expedition-accepter'?'submitted':'refused'])
}
export async function researchAction(db:Db,a:Actor,f:Fields,id:string){
 if(f.operation==='expedition-preparer'||f.operation==='indice-attribuer'||f.operation==='gazette-moderer'){
  await permit(db,a,'régie')
  if(f.operation==='gazette-moderer'){
   await db.query('UPDATE secrets_gazette SET withdrawn=true WHERE id=$1',[uuid(f.article)]);return
  }
  if(f.operation==='indice-attribuer'){
   const clue=uuid(f.indice),version=number(f.version,1,10000),person=uuid(f.personnage),kind=f.type
   const c=await one(db,'SELECT * FROM secrets_index_versions WHERE clue=$1 AND version=$2',[clue,version])
   const reason=field(f,'motif',1000)
   requireThat(c&&['secours','expertise'].includes(kind)&&await profile(db,person)&&(kind==='secours'?c.fallback:c.analysis),'secrets-indice','Aucune piste ou expertise disponible.')
   await db.query('INSERT INTO secrets_notes(id,owner,title,body) VALUES($1,$2,$3,$4)',[id,person,c.title,kind==='secours'?c.body:c.analysis])
   await db.query('INSERT INTO secrets_alternative_grants(id,clue,version,registrar,person,kind,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,clue,version,a.id,person,kind,reason])
   await audit(db,a.id,'secrets-piste-alternative',id,kind);return
  }
  const r=await one(db,`SELECT r.*,l.destination,d.world FROM secrets_expedition_requests r JOIN secrets_localizations l ON l.id=r.localization
   JOIN secrets_destinations d ON d.id=l.destination WHERE r.id=$1 AND r.state='submitted' FOR UPDATE OF r`,[uuid(f.demande)])
  const explorer=r?await profile(db,r.explorer):undefined
  requireThat(r&&explorer&&qualified(explorer)&&await destinationPreflight(db,r.destination,false)&&f.preuves==='oui','secrets-expedition','Vérifiez la destination et le consentement de l’explorateur.')
  // Use the canonical lead registry. Do not create a mission, transport or reward.
  await administerLead(db,a,{...f,id,operation:'préparer-piste',source:'Localisation stellaire reconnue par la Régie'})
  await administerLead(db,a,{operation:'confier-piste',id,personne:r.explorer})
  await db.query("UPDATE secrets_expedition_requests SET state='prepared',lead=$2 WHERE id=$1",[r.id,id])
  await notify(db,explorer.account,'Votre piste d’expédition est disponible au bureau des Explorateurs.')
  await audit(db,a.id,'secrets-expedition-piste',r.id);return
 }
 const p=await secretPerson(db,a),op=f.operation
 if(op.startsWith('document-'))return noteAction(db,a,p.id,f,id)
 if(op.startsWith('cercle-'))return circleAction(db,a,p.id,f,id)
 if(op.startsWith('expedition-'))return expeditionAction(db,a,p,f,id)
 if(op==='gazette-publier'){
  requireThat(await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND published',[p.id]),'secrets-gazette','Une fiche publique est requise.')
  await db.query('INSERT INTO secrets_gazette(id,author,title,body) VALUES($1,$2,$3,$4)',[id,p.id,field(f,'titre',120),field(f,'texte',1500)]);return
 }
 requireThat(op==='gazette-retirer','secrets-action','Action inconnue.')
 await db.query('UPDATE secrets_gazette SET withdrawn=true WHERE id=$1 AND author=$2',[uuid(f.article),p.id])
}
export async function researchDesk(db:Db,a:Actor){
 const p=await secretPerson(db,a)
 const [contacts,offers,circles,documents,members,news,notices,requests]=await Promise.all([
  rows<{id:string;name:string;profession:string;skills:string[]}>(db,`SELECT q.id,q.name,q.profession,q.skills FROM pro_players q WHERE q.id<>$1 AND (q.published OR q.house=$2)
   AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=q.account) OR (b.contact=$3 AND b.owner=q.account)) ORDER BY q.name`,[p.id,p.house,a.id]),
  rows(db,`SELECT o.id,o.sender,o.recipient,o.pitch,o.price,o.state,o.expires_at,s.sheet->>'nom' sender_name,r.sheet->>'nom' recipient_name
   FROM secrets_note_offers o JOIN people s ON s.id=o.sender JOIN people r ON r.id=o.recipient WHERE o.sender=$1 OR o.recipient=$1 ORDER BY o.created_at DESC`,[p.id]),
  rows(db,`SELECT c.id,c.name,c.description,c.founder,c.state,m.state membership,h.sheet->>'nom' founder_name
   FROM secrets_circles c JOIN secrets_circle_members m ON m.circle=c.id JOIN people h ON h.id=c.founder
   WHERE m.person=$1 AND m.state IN ('accepted','invited') AND c.state='active' ORDER BY c.name`,[p.id]),
  rows(db,`SELECT d.id,d.circle,d.title,d.body,d.created_at FROM secrets_circle_documents d JOIN secrets_circles c ON c.id=d.circle
   JOIN secrets_circle_members m ON m.circle=c.id WHERE c.state='active' AND m.person=$1 AND m.state='accepted' ORDER BY d.created_at DESC`,[p.id]),
  rows(db,`SELECT m.circle,m.person,m.state,h.sheet->>'nom' name FROM secrets_circle_members m JOIN secrets_circles c ON c.id=m.circle JOIN people h ON h.id=m.person
   WHERE c.state='active' AND m.state IN ('invited','accepted') AND EXISTS(SELECT 1 FROM secrets_circle_members r WHERE r.circle=m.circle AND r.person=$1 AND r.state='accepted') ORDER BY name`,[p.id]),
  rows(db,`SELECT g.id,g.author,g.title,g.body,g.created_at,h.name author_name FROM secrets_gazette g JOIN pro_players h ON h.id=g.author
   WHERE NOT g.withdrawn AND h.published AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$1 AND b.contact=h.account) OR (b.contact=$1 AND b.owner=h.account)) ORDER BY g.created_at DESC LIMIT 100`,[a.id]),
  rows(db,"SELECT id,title,notice,released_at FROM secrets_arrivals WHERE state IN ('released','closed') AND btrim(notice)<>'' ORDER BY released_at DESC"),
  rows(db,`SELECT r.id,r.explorer,r.requester,r.message,r.state,r.lead,d.sector,d.bearing,d.resonance,d.orbit,
   e.sheet->>'nom' explorer_name,p.sheet->>'nom' requester_name FROM secrets_expedition_requests r JOIN secrets_localizations l ON l.id=r.localization
   JOIN secrets_destinations d ON d.id=l.destination JOIN people e ON e.id=r.explorer JOIN people p ON p.id=r.requester
   WHERE r.requester=$1 OR r.explorer=$1 ORDER BY r.created_at DESC`,[p.id])
 ])
 const explorers=[...contacts.filter(qualified),...(qualified(p)?[p]:[])]
 return {p,contacts,offers,circles,documents,members,news,notices,requests,explorers}
}
export async function researchOffice(db:Db,a:Actor){
 await permit(db,a,'régie');requireThat(await secretsOpen(db),'secrets-ferme','Le registre est fermé.')
 const [requests,news]=await Promise.all([
  rows(db,`SELECT r.*,d.ref,d.world,f.name world_name,m.adventure,e.sheet->>'nom' explorer_name,p.sheet->>'nom' requester_name
   FROM secrets_expedition_requests r JOIN secrets_localizations l ON l.id=r.localization JOIN secrets_destinations d ON d.id=l.destination JOIN fiefs f ON f.id=d.world
   LEFT JOIN secrets_mysteries m ON m.destination=d.id JOIN people e ON e.id=r.explorer JOIN people p ON p.id=r.requester ORDER BY r.created_at DESC`),
  rows(db,"SELECT g.*,p.sheet->>'nom' author_name FROM secrets_gazette g JOIN people p ON p.id=g.author WHERE NOT g.withdrawn ORDER BY g.created_at DESC")
 ])
 return {requests,news}
}
