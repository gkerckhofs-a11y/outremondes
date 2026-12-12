import { createHash } from 'node:crypto'
import { audit, field, one, permit, player, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { accountLegalStatus } from './legal-access'
import { foundingHouses } from './feudal-v54'

export const sixSealsPath='/regie/six-sceaux'
export const sixSealsFormat='outreciel-six-sceaux-v1'
export const maxSixSealsBytes=500_000
const prefixes=['AE','VA','VL','SE','KR','OR']
const refs=prefixes.flatMap(prefix=>Array.from({length:6},(_,i)=>prefix+(i+1)))
const reserved=new Set(['AE1','VA2','SE2','KR2'])
export const sixSealKeys=[
  ...foundingHouses.map(h=>'maison:'+h),
  ...refs.map(ref=>'personnage:'+ref),
  'annexe:maisons','annexe:personnages',
].sort()
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const exactName=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('fr')
const goodDigest=(s:string)=>/^[a-f0-9]{64}$/.test(s)
type Audience='maison'|'interprète'|'régie'
type Doc={key:string;expectedName:string|null;body:string;title:string;audience:Audience;house:string|null;ref:string|null}
type Package={edition:string;documents:Doc[];digest:string}
export type SealDocument={
  edition:string;doc_key:string;audience:Audience;house:string|null;canonical_ref:string|null;expected_name:string|null;
  title:string;released:boolean;candidate:string|null;person:string|null;released_at:Date|null
}
export type SealText={title:string;body:string;edition:string}
type Binding={candidate:string;person:string;name:string;state:string;life:string|null;status:string;actual_life:string|null;dead:boolean}
export type SealReview={doc:SealDocument;issue:string|null;binding:Binding|null}

function requireSeal(ok:unknown,message:string):asserts ok {requireThat(ok,'six-sceaux',message)}
function object(value:unknown):value is Record<string,unknown> {
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}
export function parseSixSeals(raw:string):Package {
  requireSeal(typeof raw==='string'&&Buffer.byteLength(raw,'utf8')<=maxSixSealsBytes,'Le fichier privé est trop volumineux.')
  let data:unknown
  try {data=JSON.parse(raw)} catch {requireThat(false,'six-sceaux','Dossier JSON illisible.')}
  requireThat(object(data)&&data.format===sixSealsFormat&&typeof data.edition==='string'&&
    /^[0-9A-Za-z._-]{1,40}$/.test(data.edition)&&Array.isArray(data.documents)&&data.documents.length===sixSealKeys.length,
    'six-sceaux','Le dossier doit contenir les 6 Maisons, 36 références vivantes et 2 annexes.')
  const found=new Set<string>()
  const documents:Doc[]=data.documents.map((item:unknown)=>{
    requireThat(object(item)&&typeof item.key==='string'&&sixSealKeys.includes(item.key)&&!found.has(item.key)&&
      typeof item.body==='string'&&item.body.length>0&&item.body.length<=24000&&!item.body.includes('\u0000'),
      'six-sceaux','Une référence est absente, dupliquée ou invalide.')
    const key=item.key,body=item.body
    found.add(key)
    const title=body.match(/^# ([^\r\n]{1,200})\r?\n/u)?.[1]?.trim()
    requireThat(title,'six-sceaux','Chaque dossier doit commencer par son titre.')
    const house=key.startsWith('maison:')?key.slice(7):null
    const ref=key.startsWith('personnage:')?key.slice(11):null
    const name=ref?item.expectedName:null
    requireThat(!ref?name===null:typeof name==='string'&&name.trim().length>0&&name.length<=120&&
      (title===name||title.startsWith(name+' — ')),'six-sceaux','Le nom de référence doit correspondre au titre du dossier.')
    const audience:Audience=house?'maison':ref&&!reserved.has(ref)?'interprète':'régie'
    return {key,body,title,expectedName:name as string|null,audience,house,ref}
  }).sort((a,b)=>a.key.localeCompare(b.key,'en'))
  return {edition:data.edition,documents,digest:digest([data.edition,documents])}
}
async function regie(db:Db,a:Actor) {
  await permit(db,a,'régie')
  await player(db,a)
  requireSeal(await accountLegalStatus(db,a.id)==='admis','Ce compte ne peut pas consulter les dossiers.')
}
const docColumns='edition,doc_key,audience,house,canonical_ref,expected_name,title,released,candidate,person,released_at'
async function identity(db:Db,ref:string) {
  return one<Binding>(db,`SELECT d.candidate,p.id person,p.sheet->>'nom' name,p.state,d.draft->>'vie' life,d.status,
    p.sheet->>'vie' actual_life,EXISTS(SELECT 1 FROM aura_death_recognitions x WHERE x.person=p.id) dead
    FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=d.person WHERE d.ref=$1`,[ref])
}
function live(binding:Binding|undefined|null) {
  return !!binding&&binding.life==='vivant'&&binding.status!=='archive'&&binding.actual_life!=='décédé'&&!binding.dead&&
    ['actif','historique','distribution','brouillon','correction','refusé','soumis','approuvé'].includes(binding.state)
}
async function familyReview(db:Db) {
  const [ysoria,aurele,elian]=await Promise.all(['AE2','AE4','AE1'].map(ref=>identity(db,ref)))
  if(!live(ysoria)||!live(aurele)||!elian)return 'Vérifier le rapprochement des trois identités dans le registre canonique.'
  const link=await one(db,`SELECT
    EXISTS(SELECT 1 FROM family WHERE a=$1 AND b=$2 AND kind='filiation' AND state='reconnu') mother,
    EXISTS(SELECT 1 FROM family WHERE a=$3 AND b=$2 AND kind='filiation' AND state='reconnu') other`,
    [ysoria!.person,aurele!.person,elian.person])
  return link?.mother&&!link.other?null:'La filiation corrigée d’Aurèle doit être attestée dans le registre avant diffusion de ces confidences.'
}
async function review(db:Db,doc:SealDocument,problem:string|null):Promise<SealReview> {
  if(doc.house) {
    const found=await one(db,"SELECT 1 FROM houses WHERE id=$1 AND state='historique'",[doc.house])
    return {doc,binding:null,issue:found?null:'La Maison fondatrice n’est pas reconnue dans le registre.'}
  }
  if(!doc.canonical_ref)return {doc,binding:null,issue:null}
  const binding=await identity(db,doc.canonical_ref)
  let issue:string|null=null
  if(!binding||!live(binding))issue='Référence canonique non rapprochée, non approuvée ou personnage indisponible.'
  else if(!binding.name||exactName(binding.name)!==exactName(doc.expected_name!))issue='Le nom actuel diffère du dossier éditorial. Vérifier la rectification avant diffusion.'
  else if(doc.canonical_ref.startsWith('AE')&&problem)issue=problem
  else if(doc.canonical_ref==='AE4'&&!await one(db,"SELECT 1 FROM titles WHERE house='aelys' AND person=$1 AND ended_at IS NULL",[binding.person]))
    issue='La dignité indiquée dans cette fiche doit être reconnue avant diffusion.'
  else if(doc.released&&(doc.person!==binding.person||doc.candidate!==binding.candidate))issue='Le rapprochement de l’identité a changé. Retirer puis relire le dossier.'
  return {doc,binding:binding??null,issue}
}
export async function inspectSixSeals(db:Db,a:Actor,edition:string) {
  await regie(db,a)
  requireSeal(goodDigest(edition),'Édition indisponible.')
  const docs=await rows<SealDocument>(db,'SELECT '+docColumns+' FROM six_seal_documents WHERE edition=$1 ORDER BY doc_key',[edition])
  requireSeal(docs.length===sixSealKeys.length,'Édition incomplète ou indisponible.')
  const problem=await familyReview(db)
  const reviews:SealReview[]=[]
  for(const doc of docs)reviews.push(await review(db,doc,problem))
  // Seal the exact current bindings, publication states and conflicts seen by the reviewer.
  const fingerprint=digest(reviews.map(r=>[r.doc.doc_key,r.doc.released,r.doc.person,r.doc.candidate,r.binding?.candidate,
    r.binding?.person,r.binding?.name,r.binding?.state,r.binding?.status,r.issue]))
  return {reviews,fingerprint}
}
export async function sixSealsEditions(db:Db,a:Actor) {
  await regie(db,a)
  return rows<{digest:string;edition:string;imported_at:Date;published:number}>(db,`SELECT e.digest,e.edition,e.imported_at,
    (SELECT count(*)::int FROM six_seal_documents d WHERE d.edition=e.digest AND d.released) published
    FROM six_seal_editions e ORDER BY e.imported_at DESC,e.digest`)
}
export async function staffSealText(db:Db,a:Actor,edition:string,key:string) {
  await regie(db,a)
  if(!goodDigest(edition)||!sixSealKeys.includes(key))return
  return one<SealText>(db,'SELECT title,body,edition FROM six_seal_documents WHERE edition=$1 AND doc_key=$2',[edition,key])
}
export async function importSixSeals(db:Db,a:Actor,raw:string) {
  await regie(db,a)
  let dossier:Package
  try {dossier=parseSixSeals(raw)} catch {
    // Never log parser errors: malformed JSON can contain a fragment of a secret.
    requireThat(false,'six-sceaux','Le fichier ne correspond pas au format privé des Six Sceaux (44 dossiers).')
  }
  const existing=await one(db,'SELECT 1 FROM six_seal_editions WHERE digest=$1',[dossier.digest])
  if(existing)return dossier.digest
  await db.query('INSERT INTO six_seal_editions(digest,edition,imported_by) VALUES($1,$2,$3)',[dossier.digest,dossier.edition,a.id])
  for(const doc of dossier.documents)await db.query(`INSERT INTO six_seal_documents
    (edition,doc_key,audience,house,canonical_ref,expected_name,title,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [dossier.digest,doc.key,doc.audience,doc.house,doc.ref,doc.expectedName,doc.title,doc.body])
  await audit(db,a.id,'six-sceaux.importer',dossier.digest,'44 dossiers privés en attente de relecture')
  return dossier.digest
}
export async function sixSealsAction(db:Db,a:Actor,f:Fields) {
  await regie(db,a)
  const edition=field(f,'edition',64),key=field(f,'dossier',80,false)
  requireSeal(goodDigest(edition)&&f.confirmer==='oui','Confirmez l’édition et la décision.')
  requireSeal(!key||sixSealKeys.includes(key),'Dossier indisponible.')
  if(f.operation==='retirer') {
    await db.query(`UPDATE six_seal_documents SET released=false
      WHERE edition=$1 AND ($2='' OR doc_key=$2) AND released`,[edition,key])
    await audit(db,a.id,'six-sceaux.retirer',edition,key||'Toutes les diffusions de cette édition')
    return {released:0,skipped:0}
  }
  requireSeal(f.operation==='diffuser','Décision inconnue.')
  const reviewed=await inspectSixSeals(db,a,edition)
  requireSeal(f.relecture===reviewed.fingerprint,'Le registre a changé. Relisez le rapprochement avant diffusion.')
  const selected=reviewed.reviews.filter(r=>!key||r.doc.doc_key===key)
  const eligible=selected.filter(r=>r.doc.audience!=='régie'&&!r.issue)
  if(key)requireSeal(eligible.length===1,'Ce dossier ne peut pas être diffusé.')
  let released=0
  for(const {doc,binding} of eligible) {
    if(doc.released)continue
    await db.query('UPDATE six_seal_documents SET released=false WHERE doc_key=$1 AND released',[doc.doc_key])
    await db.query(`UPDATE six_seal_documents SET released=true,released_at=now(),released_by=$3,
      candidate=$4,person=$5 WHERE edition=$1 AND doc_key=$2`,
      [edition,doc.doc_key,a.id,binding?.candidate??null,binding?.person??null])
    released++
  }
  await audit(db,a.id,'six-sceaux.diffuser',edition,(key||'Dossiers admissibles')+' · '+released+' diffusion(s)')
  return {released,skipped:selected.filter(r=>r.doc.audience!=='régie'&&r.issue).length}
}
async function legalReader(db:Db,a:Actor|null) {
  if(!a)return false
  const account=await one(db,"SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc'",[a.id])
  return !!account&&await accountLegalStatus(db,a.id)==='admis'
}
export async function houseSeal(db:Db,a:Actor|null) {
  if(!a||!await legalReader(db,a))return
  // Never accept a house id from the URL; membership is resolved on the server.
  return one<SealText>(db,`SELECT d.title,d.body,d.edition FROM six_seal_documents d
    JOIN people p ON p.house=d.house AND p.account=$1 AND p.state='actif'
    JOIN seats s ON s.account=p.account AND s.house=p.house AND s.state='actif'
    JOIN houses h ON h.id=p.house AND h.state IN ('historique','reconnu')
    WHERE d.released AND d.audience='maison'
    AND coalesce(p.sheet->>'vie','vivant')<>'décédé'
    AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions x WHERE x.person=p.id)`,[a.id])
}
export async function personalSeal(db:Db,a:Actor|null,person:string) {
  if(!a||!await legalReader(db,a)||!/^[a-f0-9-]{36}$/i.test(person))return
  // The binding is immutable until another explicit release. Casting alone must
  // not grant access when the canonical character belongs to another account.
  const doc=await one<SealText&{canonical_ref:string;expected_name:string;name:string}>(db,`SELECT d.title,d.body,d.edition,d.canonical_ref,d.expected_name,p.sheet->>'nom' name
    FROM six_seal_documents d JOIN dynasty_roles r ON r.candidate=d.candidate AND r.ref=d.canonical_ref AND r.person=d.person
    JOIN dynasty_batches b ON b.version=r.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=d.person JOIN houses h ON h.id=p.house AND h.state IN ('historique','reconnu')
    WHERE d.released AND d.audience='interprète' AND d.person=$2
      AND r.draft->>'vie'='vivant' AND r.status<>'archive'
      AND coalesce(p.sheet->>'vie','vivant')<>'décédé'
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions x WHERE x.person=p.id)
      AND NOT EXISTS(SELECT 1 FROM casting_requests other WHERE other.candidate=r.candidate AND other.state='attribué' AND other.applicant<>$1)
      AND ((p.account=$1 AND p.state='actif' AND EXISTS(SELECT 1 FROM seats s WHERE s.account=$1 AND s.house=p.house AND s.state='actif'))
        OR (p.account IS NULL AND p.state='distribution'
          AND NOT EXISTS(SELECT 1 FROM people owned WHERE owned.account=$1 AND owned.id<>p.id)
          AND EXISTS(SELECT 1 FROM casting_requests c WHERE c.candidate=r.candidate AND c.applicant=$1 AND c.state='attribué')))`,[a.id,person])
  if(!doc||!doc.name||exactName(doc.name)!==exactName(doc.expected_name))return
  if(doc.canonical_ref.startsWith('AE')&&await familyReview(db))return
  if(doc.canonical_ref==='AE4'&&!await one(db,"SELECT 1 FROM titles WHERE house='aelys' AND person=$1 AND ended_at IS NULL",[person]))return
  return {title:doc.title,body:doc.body,edition:doc.edition}
}
