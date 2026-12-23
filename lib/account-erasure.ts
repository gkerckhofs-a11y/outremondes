import {createHash,randomBytes} from 'node:crypto'
import {one,rows,permit,requireThat,type Db,type Actor,type Fields} from './db'
import {uuid} from './politics'

export const erasureSubject='Suppression de mon compte et de mes données'
export const erasurePath='/regie/effacement'
const openStages=['demandée','vérifiée','accès fermé']
export async function requestErasure(db:Db,account:string){
  const raw=randomBytes(32).toString('base64url')
  await db.query(`INSERT INTO account_erasure_cases(account,receipt_digest) VALUES($1,$2)
    ON CONFLICT(account) WHERE account IS NOT NULL AND stage IN ('demandée','vérifiée','accès fermé')
    DO UPDATE SET receipt_digest=excluded.receipt_digest`,[account,digest(raw)])
  return raw
}
export const requestPublicErasure=(db:Db,ticket:string,receipt:string)=>db.query(
  'INSERT INTO account_erasure_cases(public_ticket,receipt_digest) VALUES($1,$2) ON CONFLICT DO NOTHING',[ticket,receipt])
export async function erasureReceipt(db:Db,raw:string){
  const c=await one(db,'SELECT stage FROM account_erasure_cases WHERE receipt_digest=$1',[digest(raw)])
  return c?{subject:erasureSubject,message:'Suivi de votre demande d’effacement. Conservez ce lien privé.',reply:'État : '+c.stage+'.'}:null
}
export const erasureLocked=async(db:Db,account:string)=>Boolean(await one(db,
  "SELECT 1 FROM account_erasure_cases WHERE account=$1 AND stage='accès fermé'",[account]))
const ident=(s:string)=>'"'+s.replaceAll('"','""')+'"'
type Reference={schema:string;table_name:string;column_name:string;target:string;target_key:string}
type Count=Reference&{linked:number}

/** Counts only; no contents leave the database. All direct simple FK references
 * are considered including CASCADE, so newly added relations fail closed. */
export async function erasureInventory(db:Db,account:string,person?:string):Promise<Count[]>{
  const refs=await rows<Reference>(db,`SELECT DISTINCT n.nspname schema,t.relname table_name,k.attname column_name,
      r.relname target,pk.attname target_key
    FROM pg_constraint fk JOIN pg_class t ON t.oid=fk.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace
    JOIN pg_class r ON r.oid=fk.confrelid
    JOIN pg_attribute k ON k.attrelid=t.oid AND k.attnum=fk.conkey[1]
    JOIN pg_attribute pk ON pk.attrelid=r.oid AND pk.attnum=fk.confkey[1]
    WHERE fk.contype='f' AND fk.confrelid IN ('accounts'::regclass,'people'::regclass)
    AND cardinality(fk.conkey)=1 AND cardinality(fk.confkey)=1 ORDER BY schema,table_name,column_name`)
  // Refuse to claim full coverage if schema evolves to composite or non-ID foreign keys.
  requireThat(!await one(db,`SELECT 1 FROM pg_constraint WHERE contype='f'
     AND confrelid IN ('accounts'::regclass,'people'::regclass) AND cardinality(conkey)<>1`),
    'effacement','Une nouvelle relation composite exige un audit technique.')
  const relevant=refs.filter(r=>r.target==='accounts'||person)
  requireThat(relevant.every(r=>r.target_key==='id'),'effacement','Une nouvelle clé de référence exige un audit technique.')
  if(!relevant.length)return []
  const parts=relevant.map((r,i)=>`SELECT ${i} pos,count(*)::int linked FROM ${ident(r.schema)}.${ident(r.table_name)}
     WHERE ${ident(r.column_name)}=${r.target==='accounts'?'$1':'$2'}::uuid`)
  // Single round trip (rather than hundreds of queries over a production network).
  const counts=await rows<{pos:number;linked:number}>(db,parts.join(' UNION ALL '),person?[account,person]:[account])
  return counts.filter(c=>c.linked>0).map(c=>({...relevant[c.pos],linked:c.linked}))
}

const privateTables=[
  'sessions','tokens','notifications','support','player_drafts','recruitment_mail',
  'nexus_reads','nexus_follows','nexus_digest','player_guide_marks','account_legal_acceptances_v51',
  'account_age_reviews_v51','oracle_ai_preferences',
] as const
const privateEvents=['verification','reset','aide.demande','connexion','connexion.google.lier','connexion.google']
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')

