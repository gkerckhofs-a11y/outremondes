import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeGuest } from './encounter-access'
import { createEvent, eventFields, finishEncounter } from './encounter-events'
import { eventUrl, fieldOffice, meetingsHome, meetingsProposal, encounterMode, validEncounterMode } from './encounter-formats'
import { uuid } from './professional'
import { economyTest } from './economy-ledger'

export const rpDesk = meetingsHome
export const rpProposal = meetingsProposal
export const rpRegie = fieldOffice + '?vue=propositions'
export const rpAttestationVersion = 'V5.1.01-18ans'
export const organizerTerms = {
  autonome: 'Je confirme organiser cette rencontre de manière autonome et assumer les responsabilités de son organisateur réel.',
  assurances: 'Je m’engage à obtenir les autorisations nécessaires, à prendre les mesures de sécurité adaptées et à disposer des assurances couvrant les risques.',
  accueil: 'Je déterminerai les conditions d’accueil, notamment pour les mineurs, et informerai les participants des consignes.',
  cadre: 'Je comprends que le kit et le sceau constituent un support de jeu et ne valent ni assurance, ni certification de sécurité, ni coorganisation automatique.',
} as const

export const adultForRp = (db: Db, account: string) => one(db,
  'SELECT 1 FROM rp_adult_attestations_v51 WHERE account=$1 AND version=$2', [account, rpAttestationVersion])

async function attest(db: Db, actor: Actor, f: Fields) {
  if (f.majeur === 'oui') await db.query(
    'INSERT INTO rp_adult_attestations_v51(account,version) VALUES($1,$2) ON CONFLICT(account) DO UPDATE SET version=EXCLUDED.version,attested_at=now() WHERE rp_adult_attestations_v51.version<>EXCLUDED.version',
    [actor.id, rpAttestationVersion])
  requireThat(await adultForRp(db, actor.id), 'majorité', 'Confirmez avoir 18 ans révolus pour accéder à ce parcours.')
}

function readLinks(f: Fields) {
  return [1, 2, 3].flatMap(index => {
    const title = field(f, 'lien-titre-' + index, 80, false)
    const raw = field(f, 'lien-url-' + index, 1000, false)
    if (!title && !raw) return []
    let url: URL | undefined
    try { url = new URL(raw) } catch {}
    requireThat(title && url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password,
      'lien', 'Chaque lien doit avoir un intitulé et une adresse HTTP ou HTTPS valide.')
    return [{ title, href: url.href }]
  })
}

export const rpEditions = (db: Db, account: string) => rows(db,
  `SELECT DISTINCT ON (v.event) v.*,r.title FROM rp_event_editions_v51 v
   JOIN social_receptions r ON r.id=v.event WHERE r.host=$1 ORDER BY v.event,v.edition DESC`, [account])

export async function rpQueue(db: Db, actor: Actor, event?: string) {
  await permit(db, actor, 'régie')
  return rows(db,
  `SELECT v.*,p.sheet->>'nom' organizer,a.email,r.host,e.state AS event_state,r.cancelled,
     EXISTS(SELECT FROM aura_meeting_seals s WHERE s.event=v.event AND s.issued_revision=e.revision AND s.approval IS NOT NULL AND NOT s.revoked) AS has_qr
   FROM rp_event_editions_v51 v JOIN social_receptions r ON r.id=v.event JOIN gn_events e ON e.event=v.event
   JOIN accounts a ON a.id=r.host JOIN people p ON p.account=a.id
   WHERE v.state IN ('submitted','published','changes','rejected') AND ($1::uuid IS NULL OR v.event=$1)
   ORDER BY (v.state='submitted') DESC,v.submitted_at DESC,v.edition DESC`, [event || null])
}

export async function rpAgenda(db: Db, account: string) {
  return rows(db, `SELECT e.event,r.title,r.kind,r.invitation,r.starts_at,e.ends_at,e.public_place,
      p.sheet->>'nom' organizer,v.image,v.content,e.state,
      EXISTS(SELECT FROM aura_meeting_seals s WHERE s.event=e.event AND s.issued_revision=e.revision AND s.approval IS NOT NULL AND NOT s.revoked) AS has_qr
    FROM rp_event_editions_v51 v JOIN gn_events e ON e.event=v.event
    JOIN social_receptions r ON r.id=e.event JOIN people p ON p.account=r.host
    WHERE v.state='published' AND e.audience='ouverte' AND
      (NOT r.cancelled OR EXISTS(SELECT FROM rp_event_interests_v51 i JOIN people interested ON interested.id=i.person
        WHERE i.event=e.event AND interested.account=$1))
    ORDER BY r.starts_at,e.event`, [account])
}

