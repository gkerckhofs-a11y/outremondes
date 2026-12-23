import {audit,field,one,permit,requireThat,type Db,type Actor,type Fields} from './db'
import {uuid} from './politics'

export const reportHref=(ref:string)=>'/aide?vue=signalement&ref='+encodeURIComponent(ref)+'#retour'
const idPattern='[a-f0-9-]{36}'
// Prefill only known local routes and opaque identifiers; no arbitrary links,
// private text, addresses, identities or external URLs.
const paths=[
  'personnages/'+idPattern,'bibliotheque/articles/'+idPattern,'jeu/rumeurs#'+idPattern,
  'jeu/comptoirs-affaires\\?vue=gazette#annonce-'+idPattern,
  'jeu/secrets\\?vue=gazette#annonce-'+idPattern,
  'jeu/politique\\?vue=saison#reception-'+idPattern,
  'jeu/rencontres\\?rencontre='+idPattern+'(?:&vue=accueil)?(?:#message-'+idPattern+')?',
  'bibliotheque/revelations\\?dossier='+idPattern+'(?:#commentaire-'+idPattern+')?',
  'jeu/ma-maison#registre-'+idPattern,
  'jeu/ma-planete(?:\\?auberge='+idPattern+')?#message-'+idPattern,
  'possessions/q/[a-zA-Z0-9_-]{10,100}',
]
const allowedRef=new RegExp('^/(?:'+paths.join('|')+')$','i')
export const reportContext=(ref:string)=>allowedRef.test(ref)?'Contenu concerné : '+ref+'\n\n':''
// An author's account is never sent to the client for a pseudonymous or
// editorial publication. Blocking is scoped to the visible surface.
export async function blockPublication(db:Db,a:Actor,f:Fields){
  requireThat(uuid(f.id),'social','Référence invalide.')
  if(f.operation==='débloquer-publication'){
    await db.query('DELETE FROM content_author_blocks WHERE id=$1 AND owner=$2',[f.id,a.id]);return
  }
  const id=f.id
  let author:string|undefined,surface:'bibliothèque'|'révélations'='bibliothèque'
  if(f.operation==='bloquer-article'){
    author=(await one(db,`SELECT e.author FROM works w JOIN editions e ON e.work=w.id AND e.version=w.public_version
      WHERE w.id=$1 AND NOT w.hidden AND e.state='publié'`,[id]))?.author
  }else if(['bloquer-revelation','bloquer-commentaire'].includes(f.operation)){
    const {revelationAccess}=await import('./oracle-revelations')
    requireThat(await revelationAccess(db,a),'social','Publication indisponible.')
    surface='révélations'
    author=(await one(db,f.operation==='bloquer-revelation'?
      "SELECT p.account author FROM oracle_revelations r JOIN people p ON p.id=r.depositor WHERE r.id=$1 AND r.state='publié'":
      "SELECT p.account author FROM oracle_revelation_comments c JOIN people p ON p.id=c.author JOIN oracle_revelations r ON r.id=c.revelation WHERE c.id=$1 AND c.state='publié' AND r.state='publié'",[id]))?.author
  }
  requireThat(author&&author!==a.id,'social','Publication indisponible.')
  await db.query('INSERT INTO content_author_blocks(owner,author,surface) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[a.id,author,surface])
}
export const publicationBlocked=(db:Db,viewer:string,work:string)=>one(db,`SELECT 1 FROM works w JOIN editions e ON e.work=w.id AND e.version=w.public_version
  WHERE w.id=$2 AND (EXISTS(SELECT 1 FROM content_author_blocks b WHERE b.owner=$1 AND b.author=e.author AND b.surface='bibliothèque') OR EXISTS(SELECT 1 FROM social_blocks b WHERE b.owner=$1 AND b.contact=e.author))`,[viewer,work])

/** A support ticket is a pointer for human review, never a moderation command.
 * Only existing staff permissions may act. No new moderator role. */
export function reportReference(message:string){
  const first=message.split('\n')[0]
  const ref=first.startsWith('Contenu concerné : ')?first.slice('Contenu concerné : '.length):''
  return allowedRef.test(ref)?ref:null
}
function removalTable(ref:string|null){
  if(!ref)return null
  if(ref.startsWith('/jeu/comptoirs-affaires?vue=gazette#annonce-'))return {table:'comptoir_gazette',flag:'withdrawn',column:'body'}
  if(ref.startsWith('/jeu/secrets?vue=gazette#annonce-'))return {table:'secrets_gazette',flag:'withdrawn',column:'body'}
  if(ref.startsWith('/jeu/ma-planete')&&ref.includes('#message-'))return {table:'local_posts',flag:'hidden',column:'body'}
  if(ref.startsWith('/jeu/rencontres?')&&ref.includes('#message-'))return {table:'gn_messages',flag:'hidden',column:'body'}
  if(ref.startsWith('/jeu/ma-maison#registre-'))return {table:'house_board',flag:'hidden',column:'content'}
  return null
}
export function moderatedRef(ref:string|null){
  return Boolean(ref&&uuid(ref.slice(-36))&&(ref.startsWith('/bibliotheque/articles/')||ref.startsWith('/jeu/rumeurs#')||removalTable(ref)))
}
export async function reportedExcerpt(db:Db,a:Actor,ref:string){
  await permit(db,a,'support');await permit(db,a,'modération')
  const target=removalTable(ref)
  if(!target||!uuid(ref.slice(-36)))return null
  return (await one(db,'SELECT '+target.column+' excerpt FROM '+target.table+' WHERE id=$1',[ref.slice(-36)]))?.excerpt??null
}
export function safetyAction(name:string,operation:string){
  return name==='aider'||name==='social'&&['signaler','bloquer','débloquer','bloquer-correspondant','réadmettre-correspondant','bloquer-message','bloquer-profil','bloquer-article','bloquer-revelation','bloquer-commentaire','débloquer-publication','bloquer-annonce','bloquer-curiosite','bloquer-reception','bloquer-registre'].includes(operation)
    ||name==='rumeurs'&&['bloquer','débloquer'].includes(operation)||name==='vie-locale'&&operation==='bloquer'
}
export async function moderateReport(db:Db,a:Actor,f:Fields){
  await permit(db,a,'support')
  await permit(db,a,'modération')
  requireThat(uuid(f.id)&&['privé','public'].includes(f.source),'signalement','Dossier invalide.')
  const ticket=await one(db,'SELECT subject,message FROM '+(f.source==='privé'?'support':'public_support')+' WHERE id=$1',[f.id])
  const ref=ticket?.subject==='Signalement'?reportReference(ticket.message):null
  requireThat(ref&&moderatedRef(ref)&&f.confirmer==='oui','signalement','Examinez le signalement avant de confirmer.')
  const id=ref.slice(-36),reason=field(f,'motif',1000)
  if(ref.startsWith('/bibliotheque/articles/')){
    const {staffAction}=await import('./community')
    requireThat(await one(db,'SELECT 1 FROM works WHERE id=$1',[id]),'signalement','Publication introuvable.')
    await staffAction(db,a,{choix:'masquer',ouvrage:id,'masqué':'oui',motif:reason})
  }else if(ref.startsWith('/jeu/rumeurs#')){
    const {rumorAction}=await import('./rumors')
    await rumorAction(db,a,{operation:'retirer',id})
  }else{
    const target=removalTable(ref)!
    const guard=target.table==='house_board'?" AND kind IN ('proposition','contribution','chronique')":''
    requireThat((await db.query('UPDATE '+target.table+' SET '+target.flag+'=true WHERE id=$1 AND NOT '+target.flag+guard,[id])).rowCount===1,'signalement','Contenu déjà retiré, introuvable ou acte officiel à traiter par la Régie.')
  }
  await audit(db,a.id,'modération.contenu',id,reason)
}