/** Deliberately narrow automated purge. Never rewrites official acts, canonical
 * characters, balances, published editions or third-party evidence. An unknown
 * reference aborts the transaction, including all earlier cleanup. */
async function purgeAccount(db:Db,account:string,caseId:string){
  const target=await one(db,"SELECT id,email,suspended,kind FROM accounts WHERE id=$1 FOR UPDATE",[account])
  requireThat(target?.suspended,'effacement','Fermez d’abord les accès.')
  // Never rely on an unreviewed cascade from a directly purged private table.
  const purgeTables=[...privateTables,'social_blocks','rumor_blocks','content_author_blocks','sheet_versions','public_support','approved_registrations','throttle','events']
  requireThat(!await one(db,`SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid IN (SELECT to_regclass(t) FROM unnest($1::text[]) t)
    AND NOT (confrelid='public_support'::regclass AND conrelid='account_erasure_cases'::regclass)`,[purgeTables]),'effacement','Une nouvelle dépendance indirecte exige un audit technique.')
  const p=await one(db,'SELECT id,state,historical FROM people WHERE account=$1 FOR UPDATE',[account])
  requireThat(!p||!p.historical,'effacement','Personnage historique : arbitrage nécessaire.')
  // Personal preferences are deleted only for the target; no cascade into game
  // records is manually triggered. Other users' subscriptions to an erased
  // person reference that person, not their own account data.
  for(const name of privateTables)await db.query('DELETE FROM '+ident(name)+' WHERE account=$1',[account])
  await db.query('DELETE FROM social_blocks WHERE owner=$1 OR contact=$1',[account])
  await db.query('DELETE FROM rumor_blocks WHERE owner=$1',[account])
  await db.query('DELETE FROM content_author_blocks WHERE owner=$1 OR author=$1',[account])
  if(p){
    await db.query('DELETE FROM rumor_blocks WHERE signature=$1',[p.id])
    await db.query('DELETE FROM player_guide_marks WHERE person=$1',[p.id])
    await db.query('DELETE FROM nexus_follows WHERE person=$1',[p.id])
    // Versioned sheets are the person's own drafts; published/canonical/game
    // references are checked separately below before deleting the person.
    await db.query('DELETE FROM sheet_versions WHERE person=$1',[p.id])
  }
  await db.query('DELETE FROM public_support WHERE lower(email)=$1',[target.email.toLowerCase()])
  await db.query('DELETE FROM approved_registrations WHERE email=$1',[target.email.toLowerCase()])
  // Revoke unused invitations without erasing someone else's issuing history.
  await db.query('UPDATE invitations SET revoked=true,email=NULL WHERE lower(email)=$1 AND used_by IS NULL',[target.email.toLowerCase()])
  await db.query('DELETE FROM throttle WHERE key=ANY($1::text[])',[
    ['register:','login:','verification','reset','aide:','google-staff:'].map(k=>digest(k+target.email.toLowerCase()))])
  await db.query('DELETE FROM events WHERE (actor=$1::uuid OR target=$1::uuid::text) AND action=ANY($2::text[])',[account,privateEvents])
  // Erasure cases must not be left tied to the account, but preserve minimal
  // proof, independent of the old original identifiers.
  await db.query('UPDATE account_erasure_cases SET account=NULL,public_ticket=NULL WHERE id=$1',[caseId])
  // A preparatory application may trigger recruitment mail; all actual game
  // relations must be reviewed rather than mass-deleted.
  const refs=await erasureInventory(db,account,p?.id)
  const other=refs.filter(r=>!(r.schema==='public'&&(
    (r.table_name==='people'&&r.column_name==='account')||
    (r.table_name==='seats'&&r.column_name==='account')
  )))
  requireThat(!other.length,'effacement','Effacement non exécuté : des dépendances restent à examiner ('+other.slice(0,8).map(r=>r.table_name+'.'+r.column_name).join(', ')+').')
  // Non-FK references in audit targets and invitations have explicit checks.
  requireThat(!await one(db,'SELECT 1 FROM events WHERE target=$1 OR ($2::text IS NOT NULL AND target=$2) LIMIT 1',[account,p?.id??null]),
    'effacement','Des références dans le journal doivent être examinées.')
  requireThat(!await one(db,'SELECT 1 FROM invitations WHERE lower(email)=$1 LIMIT 1',[target.email.toLowerCase()]),'effacement','Une invitation historique doit être examinée.')
  // seats has one known cascade (activation_due); refuse newly introduced
  // dependencies, even if they would otherwise cascade.
  requireThat(!await one(db,`SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid='seats'::regclass
    AND conrelid<>'activation_due'::regclass`),'effacement','Une nouvelle dépendance du rattachement doit être auditée.')
  await db.query('DELETE FROM activation_due WHERE account=$1',[account])
  await db.query('DELETE FROM seats WHERE account=$1',[account])
  if(p)await db.query('DELETE FROM people WHERE id=$1',[p.id])
  await db.query('DELETE FROM accounts WHERE id=$1',[account])
  requireThat(!await one(db,'SELECT 1 FROM accounts WHERE id=$1',[account]),'effacement','Le compte existe encore.')
}
export async function erasureAction(db:Db,a:Actor,f:Fields){
  await permit(db,a,'régie')
  requireThat(uuid(f.id),'effacement','Dossier invalide.')
  const c=await one(db,'SELECT * FROM account_erasure_cases WHERE id=$1 FOR UPDATE',[f.id])
  requireThat(c&&openStages.includes(c.stage),'effacement','Dossier fermé ou introuvable.')
  if(f.operation==='annuler'){
    requireThat(c.stage!=='accès fermé'&&f.confirmer==='oui','effacement','Un dossier dont l’accès est fermé ne peut pas être annulé depuis cette page.')
    await db.query("UPDATE account_erasure_cases SET stage='annulée',account=NULL,public_ticket=NULL,closed_at=now(),reviewer=$2 WHERE id=$1",[c.id,a.id])
    return
  }
  if(f.operation==='vérifier'){
    requireThat(c.stage==='demandée'&&f.identite==='oui','effacement','Vérifiez l’identité du demandeur.')
    const match=c.account??(await one(db,`SELECT a.id FROM public_support s JOIN accounts a ON lower(a.email)=lower(s.email)
      WHERE s.id=$1 AND s.subject=$2`,[c.public_ticket,erasureSubject]))?.id
    requireThat(match&&match!==a.id,'effacement','Aucun compte correspondant à cette demande.')
    const target=await one(db,`SELECT a.kind,EXISTS(SELECT 1 FROM mandates m WHERE m.account=a.id AND m.role='régie') staff
      FROM accounts a WHERE a.id=$1`,[match])
    requireThat(target&&!target.staff&&target.kind!=='npc','effacement','Les comptes de régie et non-joueurs nécessitent une procédure distincte.')
    requireThat(!await one(db,"SELECT 1 FROM account_erasure_cases WHERE id<>$1 AND account=$2 AND stage=ANY($3::text[])",[c.id,match,openStages]),'effacement','Un dossier existe déjà pour ce compte.')
    await db.query("UPDATE account_erasure_cases SET account=$2,stage='vérifiée',verified_at=now(),reviewer=$3 WHERE id=$1",[c.id,match,a.id])
    return
  }
  requireThat(c.account&&c.account!==a.id,'effacement','Compte indisponible.')
  requireThat(!await one(db,"SELECT 1 FROM mandates WHERE account=$1 AND role='régie'",[c.account]),'effacement','Dossier concernant un compte de régie.')
  if(f.operation==='fermer'){
    requireThat(c.stage==='vérifiée'&&f.confirmer==='oui','effacement','Confirmez la fermeture des accès.')
    await db.query('UPDATE accounts SET suspended=true WHERE id=$1',[c.account])
    await db.query('DELETE FROM sessions WHERE account=$1',[c.account])
    await db.query('DELETE FROM tokens WHERE account=$1',[c.account])
    await db.query("UPDATE account_erasure_cases SET stage='accès fermé',reviewer=$2 WHERE id=$1",[c.id,a.id])
    return
  }
  requireThat(f.operation==='effacer'&&c.stage==='accès fermé'&&f.confirmer==='oui'&&f.externes==='oui'&&f.archives==='oui','effacement','Contrôlez les dépendances, les données indirectes et les prestataires avant de confirmer.')
  await purgeAccount(db,c.account,c.id)
  await db.query("UPDATE account_erasure_cases SET stage='traitée',closed_at=now(),reviewer=$2 WHERE id=$1",[c.id,a.id])
}
