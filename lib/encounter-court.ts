import { randomUUID } from 'node:crypto'
import { field, one, rows, requireThat, type Db, type Fields } from './db'
import { uuid } from './professional'
import { version, whole, type GuestActor, type EventView } from './encounter-access'
import { accepted } from './encounter-events'
import { eventUrl } from './encounter-formats'
export async function court(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const { e, power, admitted, live } = v,
    id = e.event,
    op = f.operation
  requireThat(e.current && ['brouillon', 'publié'].includes(e.state), 'rencontre', 'Rencontre close.')
  if (op === 'séquence' || op === 'supprimer-séquence') {
    requireThat(power('programme'), 'programme', 'Le programme est réservé à ses responsables.')
    version(f.version, e.revision)
    const existing = f.sequence
      ? await one(db, 'SELECT * FROM gn_programme WHERE id=$1 AND event=$2', [uuid(f.sequence), id])
      : null
    requireThat(!f.sequence || existing, 'programme', 'Séquence inconnue.')
    const slot = existing?.id || randomUUID()
    if (existing) await db.query("UPDATE gn_appointments SET state='retiré' WHERE slot=$1", [slot])
    if (op === 'supprimer-séquence') {
      requireThat(existing, 'programme', 'Séquence inconnue.')
      await db.query('UPDATE gn_programme SET withdrawn=true WHERE id=$1', [slot])
    } else {
      const start = whole(f.decalage, 0, 2147483646),
        duration = whole(f.duree, 1, 2147483647)
      requireThat(
        start + duration <= (e.ends_at.getTime() - e.starts_at.getTime()) / 60000,
        'programme',
        'Cette séquence dépasse la rencontre.'
      )
      await db.query(
        `INSERT INTO gn_programme(id,event,label,starts,duration,room,meetings) VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,starts=EXCLUDED.starts,duration=EXCLUDED.duration,room=EXCLUDED.room,meetings=EXCLUDED.meetings`,
        [
          slot,
          id,
          field(f, 'titre', 140),
          start,
          duration,
          field(f, 'salle', 120, false),
          f.entretiens === 'oui',
        ]
      )
    }
    await db.query('UPDATE gn_events SET revision=revision+1 WHERE event=$1', [id])
  } else if (op === 'entretien') {
    const slot = uuid(f.sequence),
      who = uuid(f.destinataire)
    requireThat(
      live &&
        admitted &&
        who !== a.id &&
        (await accepted(db, id, who)) &&
        (await one(
          db,
          `SELECT 1 FROM gn_programme WHERE id=$1 AND event=$2 AND meetings AND NOT withdrawn`,
          [slot, id]
        )),
      'entretien',
      'Entretien indisponible.'
    )
    requireThat(
      (who === e.host ||
        (await one(db, 'SELECT 1 FROM gn_guest_options WHERE event=$1 AND account=$2 AND in_directory', [
          id,
          who,
        ]))) &&
        !(await one(
          db,
          'SELECT 1 FROM social_blocks WHERE (owner=$1 AND contact=$2) OR (owner=$2 AND contact=$1)',
          [a.id, who]
        )),
      'entretien',
      'Ce correspondant est indisponible.'
    )
    const appt = randomUUID()
    await db.query('INSERT INTO gn_appointments(id,slot,proposer,subject) VALUES($1,$2,$3,$4)', [
      appt,
      slot,
      a.id,
      field(f, 'objet', 140),
    ])
    await db.query('INSERT INTO gn_partners VALUES($1,$2,true),($1,$3,false)', [appt, a.id, who])
  } else if (op === 'réponse-entretien') {
    const appt = uuid(f.entretien),
      m = await one(
        db,
        `SELECT m.*,p.starts,p.duration FROM gn_appointments m JOIN gn_programme p ON p.id=m.slot
      JOIN gn_partners x ON x.appointment=m.id WHERE p.event=$1 AND m.id=$2 AND x.account=$3 AND NOT p.withdrawn AND m.state<>'retiré'`,
        [id, appt, a.id]
      )
    requireThat(live && admitted && m, 'entretien', 'Entretien indisponible.')
    if (f.choix === 'retirer')
      await db.query("UPDATE gn_appointments SET state='retiré' WHERE id=$1", [appt])
    else {
      requireThat(
        f.choix === 'confirmer' && m.proposer !== a.id,
        'consentement',
        'Chaque interlocuteur doit confirmer.'
      )
      const conflict = await one(
        db,
        `SELECT 1 FROM gn_appointments b JOIN gn_programme p ON b.slot=p.id JOIN social_receptions r ON r.id=p.event
       JOIN gn_partners x ON x.appointment=b.id JOIN gn_partners y ON y.account=x.account AND y.appointment=$1
       WHERE b.state='confirmé' AND b.id<>$1 AND tstzrange(r.starts_at+p.starts*interval '1 minute',r.starts_at+(p.starts+p.duration)*interval '1 minute','[)')
       && tstzrange($2::timestamptz+$3::int*interval '1 minute',$2::timestamptz+($3::int+$4::int)*interval '1 minute','[)') LIMIT 1`,
        [appt, e.starts_at, m.starts, m.duration]
      )
      requireThat(!conflict, 'chevauchement', 'Un interlocuteur a déjà un engagement sur ce créneau.')
      await db.query('UPDATE gn_partners SET consent=true WHERE appointment=$1 AND account=$2', [
        appt,
        a.id,
      ])
      await db.query(
        "UPDATE gn_appointments SET state='confirmé' WHERE id=$1 AND NOT EXISTS(SELECT FROM gn_partners WHERE appointment=$1 AND NOT consent)",
        [appt]
      )
    }
  } else if (op === 'placer') {
    const who = uuid(f.destinataire)
    requireThat(
      live && power('programme') && who !== e.host && (await accepted(db, id, who)),
      'table',
      'Une place acceptée est nécessaire.'
    )
    const table = field(f, 'table', 80),
      n = whole(f.place, 1, 999)
    requireThat(
      !(await one(
        db,
        'SELECT FROM gn_seats WHERE event=$1 AND table_name=$2 AND position=$3 AND account<>$4',
        [id, table, n, who]
      )),
      'place',
      'Cette place est déjà attribuée.'
    )
    await db.query(
      `INSERT INTO gn_seats VALUES($1,$2,$3,$4,$5) ON CONFLICT(event,account) DO UPDATE SET table_name=EXCLUDED.table_name,position=EXCLUDED.position,public=EXCLUDED.public`,
      [id, who, table, n, f.public === 'oui']
    )
  } else return
  return eventUrl(id, 'programme')
}
export const myMeetings = (db: Db, id: string, account: string) =>
  rows(
    db,
    `SELECT m.id,m.proposer,m.subject,m.state,p.label,p.starts,string_agg(u.sheet->>'nom',', ' ORDER BY u.sheet->>'nom') names
  FROM gn_appointments m JOIN gn_programme p ON p.id=m.slot JOIN gn_partners x ON x.appointment=m.id JOIN people u ON u.account=x.account
  WHERE p.event=$1 AND NOT p.withdrawn AND m.state<>'retiré' AND EXISTS(SELECT FROM gn_partners y WHERE y.appointment=m.id AND y.account=$2)
  GROUP BY m.id,p.id ORDER BY p.starts,m.subject`,
    [id, account]
  )
