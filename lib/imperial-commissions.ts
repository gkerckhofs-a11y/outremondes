import { effectiveMandatesSql } from './house-mandates'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { imperialOffices, imperialRecipe } from './imperial-appointments'
import { councilHref } from './palace-routes'
import { member, memberSql, uuid } from './politics'

export const commissionPath = '/institutions/gouvernement#commissariats'
export const houseCommissionPath = councilHref('salle')+'#commissariat-maison'
type Office = keyof typeof imperialOffices
export type Commission = {
  id: string
  house: string
  candidate: string
  candidate_account: string
  reference_office: Office
  reference_name: string | null
  mission: string
  starts_on: string | null
  ends_on: string | null
  accepted_at: Date | null
  published_at: Date | null
  effective_at: Date | null
  expires_at: Date | null
  closed_at: Date | null
  closure: string | null
  active: boolean
  deceased: boolean
  proposer_person: string
  house_name: string
  candidate_name: string
}
type Minister = { document: string; office: Office }

export const ministersSql = `SELECT a.document,a.office,a.nominee person,a.nominee_account account,m.name
  FROM imperial_appointments a JOIN (${memberSql}) m ON m.person=a.nominee AND m.account=a.nominee_account
  WHERE a.state='en fonction'`
export const commissionSql = `SELECT c.*,to_char(c.starts_on,'YYYY-MM-DD') starts_on,to_char(c.ends_on,'YYYY-MM-DD') ends_on,
  h.name house_name,n.sheet->>'nom' candidate_name,p.nominee proposer_person, ref_person.sheet->>'nom' reference_name,
  EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=c.candidate) AS deceased,
  (c.closed_at IS NULL AND c.effective_at<=now() AND (c.expires_at IS NULL OR c.expires_at>now())
   AND EXISTS(SELECT 1 FROM (${memberSql}) m WHERE m.person=c.candidate AND m.account=c.candidate_account
     AND m.house<>c.house)
   AND NOT EXISTS(SELECT 1 FROM titles t WHERE t.house=c.house AND t.person=c.candidate AND t.ended_at IS NULL)
   AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=c.candidate)
   AND h.state IN ('historique','reconnu')) IS TRUE AS active
  FROM imperial_commissions c JOIN houses h ON h.id=c.house
  JOIN people n ON n.id=c.candidate JOIN imperial_appointments p ON p.document=c.proposer
  LEFT JOIN imperial_appointments ref ON ref.document=c.reference_appointment
  LEFT JOIN people ref_person ON ref_person.id=ref.nominee`

export async function publishedCommissioners(db:Db) {
  if (!await imperialRecipe(db)) return []
  return rows<{id:string;house_name:string;candidate_name:string;effective_at:Date}>(db,`
    SELECT d.id,d.house_name,d.candidate_name,d.effective_at FROM (${commissionSql}) d
    JOIN people person ON person.id=d.candidate AND person.published
    JOIN houses house ON house.id=d.house AND house.listed
    WHERE d.published_at IS NOT NULL AND d.active AND nullif(d.candidate_name,'') IS NOT NULL
    ORDER BY d.house_name,d.id
  `)
}

function demand(condition: unknown, detail: string): asserts condition {
  requireThat(condition,'commissariat',detail)
}

function isoDate(raw?: string) {
  if (!raw) return null
  const parsed = new Date(raw + 'T00:00:00Z')
  demand(/^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(parsed.getTime()) &&
    raw>'0000-12-31' && parsed.toISOString().slice(0,10)===raw,'Indiquez une date valide.')
  return raw
}

async function eligible(db: Db, house: string, account: string) {
  const target=await member(db,account)
  demand(target && target.house!==house && !await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[target.person]) && !await one(db,
    'SELECT 1 FROM titles WHERE house=$1 AND person=$2 AND ended_at IS NULL',[house,target.person]),
    'Le candidat doit être actif et extérieur à cette Maison.')
  demand(await one(db,"SELECT 1 FROM houses WHERE id=$1 AND state IN ('historique','reconnu')",[house]),
    'Cette Maison n’est pas reconnue.')
  return target
}

export async function activeCommissionOpinions(db: Db, id: string) {
  return rows<{ signer: string; appointment: string; office: Office; approved: boolean; reason: string | null; name: string }>(db,
    `SELECT o.signer,o.appointment,m.office,o.approved,o.reason,m.name FROM imperial_commission_opinions o
      JOIN (${ministersSql}) m ON m.document=o.appointment AND m.person=o.signer
      WHERE o.commission=$1 ORDER BY o.signed_at,o.signer`,[id])
}

export function commissionAgreed(opinions: Awaited<ReturnType<typeof activeCommissionOpinions>>, reference: Office) {
  return opinions.length>=2 && opinions.every(o=>o.approved) && opinions.some(o=>o.office===reference)
}

async function notifyReview(db: Db, author: string) {
  await db.query(`INSERT INTO notifications(account,body)
    SELECT DISTINCT m.account,'Une demande de réexamen d’un commissariat est à traiter.'
    FROM (${ministersSql}) m WHERE m.account<>$1`,[author])
}

