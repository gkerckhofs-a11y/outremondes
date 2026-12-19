import { effectiveMandatesSql } from './house-mandates'
import { rows, type Db } from './db'
import { eventUrl } from './encounter-formats'

export type DailyItem = { key: string; label: string; href: string; when?: Date; houseUpdate?: Date; format?: string; reply?: string; audience?: string }
export async function dailyAgenda(db: Db, account: string, house: string, meetings: boolean) {
  const [polls, events, signatures, applications, homages, oaths] = await Promise.all([
    rows(
      db,
      `SELECT p.id,t.id document,t.title,t.kind,p.closes_at,v.ballot FROM political_voters v
      JOIN political_polls p ON p.id=v.poll JOIN political_texts t ON t.id=p.document
      WHERE v.account=$1 AND p.result IS NULL AND p.closes_at>now() AND t.state IN ('débat','vote')
      AND ((t.kind IN ('alliance','serment') AND p.constituency=$2 AND $2 IN (t.first_house,t.second_house)) OR
        (t.kind='loi' AND EXISTS (SELECT FROM political_seats s WHERE s.holder=$1 AND s.seat=v.seat AND s.chamber=p.constituency AND (s.chamber<>'lords' OR s.seat=$2))))
      ORDER BY p.closes_at,p.id`,
      [account, house],
    ),
    rows(
      db,
      `SELECT r.id,r.title,r.kind,r.starts_at,g.reply,e.audience,e.event meeting,
        CASE WHEN e.audience='maison' AND e.house_scope=$3 AND e.state='publié' THEN
          (SELECT max(log.created_at) FROM events log WHERE log.target=r.id::text
           AND log.action IN ('rencontre.publier','rencontre.modifier','rendez-vous.published'))
        END house_update
      FROM social_receptions r
      LEFT JOIN social_guests g ON g.reception=r.id AND g.guest=$1 LEFT JOIN gn_events e ON e.event=r.id
      WHERE NOT r.cancelled AND r.starts_at>=now() AND (r.host=$1 OR g.guest=$1 AND g.reply<>'décliné' OR ($2 AND g.guest IS NULL AND e.state='publié' AND e.ends_at>now() AND (e.audience='ouverte' OR e.audience='maison' AND e.house_scope=$3)))
      AND (e.event IS NULL OR ($2 AND e.state NOT IN ('annulé','clos') AND (r.host=$1 OR e.state='publié')))
      AND (NOT EXISTS(SELECT 1 FROM rp_event_editions_v51 rp WHERE rp.event=e.event)
        OR EXISTS(SELECT 1 FROM rp_adult_attestations_v51 att WHERE att.account=$1))
      ORDER BY r.starts_at,r.id`,
      [account, meetings, house],
    ),
    rows(
      db,
      `SELECT t.id,t.title,p.mandate_until FROM political_polls p JOIN political_texts t ON t.id=p.document
      WHERE p.delegate=$1 AND p.constituency=$2 AND $2 IN (t.first_house,t.second_house) AND t.kind IN ('alliance','serment')
      AND t.state IN ('débat','signé') AND p.result='adopté' AND p.signed_at IS NULL AND p.mandate_until>now()`,
      [account, house],
    ),
    rows(
      db,
      `SELECT x.id,h.name FROM applications x JOIN houses h ON h.id=x.house JOIN ${effectiveMandatesSql} m
      ON m.scope=h.id AND m.role='recruter' AND m.account=$1 WHERE x.state='envoyée' ORDER BY x.created_at`,
      [account],
    ),
    rows(
      db,
      `SELECT h.id,h.name FROM homages t JOIN houses h ON h.id=t.house AND h.overlord=t.overlord JOIN ${effectiveMandatesSql} m
      ON m.scope=t.overlord AND m.role='hommage' AND m.account=$1 WHERE t.decision='proposé'
      AND h.state IN ('projet','soumis','correction','refusé') AND t.version=(SELECT max(v.version) FROM homages v WHERE v.house=h.id)`,
      [account],
    ),
    rows(db,`SELECT t.id,t.title FROM political_texts t WHERE t.kind='serment' AND t.state='débat'
      AND ($2=t.sponsor_house OR (t.dispatched_at IS NOT NULL AND $2 IN(t.first_house,t.second_house)))
      AND NOT EXISTS(SELECT FROM political_polls p WHERE p.document=t.id AND p.constituency=$2)
      AND (EXISTS(SELECT FROM titles s JOIN people p ON p.id=s.person WHERE p.account=$1 AND s.house=$2 AND s.ended_at IS NULL)
        OR EXISTS(SELECT FROM ${effectiveMandatesSql} rights WHERE account=$1 AND scope=$2 AND role='conseiller'))`,[account,house]),
  ])
  const actions: DailyItem[] = [],
    agenda: DailyItem[] = []
  for (const p of polls) {
    const item = {
      key: p.id,
      label: 'Vote · ' + p.title,
      href: '/jeu/politique?vue=' + (p.kind === 'loi' ? 'lois' : 'conseil') + '&dossier=' + p.document,
      when: p.closes_at,
    }
    agenda.push(item)
    if (!p.ballot) actions.push(item)
  }
  for (const e of events) {
    const item = {
      key: e.id,
      label: e.title,
      format:e.kind,reply:e.reply,audience:e.audience||'cartons',
      href: e.meeting ? eventUrl(e.id) : '/jeu/politique?vue=saison#reception-' + e.id,
      when: e.starts_at,
      ...(e.house_update ? {houseUpdate:e.house_update} : {}),
    }
    agenda.push(item)
    if (e.reply === 'invité') actions.push({ ...item, label: 'Invitation · ' + e.title })
  }
  for (const p of signatures)
    actions.push({
      key: 's-' + p.id,
      label: 'Signer · ' + p.title,
      href: '/jeu/politique?dossier=' + p.id,
      when: p.mandate_until,
    })
  for (const a of applications)
    actions.push({
      key: a.id,
      label: 'Examiner une candidature · ' + a.name,
      href: '/recrutement#demande-' + a.id,
    })
  for (const h of homages)
    actions.push({
      key: h.id,
      label: 'Examiner un hommage · ' + h.name,
      href: '/recrutement#hommage-' + h.id,
    })
  for (const o of oaths) actions.push({key:'serment-'+o.id,label:'Conseil · '+o.title,href:'/jeu/politique?vue=conseil&dossier='+o.id})
  const byTime = (a: DailyItem, b: DailyItem) =>
    (a.when?.getTime() ?? Infinity) - (b.when?.getTime() ?? Infinity)
  return { actions: actions.sort(byTime), agenda: agenda.sort(byTime) }
}
