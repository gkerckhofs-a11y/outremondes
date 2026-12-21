import { randomUUID } from 'node:crypto'
import { audit, field, notify, one, rows, requireThat, type Db, type Fields } from './db'
import { memberSql,independentSql } from './politics'
import { chapters, guilds, hasMandate, uuid } from './professional'
import { representsHouse } from './professional-arts'
import { instant, version, whole, type GuestActor, type EventView } from './encounter-access'
import { formats, eventUrl } from './encounter-formats'
export const accepted = (db: Db, id: string, account: string) =>
  one(
    db,
    `SELECT 1 FROM gn_events e JOIN social_receptions r ON r.id=e.event
  WHERE e.event=$1 AND (r.host=$2 OR EXISTS(SELECT FROM social_guests WHERE reception=e.event AND guest=$2 AND reply='accepté'))`,
    [id, account]
  )
export async function signatures(db: Db, a: GuestActor) {
  const values: [string, string][] = [['personnelle', a.name]]
  if (a.house && await representsHouse(db, a.person, a.house)) values.push(['maison', 'Au nom de ma Maison'])
  for (const [key, name] of Object.entries(guilds))
    if (await hasMandate(db, a.person, 'admettre', key)) values.push([key, name])
  for (const [key, name] of Object.entries(chapters))
    if (await hasMandate(db, a.person, 'garde-chapitre', key)) values.push([key, name])
  return values
}
export async function eventFields(db: Db, a: GuestActor, f: Fields) {
  const start = await instant(db, f.debut),
    end = await instant(db, f.fin)
  requireThat(
    end > start && end > new Date() && (end.getTime() - start.getTime()) / 60000 <= 2147483647,
    'horaire',
    'Vérifiez les dates de début et de fin de la rencontre.'
  )
  requireThat(
    Object.hasOwn(formats, f.format) &&
      ['cartons', 'maison', 'ouverte'].includes(f.portee) &&
      ['directe', 'sur demande'].includes(f.admission),
    'cadre',
    'Vérifiez le format et les invitations.'
  )
  const sig = f.signature || 'personnelle'
  requireThat(
    (await signatures(db, a)).some(([key]) => key === sig),
    'signature',
    'Le signataire doit disposer du mandat correspondant.'
  )
  return {
    start,
    end,
    sig,
    cap: f.jauge ? whole(f.jauge, 1, 999) : null,
    title: field(f, 'titre', 140),
    invitation: field(f, 'texte', 2500),
    practical: field(f, 'pratique', 1200, false),
    place: field(f, 'lieu', 160, false),
    contact: field(f, 'contact', 200, false),
    notes: field(f, 'acces', 600, false),
    fees: field(f, 'frais', 200, false),
  }
}
export async function createEvent(db: Db, a: GuestActor, f: Fields, id: string = randomUUID()) {
  requireThat(a.house,'maison','La préparation d’une rencontre nécessite une Maison reconnue. Vous pouvez toutefois participer aux rencontres ouvertes ou sur invitation.')
  const x = await eventFields(db, a, f)
  await db.query(
    'INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at,practical) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [id, a.id, f.format, x.title, x.invitation, x.start, x.practical]
  )
  await db.query(
    `INSERT INTO gn_events(event,state,audience,capacity,admission,ends_at,public_place,contact,access_notes,fees,signature,signer_house,house_scope)
    VALUES($1,'brouillon',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id,
      f.portee,
      x.cap,
      f.admission,
      x.end,
      x.place,
      x.contact,
      x.notes,
      x.fees,
      x.sig,
      x.sig === 'maison' ? a.house : null,
      a.house,
    ]
  )
  const minutes = Math.floor((x.end.getTime() - x.start.getTime()) / 60000)
  const pattern = formats[f.format].slice(0, minutes)
  for (const [i, label] of pattern.entries()) {
    const from = Math.floor((i * minutes) / pattern.length),
      until = Math.floor(((i + 1) * minutes) / pattern.length)
    await db.query(
      'INSERT INTO gn_programme(id,event,label,starts,duration,meetings) VALUES($1,$2,$3,$4,$5,$6)',
      [randomUUID(), id, label, from, until - from, i === 1]
    )
  }
  return eventUrl(id)
}
export async function adoptEvent(db: Db, a: GuestActor, f: Fields) {
  requireThat(a.house,'maison','La préparation d’une rencontre nécessite une Maison reconnue.')
  const id = uuid(f.rencontre),
    r = await one(
      db,
      'SELECT * FROM social_receptions WHERE id=$1 AND host=$2 AND NOT cancelled AND starts_at>now()',
      [id, a.id]
    )
  requireThat(r, 'rencontre', 'Cette réception est indisponible.')
  await db.query(
    `INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope) VALUES($1,'publié','cartons','directe',$2::timestamptz+interval '2 hours',$3) ON CONFLICT DO NOTHING`,
    [id, r.starts_at, a.house]
  )
  return eventUrl(id)
}
const occupancy = async (db: Db, id: string) =>
  Number(
    (
      await one(
        db,
        `SELECT count(*) n FROM social_guests WHERE reception=$1 AND reply IN ('accepté','place proposée')`,
        [id]
      )
    )?.n
  )
async function setReply(db: Db, id: string, who: string, reply: string) {
  await db.query(
    `INSERT INTO social_guests(reception,guest,reply) VALUES($1,$2,$3) ON CONFLICT(reception,guest) DO UPDATE SET reply=EXCLUDED.reply`,
    [id, who, reply]
  )
  await db.query(
    `INSERT INTO gn_guest_options(event,account) VALUES($1,$2) ON CONFLICT(event,account) DO UPDATE SET queued_at=CASE WHEN $3='en attente' THEN statement_timestamp() ELSE gn_guest_options.queued_at END`,
    [id, who, reply]
  )
}
async function offerNext(db: Db, id: string, cap: number | null) {
  const left = cap === null ? 1000 : cap - (await occupancy(db, id))
  if (left <= 0) return
  const queue = await rows(
    db,
    `SELECT g.guest FROM social_guests g JOIN gn_guest_options o ON o.event=g.reception AND o.account=g.guest
    WHERE g.reception=$1 AND g.reply='en attente' ORDER BY o.queued_at,g.guest LIMIT $2`,
    [id, left]
  )
  for (const g of queue) {
    await setReply(db, id, g.guest, 'place proposée')
    await notify(
      db,
      g.guest,
      'Une place vous est proposée. Confirmez votre venue dans la Saison mondaine.'
    )
  }
}
async function removeArrangements(db: Db, id: string, account: string | null) {
  await db.query(
    "UPDATE gn_roles SET state='retiré' WHERE event=$1 AND ($2::uuid IS NULL OR participant=$2) AND state<>'retiré'",
    [id, account]
  )
  await db.query(
    `UPDATE gn_appointments a SET state='retiré' FROM gn_programme p WHERE a.slot=p.id AND p.event=$1 AND
    ($2::uuid IS NULL OR EXISTS(SELECT FROM gn_partners x WHERE x.appointment=a.id AND x.account=$2))`,
    [id, account]
  )
  await db.query('DELETE FROM gn_seats WHERE event=$1 AND ($2::uuid IS NULL OR account=$2)', [
    id,
    account,
  ])
  await db.query(
    `UPDATE gn_missions SET state='retirée',revision=revision+1 WHERE event=$1 AND state NOT IN ('reconnue','refusée','retirée') AND
    ($2::uuid IS NULL OR $2 IN (applicant,guest,referee))`,
    [id, account]
  )
  await db.query(
    `UPDATE gn_windows SET state='close' WHERE state<>'close' AND mission IN (SELECT id FROM gn_missions WHERE event=$1 AND state='retirée')`,
    [id]
  )
  await db.query(
    'UPDATE gn_delegations SET active=false WHERE event=$1 AND ($2::uuid IS NULL OR account=$2)',
    [id, account]
  )
  await db.query(
    'UPDATE gn_guest_options SET in_directory=false,checked_in=false WHERE event=$1 AND ($2::uuid IS NULL OR account=$2)',
    [id, account]
  )
}
export async function finishEncounter(db: Db, id: string, title: string, managed: boolean, cancel: boolean, report: string) {
  if (cancel) {
    await removeArrangements(db, id, null)
    await db.query('UPDATE social_receptions SET cancelled=true WHERE id=$1', [id])
    await db.query('UPDATE aura_meeting_seals SET revoked=true,revoked_at=now() WHERE event=$1 AND NOT revoked', [id])
    if (managed) {
      await db.query("UPDATE rp_event_editions_v51 SET state='withdrawn' WHERE event=$1 AND state IN ('submitted','draft')", [id])
      await db.query(`INSERT INTO notifications(account,body)
        SELECT DISTINCT p.account,$2 FROM rp_event_interests_v51 i JOIN people p ON p.id=i.person
        WHERE i.event=$1 AND p.account IS NOT NULL AND NOT EXISTS(SELECT FROM social_guests g
          WHERE g.reception=$1 AND g.guest=p.account AND g.reply IN ('invité','accepté','place proposée','en attente','à confirmer','demande'))`,
        [id,'Rendez-vous annulé · '+title])
    }
  }
  await db.query(
    'UPDATE gn_events SET state=$2,report=$3,revision=revision+1,paused=false WHERE event=$1',
    [id,cancel ? 'annulé' : 'clos',report])
  await db.query("UPDATE gn_windows SET state='close' WHERE state<>'close' AND mission IN (SELECT id FROM gn_missions WHERE event=$1)",[id])
  await db.query(
    `INSERT INTO notifications(account,body) SELECT guest,$2 FROM social_guests WHERE reception=$1 AND reply IN ('invité','accepté','place proposée','en attente','à confirmer','demande')`,
    [id,(cancel ? 'Annulation · ' : 'Clôture · ')+title])
}

export async function manageEvent(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const { e, host, live, admitted, reply, power } = v,
    id = e.event,
    op = f.operation
  if (op === 'publier' || op === 'modifier' || op === 'annuler' || op === 'clore') {
    const managed = await one(db, 'SELECT 1 FROM rp_event_editions_v51 WHERE event=$1 LIMIT 1', [id])
    requireThat(!managed || op==='annuler' || op==='clore', 'rendez-vous',
      'Utilisez le suivi de la proposition pour soumettre cette annonce à la Régie.')
    requireThat(
      host && ['brouillon', 'publié'].includes(e.state),
      'hôte',
      'Ce changement appartient à l’hôte.'
    )
    version(f.version, e.revision)
    if (op === 'publier') {
      requireThat(
        e.state === 'brouillon' &&
          e.current &&
          (e.signature !== 'maison' || e.signer_house === a.house) &&
          (await signatures(db, a)).some(([key]) => key === e.signature),
        'signature',
        'Vérifiez la date et la signature avant publication.'
      )
      await db.query("UPDATE gn_events SET state='publié',revision=revision+1 WHERE event=$1", [id])
    } else if (op === 'modifier') {
      const x = await eventFields(db, a, f)
      const material =
        f.format !== e.kind ||
        x.start.getTime() !== e.starts_at.getTime() ||
        x.end.getTime() !== e.ends_at.getTime() ||
        x.practical !== e.practical ||
        x.fees !== e.fees ||
        x.place !== e.public_place ||
        f.portee !== e.audience
      const longest =
        (
          await one(
            db,
            'SELECT max(starts+duration) last FROM gn_programme WHERE event=$1 AND NOT withdrawn',
            [id]
          )
        )?.last || 0
      requireThat(
        longest <= (x.end.getTime() - x.start.getTime()) / 60000,
        'programme',
        'Raccourcissez d’abord les séquences du programme.'
      )
      requireThat(
        material || x.cap === null || x.cap >= (await occupancy(db, id)),
        'jauge',
        'La jauge doit couvrir les places réservées.'
      )
      if (material && live) {
        await removeArrangements(db, id, null)
        await db.query(
          `UPDATE social_guests SET reply='à confirmer' WHERE reception=$1 AND reply IN ('accepté','place proposée')`,
          [id]
        )
        await db.query(
          `INSERT INTO notifications(account,body) SELECT guest,'La réception a changé. Relisez votre carton.' FROM social_guests WHERE reception=$1 AND reply NOT IN ('désisté','décliné')`,
          [id]
        )
      }
      await db.query(
        'UPDATE social_receptions SET kind=$2,title=$3,invitation=$4,starts_at=$5,practical=$6 WHERE id=$1',
        [id, f.format, x.title, x.invitation, x.start, x.practical]
      )
      await db.query(
        `UPDATE gn_events SET audience=$2,capacity=$3,admission=$4,ends_at=$5,public_place=$6,contact=$7,access_notes=$8,fees=$9,signature=$10,signer_house=$11,revision=revision+1 WHERE event=$1`,
        [
          id,
          f.portee,
          x.cap,
          f.admission,
          x.end,
          x.place,
          x.contact,
          x.notes,
          x.fees,
          x.sig,
          x.sig === 'maison' ? a.house : null,
        ]
      )
      if (live && !material) await offerNext(db, id, x.cap)
    } else {
      const cancel = op === 'annuler'
      if (!cancel) requireThat(live && e.begun, 'clôture', 'La rencontre doit avoir commencé.')
      await finishEncounter(db,id,e.title,Boolean(managed),cancel,field(f,'bilan',1800,false))
    }
    await audit(db, a.id, 'rencontre.' + op, id)
    return eventUrl(id)
  }
  requireThat(live && e.current, 'réception', 'Cette rencontre est close.')
  if (op === 'inviter') {
    const guest = uuid(f.destinataire)
    requireThat(
      power('accueil') &&
        guest !== e.host &&
        (await one(db, memberSql + ' AND p.account=$1 AND (p.published OR p.house=$2) UNION ALL '+independentSql+' AND p.account=$1 AND p.published', [
          guest,
          a.house,
        ])) &&
        !(await one(
          db,
          'SELECT 1 FROM social_blocks WHERE (owner=$1 AND contact=$2) OR (owner=$2 AND contact=$1)',
          [a.id, guest]
        )),
      'carton',
      'Carton indisponible.'
    )
    const before = await one(db, 'SELECT reply FROM social_guests WHERE reception=$1 AND guest=$2', [
      id,
      guest,
    ])
    if (!before) {
      await setReply(db, id, guest, 'invité')
      await notify(db, guest, 'Un carton vous attend dans la Saison mondaine.',{reception:id})
    }
  } else if (op === 'répondre' || op === 'admettre-demande') {
    const review = op === 'admettre-demande',
      who = review ? uuid(f.destinataire) : a.id
    const old = review
      ? (await one(db, 'SELECT reply FROM social_guests WHERE reception=$1 AND guest=$2', [id, who]))
          ?.reply
      : reply
    requireThat(
      who !== e.host &&
        (review ? power('accueil') && old === 'demande' : old || e.audience !== 'cartons'),
      'carton',
      'Carton indisponible.'
    )
    requireThat(
      ['accepté', 'décliné', 'désisté'].includes(f.choix),
      'réponse',
      'Choisissez votre réponse.'
    )
    if (f.choix !== 'accepté') {
      await setReply(db, id, who, f.choix)
      await removeArrangements(db, id, who)
      await offerNext(db, id, e.capacity)
    } else if (old !== 'accepté' && old !== 'en attente') {
      const needsApproval =
        !review &&
        e.admission === 'sur demande' &&
        (!old || ['désisté', 'demande', 'décliné'].includes(old))
      const full = e.capacity !== null && (await occupancy(db, id)) >= e.capacity
      const next = needsApproval
        ? 'demande'
        : full && old !== 'place proposée'
        ? 'en attente'
        : 'accepté'
      await setReply(db, id, who, next)
      if (review) await notify(db, who, 'Votre demande de place a reçu une réponse.',{reception:id})
    }
  } else if (op === 'annuaire') {
    requireThat(!host && admitted, 'présence', 'Une place acceptée est nécessaire.')
    await db.query(
      `INSERT INTO gn_guest_options(event,account,in_directory) VALUES($1,$2,$3) ON CONFLICT(event,account) DO UPDATE SET in_directory=EXCLUDED.in_directory`,
      [id, a.id, f.choix === 'oui']
    )
  } else if (op === 'déléguer') {
    const who = uuid(f.destinataire)
    requireThat(
      host &&
        who !== a.id &&
        (await accepted(db, id, who)) &&
        ['accueil', 'programme', 'atelier'].includes(f.portee),
      'mandat',
      'Choisissez un invité confirmé et une fonction.'
    )
    await db.query(
      `INSERT INTO gn_delegations VALUES($1,$2,$3,$4,$5) ON CONFLICT(event,account,scope) DO UPDATE SET active=EXCLUDED.active,until_at=EXCLUDED.until_at`,
      [id, who, f.portee, e.ends_at, f.choix === 'oui']
    )
  } else if (op === 'présence') {
    const who = uuid(f.destinataire)
    requireThat(
      power('accueil') && who !== e.host && (await accepted(db, id, who)),
      'présence',
      'Une invitation confirmée est nécessaire.'
    )
    await db.query(
      `INSERT INTO gn_guest_options(event,account,checked_in) VALUES($1,$2,true) ON CONFLICT(event,account) DO UPDATE SET checked_in=true`,
      [id, who]
    )
  } else if (op === 'annonce') {
    requireThat(
      power('programme') && ['programme', 'pratique'].includes(f.genre),
      'annonce',
      'Annonce indisponible.'
    )
    await db.query('INSERT INTO gn_messages(id,event,author,kind,body) VALUES($1,$2,$3,$4,$5)', [
      randomUUID(),
      id,
      a.id,
      f.genre,
      field(f, 'texte', 900),
    ])
  } else if (op === 'incident') {
    requireThat(admitted, 'incident', 'Une place acceptée est nécessaire.')
    await db.query('INSERT INTO gn_incidents(id,event,reporter,note) VALUES($1,$2,$3,$4)', [
      randomUUID(),
      id,
      a.id,
      field(f, 'texte', 1400),
    ])
  } else return
  return eventUrl(id)
}
