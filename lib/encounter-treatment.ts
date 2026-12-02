import { one, requireThat, type Db, type Fields } from './db'
import { uuid, profile } from './professional'
import { openForOrders } from './economy-ledger'
import { accepted } from './encounter-events'
import { eventUrl } from './encounter-formats'
import type { GuestActor, EventView } from './encounter-access'
export async function writtenCare(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const card = await one(
    db,
    `SELECT c.*,m.guest,m.cycle,m.state AS mission_state,m.until_at AS mandate,m.consent,m.revision,m.checked_version FROM gn_scene_cards c
   JOIN gn_missions m ON m.id=c.mission WHERE c.id=$1 AND m.event=$2`,
    [uuid(f.carte), v.e.event]
  )
  requireThat(
    v.live &&
      v.admitted &&
      v.e.current &&
      !v.e.paused &&
      card &&
      card.consent &&
      card.mission_state === 'ouverte' &&
      card.checked_version === card.revision &&
      card.mandate > new Date() &&
      card.until_at > new Date() &&
      card.kind === 'hors d’action' &&
      ['active', 'stabilisée'].includes(card.state) &&
      (await accepted(db, v.e.event, card.guest)),
    'carte',
    'Cette carte de jeu est indisponible.'
  )
  await openForOrders(db, card.cycle)
  if (f.operation === 'demander-soin') {
    requireThat(
      card.guest === a.id &&
        ['PREMIERS_SOINS', 'MEDECINE'].includes(f.competence) &&
        (f.competence !== 'PREMIERS_SOINS' || card.state === 'active'),
      'soin',
      'Le participant choisit un intervenant et une compétence du jeu.'
    )
    const who = uuid(f.intervenant)
    requireThat(
      who !== a.id &&
        (await accepted(db, v.e.event, who)) &&
        (await one(db, 'SELECT FROM pro_players WHERE account=$1 AND $2=ANY(skills)', [
          who,
          f.competence,
        ])),
      'soin',
      'Cet intervenant est indisponible.'
    )
    await db.query(
      `INSERT INTO gn_treatments(card,helper,skill) VALUES($1,$2,$3) ON CONFLICT(card) DO UPDATE SET helper=EXCLUDED.helper,skill=EXCLUDED.skill,begun=NULL,done=false`,
      [card.id, who, f.competence]
    )
  } else {
    const t = await one(
      db,
      "SELECT *,now()>=begun+CASE WHEN skill='PREMIERS_SOINS' THEN interval '1 minute' ELSE interval '2 minutes' END AS ready FROM gn_treatments WHERE card=$1 AND helper=$2 AND NOT done",
      [card.id, a.id]
    )
    requireThat(
      t && (await profile(db, a.person))?.skills.includes(t.skill),
      'soin',
      'Cette intervention est indisponible.'
    )
    if (f.operation === 'commencer-soin') {
      requireThat(!t.begun, 'soin', 'La lecture a déjà commencé.')
      await db.query('UPDATE gn_treatments SET begun=now() WHERE card=$1', [card.id])
    } else {
      requireThat(
        f.operation === 'confirmer-soin' && t.ready,
        'durée',
        'La durée prévue pour cette scène écrite doit être écoulée.'
      )
      await db.query('UPDATE gn_treatments SET done=true WHERE card=$1', [card.id])
      await db.query('UPDATE gn_scene_cards SET state=$2 WHERE id=$1', [
        card.id,
        t.skill === 'MEDECINE' ? 'traitée' : 'stabilisée',
      ])
    }
  }
  return eventUrl(v.e.event, 'missions')
}