/** Agenda des rencontres réellement publiées, sans les brouillons, les projets en attente
 * ni les informations pratiques réservées. Les cartons privés restent dans les invitations.
 */
export async function publishedMeetingAgenda(db:Db, actor:Actor) {
  const guest=await activeGuest(db,actor)
  if(!await adultForRp(db,actor.id))return null
  return rows(db,`SELECT e.event,r.title,r.kind,r.invitation,r.starts_at,e.ends_at,e.public_place,
      p.name AS organizer,v.image,v.content->>'format' AS modality,v.content->>'experience' AS experience,
      e.audience,
      EXISTS(SELECT FROM aura_meeting_seals s WHERE s.event=e.event AND s.issued_revision=e.revision AND s.approval IS NOT NULL AND NOT s.revoked) AS has_qr
    FROM gn_events e JOIN social_receptions r ON r.id=e.event
    JOIN LATERAL (SELECT sheet->>'nom' name FROM people WHERE account=r.host ORDER BY (state='actif') DESC,id LIMIT 1) p ON true
    LEFT JOIN rp_event_editions_v51 v ON v.event=e.event AND v.state='published'
    WHERE e.state='publié' AND e.ends_at>statement_timestamp() AND NOT r.cancelled
      AND ((v.event IS NOT NULL AND e.audience='ouverte') OR
        (NOT EXISTS(SELECT 1 FROM rp_event_editions_v51 x WHERE x.event=e.event)
         AND (e.audience='ouverte' OR e.audience='maison' AND e.house_scope=$1)))
    ORDER BY r.starts_at,e.event`,[guest.house])
}

export async function rpEventPictureVisible(db: Db, actor: Actor, image: string) {
  const guest = await one(db, 'SELECT id FROM people WHERE account=$1 AND state=\'actif\'', [actor.id])
  if (!guest || !await adultForRp(db, actor.id)) return null
  return one(db, `SELECT m.bytes FROM media m JOIN rp_event_editions_v51 v ON v.image=m.id
    JOIN gn_events e ON e.event=v.event JOIN social_receptions r ON r.id=v.event
    WHERE m.id=$1 AND v.state='published' AND NOT r.cancelled AND
      (e.audience='ouverte' OR EXISTS(SELECT FROM social_guests g WHERE g.reception=e.event AND g.guest=$2 AND g.reply='accepté'))
    LIMIT 1`, [image, actor.id])
}

export async function rpInterest(db: Db, actor: Actor, event: string, operation: string) {
  const guest = await activeGuest(db, actor)
  await attest(db, actor, {})
  const published = await one(db, `SELECT r.host FROM rp_event_editions_v51 v JOIN gn_events e ON e.event=v.event
    JOIN social_receptions r ON r.id=v.event WHERE v.event=$1 AND v.state='published'
    AND e.audience='ouverte' AND e.state='publié' AND e.ends_at>now() AND NOT r.cancelled`, [event])
  requireThat(published && published.host!==actor.id, 'rendez-vous', 'Cette annonce ne reçoit pas de participations.')
  if (operation === 'participer')
    await db.query('INSERT INTO rp_event_interests_v51(event,person) VALUES($1,$2) ON CONFLICT DO NOTHING', [event, guest.person])
  else await db.query('DELETE FROM rp_event_interests_v51 WHERE event=$1 AND person=$2', [event, guest.person])
}

async function notifyRpInterest(db: Db, event: string, body: string) {
  await db.query(`INSERT INTO notifications(account,body)
    SELECT DISTINCT p.account,$2 FROM rp_event_interests_v51 i JOIN people p ON p.id=i.person
    WHERE i.event=$1 AND p.account IS NOT NULL`, [event, body])
}

