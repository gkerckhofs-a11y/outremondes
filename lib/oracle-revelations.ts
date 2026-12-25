import { allowed, audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { accountLegalStatus } from './legal-access'
import { searchForm } from './lecture'
import { oracleCorpus, type OracleAnswer } from './oracle-corpus'
import { oracleEnabled, oracleOwnedVerse, oracleReader, oracleTransmissible, resolveOracleSources } from './oracle-recipe'
import { politicalAction, uuid } from './politics'
import { ownSouffleOffices, souffleEnabled, souffleTraditions } from './souffle-offices'

export const revelationsPath = '/bibliotheque/revelations'
export const revelationsOffice = '/regie/revelations'
export const revelationThemes = ['foi','institutions','souffle','mémoire','métiers','autre']
export const revelationReference = (n: number) => 'REV-'+String(n).padStart(6,'0')
const mailPath = '/jeu/correspondances'

export async function sendOracleMissive(db: Db, actor: Actor, f: Fields) {
  const id = field(f,'id',36), recipient = field(f,'destinataire',36)
  requireThat(uuid(id) && uuid(recipient) && recipient!==actor.id && f.accord==='oui','oracle','Confirmez le verset et son destinataire.')
  const previous = await one(db,`SELECT m.author,m.recipient,m.title,m.body,v.message FROM political_messages m
    LEFT JOIN oracle_missive_verses v ON v.message=m.id WHERE m.id=$1`,[id])
  const title = field(f,'titre',140), text = field(f,'texte',5000,false)
  const body = text || 'Je te transmets ce verset de l’Oracle.'
  if (previous) {
    requireThat(previous.message && previous.author===actor.id && previous.recipient===recipient &&
      previous.title===title && previous.body===body,'oracle','Cette référence appartient déjà à une autre missive.')
    return mailPath+'?onglet=envoyees#missive-'+id
  }
  const verse = await oracleOwnedVerse(db,actor,field(f,'verset',36))
  requireThat(verse && await oracleReader(db,{id:recipient,elevated:false}),'oracle','Le verset ou le destinataire n’est plus disponible.')
  const dest = await politicalAction(db,actor,{operation:'message',document:id,canal:'lettre',destinataire:recipient,titre:title,texte:body})
  await db.query('INSERT INTO oracle_missive_verses(message,verse) VALUES($1,$2)',[id,JSON.stringify(verse)])
  return dest
}

export async function oracleMissiveAttachments(db: Db, actor: Actor, ids: string[]) {
  if (!ids.length || !await oracleReader(db,actor)) return new Map<string,OracleAnswer>()
  const attachments = await rows<{message:string;verse:OracleAnswer}>(db,`SELECT v.message,v.verse FROM oracle_missive_verses v
    JOIN political_messages m ON m.id=v.message WHERE v.message=ANY($1::uuid[]) AND NOT m.hidden
    AND (m.author=$2 OR m.recipient=$2)`,[ids,actor.id])
  if (!attachments.length) return new Map<string,OracleAnswer>()
  const corpus = await oracleCorpus(db)
  return new Map(attachments.map(({message,verse})=>[message,{...verse,sources:resolveOracleSources(corpus,verse.sources)}]))
}

type RevelationRow = {
  id: string; number: number | null; verse: OracleAnswer; state: string; theme: string; tradition: string|null
  depositor: string; depositor_account: string|null; signature: string|null
  reason: string; reviewer: string|null; published_at: Date|null
}
type CommentRow = {
  id: string; revelation: string; author: string; author_account: string|null; signature: string; body: string
  tradition: keyof typeof souffleTraditions; state: string; reason: string
}
const entryQuery = `SELECT r.*,p.account depositor_account
  FROM oracle_revelations r JOIN people p ON p.id=r.depositor`
const commentsQuery = `SELECT c.*,p.account author_account FROM oracle_revelation_comments c
  JOIN people p ON p.id=c.author`
export async function revelationAccess(db: Db, actor: Actor) {
  if (!await oracleEnabled(db) || await accountLegalStatus(db,actor.id)!=='admis') return
  const reader = await oracleReader(db,actor)
  const editor = await allowed(db,actor,'canon')
  if (!reader && !editor) return
  const offices = reader && await souffleEnabled(db) ?
    (await ownSouffleOffices(db,reader.person)).filter(o=>o.state==='active' && !o.expired) : []
  return { reader, editor, offices, viewer:actor.id }
}
type Access = NonNullable<Awaited<ReturnType<typeof revelationAccess>>>

export async function publishedRevelations(db: Db, q: string, theme: string, tradition: string, interpretation='',viewer:string|null=null) {
  const entries = await rows<RevelationRow>(db,entryQuery+` WHERE r.state='publié'
     AND ($1='' OR r.theme=$1) AND ($2='' OR r.tradition=$2)
     AND ($3='' OR EXISTS(SELECT 1 FROM oracle_revelation_comments c WHERE c.revelation=r.id AND c.state='publié')=($3='avec'))
     AND NOT EXISTS(SELECT 1 FROM content_author_blocks b WHERE b.owner=$4 AND b.author=p.account AND b.surface='révélations')
     ORDER BY r.number DESC`,[theme,tradition,interpretation,viewer])
  const needle=searchForm(q.trim().slice(0,120))
  return needle ? entries.filter(e=>searchForm([revelationReference(e.number!),e.verse.title,...e.verse.lines].join(' ')).includes(needle)) : entries
}

export function privateRevelations(db: Db, access: Access) {
  return rows<RevelationRow>(db,entryQuery+` WHERE r.depositor=$1
    OR (r.state IN ('soumis','examen') AND r.tradition=ANY($2::text[])) ORDER BY r.submitted_at DESC`,
    [access.reader?.person ?? null,access.offices.map(o=>o.tradition)])
}

export function editorialRevelations(db: Db) {
  return rows<RevelationRow>(db,entryQuery+' ORDER BY r.submitted_at DESC')
}

export async function revelationDetail(db: Db, access: Access, ref: string, id: string) {
  const number = /^REV-([0-9]{6,10})$/.exec(ref)
  if (number && (Number(number[1])<1 || Number(number[1])>2147483647)) return
  const entry = number
    ? await one<RevelationRow>(db,entryQuery+' WHERE r.number=$1',[Number(number[1])])
    : uuid(id) ? await one<RevelationRow>(db,entryQuery+' WHERE r.id=$1',[id]) : undefined
  if (!entry) return
  const owner = entry.depositor===access.reader?.person
  const institution = access.offices.some(o=>o.tradition===entry.tradition)
  const published = entry.state==='publié'
  const authorized = owner || institution || access.editor
  if(published&&!access.editor&&await one(db,"SELECT 1 FROM content_author_blocks WHERE owner=$1 AND author=$2 AND surface='révélations'",[access.viewer,entry.depositor_account]))return
  if (!published && !authorized && !(number && entry.state==='retiré')) return
  if (entry.state==='retiré' && !authorized) return {entry,withdrawn:true as const}
  const comments = await rows<CommentRow>(db,commentsQuery+` WHERE c.revelation=$1 AND
    (($2 AND c.state='publié') OR $3 OR c.author=$4 OR ($5 AND c.tradition=ANY($6::text[]))) AND ($3 OR NOT EXISTS(SELECT 1 FROM content_author_blocks b WHERE b.owner=$7 AND b.author=p.account AND b.surface='révélations')) ORDER BY c.submitted_at`,
    [entry.id,published,access.editor,access.reader?.person ?? null,!published && institution,
      access.offices.map(o=>o.tradition),access.viewer])
  const verse = {...entry.verse,sources:resolveOracleSources(await oracleCorpus(db),entry.verse.sources)}
  return { entry, verse, comments, owner, institution, published, withdrawn:false as const }
}

export async function revelationAction(db: Db, actor: Actor, f: Fields) {
  const access = await revelationAccess(db,actor)
  requireThat(access,'oracle','Le Livre des Révélations est indisponible.')
  const id = field(f,'id',36), op = field(f,'operation',40)
  requireThat(uuid(id),'oracle','Référence de dossier invalide.')
  if (op==='soumettre') {
    const tradition = field(f,'tradition',8,false)
    const theme = field(f,'theme',20)
    const verse = await oracleOwnedVerse(db,actor,field(f,'verset',36))
    requireThat(access.reader && verse && f.accord==='oui' && revelationThemes.includes(theme) &&
      (!tradition || Object.hasOwn(souffleTraditions,tradition) && await souffleEnabled(db)),
      'oracle','Confirmez le verset, son thème et son destinataire.')
    const existing = await one(db,`SELECT id FROM oracle_revelations WHERE depositor=$1 AND verse->>'version'=$2
      AND tradition IS NOT DISTINCT FROM $3 AND state IN ('soumis','examen','publié')`,
      [access.reader.person,verse.version,tradition || null])
    if (existing) return revelationsPath+'?dossier='+existing.id
    const inserted = await one(db,`INSERT INTO oracle_revelations(id,depositor,verse,theme,tradition,signature) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(id) DO NOTHING RETURNING id`,[id,access.reader.person,JSON.stringify(verse),theme,tradition||null,f.attribution==='personnage' ? access.reader.name : null])
    requireThat(inserted,'oracle','Cette référence de dossier est déjà utilisée.')
    await audit(db,actor.id,'oracle.soumission',id)
    return revelationsPath+'?dossier='+id
  }
  const entry = await one<RevelationRow>(db,entryQuery+' WHERE r.id=$1',[id])
  requireThat(entry,'oracle','Dossier indisponible.')
  if (op==='commenter') {
    const office = access.offices.find(o=>o.id===f.charge)
    requireThat(access.reader && office && (entry.state==='publié' ||
      ['soumis','examen'].includes(entry.state) && office.tradition===entry.tradition),'oracle','Une charge du Souffle habilitée est requise.')
    const comment = field(f,'commentaire',2200), ref = field(f,'reference',36)
    requireThat(uuid(ref),'oracle','Référence de commentaire invalide.')
    await db.query(`INSERT INTO oracle_revelation_comments(id,revelation,author,office,tradition,body,signature)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING`,[ref,id,access.reader.person,office.id,office.tradition,comment,access.reader.name])
    return revelationsPath+'?dossier='+id
  }
  const review = op==='publier-commentaire' || op==='refuser-commentaire'
  if (review) {
    const ref=field(f,'reference',36)
    requireThat(uuid(ref),'oracle','Référence de commentaire invalide.')
    const comment=await one<CommentRow>(db,commentsQuery+' WHERE c.id=$1 AND c.revelation=$2',[ref,id])
    requireThat(access.editor && comment && comment.state==='soumis' && comment.author_account!==actor.id &&
      (op==='refuser-commentaire' || entry.state==='publié'),'oracle','Un relecteur indépendant est requis.')
    await db.query('UPDATE oracle_revelation_comments SET state=$2,reviewer=$3,reason=$4 WHERE id=$1',
      [ref,op==='publier-commentaire'?'publié':'refusé',actor.id,field(f,'motif',1000,op==='refuser-commentaire')])
    await audit(db,actor.id,'oracle.'+op,id)
    return revelationsOffice+'?dossier='+id
  }
  const own = entry.depositor===access.reader?.person
  if (op==='annuler') {
    requireThat(own && ['soumis','examen'].includes(entry.state),'oracle','Ce dossier ne peut plus être annulé.')
    await db.query("UPDATE oracle_revelations SET state='annulé' WHERE id=$1",[id])
    await audit(db,actor.id,'oracle.annuler',id)
    return revelationsPath+'?dossier='+id
  }
  if (op==='retirer' && own) {
    requireThat(entry.state==='publié','oracle','Seule une révélation publiée peut être retirée.')
  } else requireThat(access.editor && entry.depositor_account!==actor.id,'oracle','Un relecteur indépendant est requis.')
  const transitions: Record<string,{ from:string; to:string }> = {
    examiner:{from:'soumis',to:'examen'}, publier:{from:'examen',to:'publié'},
    refuser:{from:'examen',to:'refusé'}, retirer:{from:'publié',to:'retiré'},
  }
  const transition = Object.hasOwn(transitions,op) ? transitions[op] : undefined
  requireThat(transition?.from===entry.state,'oracle','Cette décision ne correspond pas à l’état du dossier.')
  if (op==='publier') {
    const sources = resolveOracleSources(await oracleCorpus(db),entry.verse.sources)
    requireThat(oracleTransmissible({...entry.verse,sources}),'oracle','Vérifiez les sources avant publication.')
  }
  const reason=field(f,'motif',1000,op==='refuser'||op==='retirer')
  await db.query(`UPDATE oracle_revelations SET state=$2,reviewer=$3,reason=$4,
    number=CASE WHEN $2='publié' THEN (SELECT coalesce(max(number),0)+1 FROM oracle_revelations) ELSE number END,
    published_at=CASE WHEN $2='publié' THEN now() ELSE published_at END WHERE id=$1`,
    [id,transition.to,actor.id,reason])
  await audit(db,actor.id,'oracle.'+op,id)
  if (entry.depositor_account && actor.id!==entry.depositor_account && op!=='examiner')
    await notify(db,entry.depositor_account,'Une décision a été consignée sur votre dossier du Livre des Révélations.')
  return (own ? revelationsPath : revelationsOffice)+'?dossier='+id
}