export async function imperialCommissionAction(db: Db, actor: Actor, f: Fields, asRegie=false) {
  demand(await imperialRecipe(db),'Les Commissariats impériaux sont fermés.')
  const operation=field(f,'operation',40)
  if(asRegie) {
    await permit(db,actor,'régie')
    demand(['proposer','publier','retirer','constater-vacance'].includes(operation),'La Régie ne peut pas fabriquer un accord ni une signature ministérielle.')
    demand(f.confirmer==='oui','Confirmez cette décision administrative.')
  }
  const player=await member(db,actor.id)
  demand(asRegie||player,'Un personnage actif est nécessaire.')
  const posts=asRegie?await rows<Minister>(db,ministersSql+' ORDER BY a.office'):
    await rows<Minister>(db,ministersSql+' AND a.nominee_account=$1 ORDER BY a.office',[actor.id])
  const chancery=posts.find(p=>p.office==='chancelier')
  const id=field(f,'dossier',36)
  demand(uuid(id),'Référence du commissariat invalide.')

  if(operation==='proposer') {
    const proposer=asRegie?posts.find(post=>post.document===f.ministre):posts[0]
    demand(proposer,'Choisissez un ministre proposant en exercice.')
    const house=field(f,'maison',90), account=field(f,'titulaire',36)
    const office=field(f,'reference',20), mission=field(f,'mission',1000)
    const starts=isoDate(f.debut), ends=isoDate(f.fin)
    demand(uuid(account) && Object.hasOwn(imperialOffices,office),'Indiquez un candidat et un ministre référent.')
    const candidate=await eligible(db,house,account)
    demand(await one(db,ministersSql+' AND a.office=$1',[office]),'Le ministère référent doit être pourvu.')
    demand(await one(db,`SELECT 1 WHERE ($1::date IS NULL OR $2::date IS NULL OR $2::date >= $1::date)
      AND ($2::date IS NULL OR $2::date >= (now() AT TIME ZONE 'Europe/Brussels')::date)`,[starts,ends]),
      'La fin du mandat doit suivre sa date d’effet et ne peut pas être passée.')
    const inserted=await one(db,`INSERT INTO imperial_commissions
      (id,house,candidate,candidate_account,proposer,reference_office,mission,starts_on,ends_on)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING RETURNING id`,
      [id,house,candidate.person,account,proposer.document,office,mission,starts,ends])
    if (!inserted) {
      demand(await one(db,`SELECT 1 FROM imperial_commissions WHERE id=$1 AND house=$2 AND candidate=$3
        AND candidate_account=$4 AND proposer=$5 AND reference_office=$6 AND mission=$7
        AND starts_on IS NOT DISTINCT FROM $8::date AND ends_on IS NOT DISTINCT FROM $9::date`,
        [id,house,candidate.person,account,proposer.document,office,mission,starts,ends]),'Cette référence est déjà utilisée.')
      return
    }
    await notify(db,account,'Une proposition de commissariat attend votre réponse dans Vie impériale.')
  } else {
    const dossier=await one<Commission>(db,commissionSql+' WHERE c.id=$1 FOR UPDATE OF c',[id])
    demand(dossier,'Dossier de commissariat indisponible.')
    const own=dossier.candidate===player?.person && dossier.candidate_account===actor.id
    const pending=!dossier.published_at && !dossier.closed_at
    if(operation==='accepter') {
      demand(own && pending && !dossier.accepted_at,'Seul le candidat peut accepter cette affectation.')
      await eligible(db,dossier.house,actor.id)
      await db.query('UPDATE imperial_commissions SET accepted_at=now() WHERE id=$1',[id])
    } else if(operation==='refuser' || operation==='retirer' || operation==='démissionner') {
      demand(operation==='refuser' ? own && pending : operation==='retirer'
        ? pending && (asRegie || chancery || posts.length && dossier.proposer_person===player?.person)
        : own && dossier.published_at && !dossier.closed_at && (!dossier.expires_at || dossier.expires_at>new Date()),
        'Cette action ne relève pas de votre mandat.')
      const closure=operation==='refuser'?'refus':operation==='retirer'?'retrait':'démission'
      await db.query('UPDATE imperial_commissions SET closed_at=now(),closure=$2 WHERE id=$1',[id,closure])
    } else if(operation==='constater-vacance') {
      demand(chancery && dossier.published_at && !dossier.closed_at && dossier.deceased,
        'La Chancellerie ne peut constater la vacance qu’après un décès reconnu.')
      await db.query("UPDATE imperial_commissions SET closed_at=now(),closure='décès' WHERE id=$1",[id])
    } else if(operation==='signer' || operation==='opposer') {
      const office=posts.find(p=>p.office===dossier.reference_office) ?? posts[0]
      demand(office && !own && pending && dossier.accepted_at,'Un ministre en exercice et indépendant du candidat doit signer après son accord.')
      const agreed=operation==='signer'
      const reason=agreed ? null : field(f,'motif',1000)
      await db.query(`INSERT INTO imperial_commission_opinions(commission,signer,appointment,approved,reason)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(commission,signer) DO UPDATE SET
          appointment=EXCLUDED.appointment,approved=EXCLUDED.approved,reason=EXCLUDED.reason,signed_at=now()`,
        [id,player?.person,office.document,agreed,reason])
      await audit(db,actor.id,'commissariat.'+operation,id,reason ?? '')
      return
    } else if(operation==='publier') {
      demand(chancery && pending && dossier.accepted_at,'Le Chancelier publie les désignations acceptées.')
      const opinions=await activeCommissionOpinions(db,id)
      const referent=opinions.find(o=>o.office===dossier.reference_office)
      demand(referent && commissionAgreed(opinions,dossier.reference_office),
        'Deux signatures de ministres en exercice, dont celle du référent, sont requises. Une opposition reste à lever.')
      const target=await eligible(db,dossier.house,dossier.candidate_account)
      demand(target.person===dossier.candidate,'Le personnage désigné a changé.')
      await db.query(`UPDATE imperial_commissions SET closed_at=expires_at,closure='échéance'
        WHERE house=$1 AND published_at IS NOT NULL AND closed_at IS NULL AND expires_at<=now()`,[dossier.house])
      demand(!await one(db,`SELECT 1 FROM imperial_commissions WHERE house=$1
        AND published_at IS NOT NULL AND closed_at IS NULL`,[dossier.house]),'Un commissariat est déjà publié pour cette Maison.')
      const published=await one(db,`UPDATE imperial_commissions SET published_at=now(),published_by=$2,reference_appointment=$3,
        effective_at=greatest(now(),starts_on::timestamp AT TIME ZONE 'Europe/Brussels'),
        expires_at=(ends_on+1)::timestamp AT TIME ZONE 'Europe/Brussels'
        WHERE id=$1 AND (ends_on IS NULL OR ends_on>=(now() AT TIME ZONE 'Europe/Brussels')::date)
        RETURNING effective_at,expires_at`,[id,chancery.document,referent.appointment])
      demand(published,'La période de l’affectation est échue.')
      const date=(value: Date)=>value.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})
      const notice=[`Commissaire impérial : ${dossier.candidate_name}. Maison : ${dossier.house_name}.`,
        `Prise d’effet le ${date(published.effective_at)}${dossier.ends_on ? ' · Dernier jour : '+dossier.ends_on : ''}.`,
        `Ministre référent : ${imperialOffices[dossier.reference_office].title} · ${referent.name}.`,dossier.mission,
        'Mandat de représentation administrative. Le Conseil de la Maison peut en demander le réexamen.'].join('\n')
      const recipients=await rows<{ recipient:string }>(db,`INSERT INTO political_messages(id,author,recipient,title,body)
        SELECT gen_random_uuid(),$1,m.account,'Affectation d’un Commissaire impérial',$3 FROM (${memberSql}) m
        WHERE (m.house=$2 AND (m.lord OR EXISTS(SELECT 1 FROM ${effectiveMandatesSql} s WHERE s.account=m.account
          AND s.scope=$2 AND s.role='conseiller'))) OR m.person=$4
        RETURNING recipient`,[actor.id,dossier.house,notice,dossier.candidate])
      for(const row of recipients) await notify(db,row.recipient,'Une missive officielle de la Chancellerie vous attend.')
    } else if(operation==='demander-réexamen') {
      demand(player?.house===dossier.house && dossier.published_at && !dossier.closed_at &&
        (!dossier.expires_at || dossier.expires_at>new Date()),'Seuls les membres de la Maison concernée peuvent demander le réexamen.')
      demand(!await one(db,'SELECT 1 FROM imperial_commission_reviews WHERE commission=$1 AND author=$2 AND responded_at IS NULL',[id,player?.person]),
        'Une demande de réexamen est déjà ouverte pour cette affectation.')
      await db.query(`INSERT INTO imperial_commission_reviews(id,commission,author,reason)
        VALUES(gen_random_uuid(),$1,$2,$3)`,[id,player?.person,field(f,'motif',1000)])
      await notifyReview(db,actor.id)
    } else if(operation==='répondre-réexamen') {
      demand(chancery,'Le Chancelier consigne la réponse au réexamen.')
      const review=field(f,'demande',36)
      demand(uuid(review) && await one(db,`UPDATE imperial_commission_reviews SET response=$3,responded_by=$4,responded_at=now()
        WHERE id=$1 AND commission=$2 AND responded_at IS NULL RETURNING id`,[review,id,field(f,'reponse',1000),chancery.document]),
        'Cette demande a déjà été traitée ou est indisponible.')
    } else demand(false,'Opération de commissariat inconnue.')
  }
  await audit(db,actor.id,(asRegie?'régie.':'')+'commissariat.'+operation,id,asRegie?field(f,'motif',1000):'')
}