export async function rpPlayerAction(db: Db, actor: Actor, f: Fields, image: () => Promise<Buffer | null>) {
  const guest = await activeGuest(db, actor)
  await attest(db, actor, f)
  if (f.operation === 'attester') return f.retour === rpProposal || f.retour === '/contact?vue=proposer' ? rpProposal : rpDesk
  const event = uuid(f.rencontre)
  if (f.operation === 'participer' || f.operation === 'se-retirer') {
    await rpInterest(db, actor, event, f.operation)
    return eventUrl(event)
  }
  requireThat(guest.house,'maison','Proposer une rencontre nécessite une Maison reconnue. Vous pouvez participer aux rencontres ouvertes.')
  const main = await one(db, `SELECT r.host,r.cancelled,e.state FROM social_receptions r
    JOIN gn_events e ON e.event=r.id WHERE r.id=$1`, [event])
  requireThat(!main || main.host===actor.id && !main.cancelled && ['brouillon','publié'].includes(main.state),
    'rendez-vous', 'Cette proposition est indisponible.')
  const last = await one(db, 'SELECT * FROM rp_event_editions_v51 WHERE event=$1 ORDER BY edition DESC LIMIT 1', [event])
  requireThat(!main || last, 'rendez-vous', 'Ce rendez-vous ne passe pas par le formulaire de proposition.')
  const returnTo = rpProposal + '&rencontre=' + event
  if (f.operation === 'retirer') {
    requireThat(last && ['submitted','draft'].includes(last.state), 'rendez-vous', 'Aucune proposition ouverte à retirer.')
    await db.query("UPDATE rp_event_editions_v51 SET state='withdrawn' WHERE event=$1 AND edition=$2", [event, last.edition])
    return returnTo
  }
  requireThat(['brouillon','soumettre'].includes(f.operation), 'rendez-vous', 'Action inconnue.')
  requireThat(last?.state!=='submitted' && Number(f.version)===(last?.edition ?? 0),
    'rendez-vous', 'Cette proposition a changé ou attend déjà la décision de la Régie.')
  const experience = encounterMode(f.experience || last?.content?.experience, f.format)
  requireThat(!f.experience || validEncounterMode(f.experience,f.format),'rendez-vous','Choisissez un type compatible avec votre expérience de rencontre.')
  const format = field(f, 'modalite', 20)
  requireThat(['physique','en ligne','hybride'].includes(format), 'rendez-vous', 'Indiquez le mode de rencontre.')
  requireThat(['ouverte','cartons'].includes(f.portee), 'rendez-vous', 'Choisissez qui peut voir cette rencontre.')
  const contact = field(f, 'responsable', 160, false)
  const kit = f.kit==='oui'
  const physical = format !== 'en ligne'
  const declarations = physical ? Object.keys(organizerTerms).filter(key => f[key]==='oui') : []
  if (f.operation==='soumettre' && physical)
    requireThat(contact && declarations.length===Object.keys(organizerTerms).length,
      'organisateur', 'Indiquez le responsable et confirmez les quatre attestations organisateur.')
  const fields: Fields = Object.fromEntries(
    ['titre','format','texte','pratique','lieu','acces','frais','debut','fin','portee','jauge','signature']
      .map(key => [key, f[key] || '']))
  fields.admission = 'sur demande'
  const values = await eventFields(db, guest, fields)
  requireThat(values.start > new Date(), 'horaire', 'Choisissez un début à venir.')
  const links = readLinks(f)
  const bytes = await image()
  requireThat(!bytes || f.droits==='oui', 'image', 'Confirmez les droits sur l’image et le droit à l’image des personnes représentées.')
  const imageId = bytes ? (await one(db, 'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id', [actor.id, bytes]))!.id
    : f.retirer_image==='oui' ? null : last?.image ?? null
  if (!main) await createEvent(db, guest, fields, event)
  const content = { fields, experience, format, contact, kit, declarations, declarationVersion: rpAttestationVersion, links,
    start: values.start.toISOString(), end: values.end.toISOString() }
  const submitted = f.operation==='soumettre'
  if (last?.state==='draft') await db.query("UPDATE rp_event_editions_v51 SET state='superseded' WHERE event=$1 AND edition=$2", [event, last.edition])
  await db.query(`INSERT INTO rp_event_editions_v51(event,edition,state,content,image,submitted_at)
    VALUES($1,$2,$3,$4,$5,CASE WHEN $3='submitted' THEN now() END)`,
    [event, (last?.edition ?? 0)+1, submitted ? 'submitted' : 'draft', content, imageId])
  if (submitted) {
    await audit(db, actor.id, 'rendez-vous.soumis', event, String((last?.edition ?? 0)+1))
    await db.query(`INSERT INTO notifications(account,body)
      SELECT a.id,'Une proposition attend dans la Régie des rencontres.'
      FROM accounts a JOIN mandates m ON m.account=a.id AND m.role='régie' AND m.scope=''
      WHERE a.verified AND NOT a.suspended`)
  }
  return returnTo
}

export async function rpReview(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Cette régie est réservée à l’essai.')
  const event = uuid(f.rencontre)
  const edition = Number(f.version)
  if (f.operation==='annuler') {
    const active = await one(db,`SELECT r.host,r.title FROM rp_event_editions_v51 v
      JOIN gn_events e ON e.event=v.event JOIN social_receptions r ON r.id=e.event
      WHERE v.event=$1 AND v.edition=$2 AND v.state='published' AND e.state='publié' AND NOT r.cancelled`,[event,edition])
    requireThat(active,'rendez-vous','Ce rendez-vous ne peut plus être annulé.')
    const reason = field(f,'motif',1000)
    await finishEncounter(db,event,active.title,true,true,'')
    await audit(db,actor.id,'rendez-vous.annulé',event,reason)
    await notify(db,active.host,'La Régie a annulé votre rendez-vous · '+active.title)
    return rpRegie+'&rencontre='+event
  }
  if (f.operation==='kit-approuver') {
    const kit = await one(db,`UPDATE rp_event_editions_v51 v SET kit_approved_at=now(),kit_approved_by=$3
      FROM gn_events e JOIN social_receptions r ON r.id=e.event
      WHERE v.event=$1 AND v.edition=$2 AND v.event=e.event AND v.state='published'
        AND v.content->>'kit'='true' AND v.kit_approved_at IS NULL AND e.state='publié'
        AND e.ends_at>now() AND NOT r.cancelled RETURNING r.host`,[event,edition,actor.id])
    requireThat(kit,'rendez-vous','Ce kit n’est plus en attente.')
    await audit(db,actor.id,'rendez-vous.kit-approuvé',event,String(edition))
    await notify(db,kit.host,'La Régie a approuvé votre kit. Retrouvez-le sur la page de votre rencontre.')
    return rpRegie + '&rencontre=' + event
  }
  const proposal = await one(db, `SELECT v.*,r.host,r.cancelled,e.state AS event_state,u.verified,u.suspended
    FROM rp_event_editions_v51 v JOIN social_receptions r ON r.id=v.event JOIN gn_events e ON e.event=v.event
    JOIN accounts u ON u.id=r.host WHERE v.event=$1 AND v.edition=$2 AND v.state='submitted'`, [event, edition])
  requireThat(proposal && !proposal.cancelled && ['brouillon','publié'].includes(proposal.event_state),
    'rendez-vous', 'Cette proposition n’est plus en attente.')
  requireThat(['publier','complément','refuser'].includes(f.operation), 'rendez-vous', 'Décision inconnue.')
  const reason = field(f, 'motif', 1000, f.operation!=='publier')
  let state = f.operation==='complément' ? 'changes' : 'rejected'
  if (f.operation==='publier') {
    requireThat(proposal.verified && !proposal.suspended && await adultForRp(db, proposal.host),
      'rendez-vous', 'Le compte de l’organisateur doit rester autorisé.')
    const organizer = await activeGuest(db, {id:proposal.host,elevated:false})
    const fields = proposal.content.fields as Fields
    const values = await eventFields(db, organizer, fields)
    requireThat(values.start > new Date(), 'horaire', 'Choisissez un rendez-vous à venir.')
    const span = (values.end.getTime()-values.start.getTime()) / 60_000
    requireThat(!(await one(db, 'SELECT 1 FROM gn_programme WHERE event=$1 AND NOT withdrawn AND starts+duration>$2', [event, span])),
      'horaire', 'Le programme existant dépasse ces horaires. Ajustez le programme ou prolongez le créneau.')
    const previous = await one(db, "UPDATE rp_event_editions_v51 SET state='superseded' WHERE event=$1 AND state='published' RETURNING edition", [event])
    await db.query(`UPDATE social_receptions SET kind=$2,title=$3,invitation=$4,starts_at=$5,practical=$6 WHERE id=$1`,
      [event, fields.format, values.title, values.invitation, values.start, values.practical])
    await db.query(`UPDATE gn_events SET state='publié',revision=revision+1,ends_at=$2,audience=$3,public_place=$4,
      capacity=$5,access_notes=$6,fees=$7,signature=$8,signer_house=$9 WHERE event=$1`,
      [event,values.end,fields.portee,values.place,values.cap,values.notes,values.fees,values.sig,
        values.sig==='maison' ? organizer.house : null])
    if (previous) {
      await db.query('UPDATE aura_meeting_seals SET revoked=true,revoked_at=now() WHERE event=$1 AND NOT revoked', [event])
      await notifyRpInterest(db, event, 'Le rendez-vous qui vous intéresse a été modifié · ' + values.title)
    }
    state = 'published'
  }
  await db.query('UPDATE rp_event_editions_v51 SET state=$3,reason=$4,decided_at=now(),decided_by=$5 WHERE event=$1 AND edition=$2',
    [event, edition, state, reason, actor.id])
  await audit(db, actor.id, 'rendez-vous.'+state, event, String(edition))
  await notify(db, proposal.host, state==='published' ? 'La Régie a approuvé votre proposition de rendez-vous.' :
    'La Régie a examiné votre proposition de rendez-vous. Consultez la décision dans votre dossier.')
  return rpRegie + '&rencontre=' + event
}
