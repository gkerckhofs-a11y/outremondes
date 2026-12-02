import { randomUUID } from 'node:crypto'
import { field, one, requireThat, type Db, type Fields } from './db'
import { openForOrders } from './economy-ledger'
import { uuid } from './professional'
import { whole, type GuestActor, type EventView } from './encounter-access'
import { eventUrl } from './encounter-formats'
// These cards exist only during the agreed, written scene. They do not change a character sheet.
export async function scene(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const id = v.e.event,
    mission = uuid(f.mission)
  const m = await one(
    db,
    `SELECT m.*,EXISTS(SELECT FROM gn_referees r WHERE r.mission=m.id AND r.account=$3 AND r.active) referee_ok
    FROM gn_missions m WHERE m.id=$1 AND m.event=$2`,
    [mission, id, a.id]
  )
  requireThat(
    m && v.admitted && (m.guest === a.id || m.referee_ok),
    'scène',
    'Carte de scène indisponible.'
  )
  if (f.operation === 'quitter-scène') {
    requireThat(
      m.guest === a.id &&
        (await one(
          db,
          `UPDATE gn_scene_cards SET state='retirée' WHERE id=$1 AND mission=$2 AND state IN ('proposée','active','stabilisée','traitée') RETURNING id`,
          [uuid(f.carte), mission]
        )),
      'scène',
      'Carte de scène indisponible.'
    )
    return eventUrl(id, 'missions')
  }
  requireThat(
    v.live &&
      v.e.begun &&
      v.e.current &&
      !v.e.paused &&
      m.consent &&
      m.state === 'ouverte' &&
      m.checked_version === m.revision &&
      m.until_at > new Date(),
    'scène',
    'Cet exercice est fermé.'
  )
  await openForOrders(db, m.cycle)
  if (f.operation === 'proposer-scène') {
    requireThat(
      m.referee_ok && ['retenue narrative', 'hors d’action'].includes(f.genre),
      'scène',
      'Un arbitre mandaté doit proposer une carte préparée.'
    )
    const minutes = whole(f.duree, 1, 2147483647)
    requireThat(
      !(await one(
        db,
        `SELECT FROM gn_scene_cards WHERE mission=$1 AND state IN ('proposée','active','stabilisée','traitée') AND until_at>now()`,
        [mission]
      )),
      'scène',
      'Une carte est déjà en cours.'
    )
    await db.query(
      `INSERT INTO gn_scene_cards(id,mission,referee,kind,brief,alternative,until_at) VALUES($1,$2,$3,$4,$5,$6,least(now()+$7::int*interval '1 minute',$8::timestamptz))`,
      [
        randomUUID(),
        mission,
        a.id,
        f.genre,
        field(f, 'texte', 700),
        field(f, 'alternative', 700),
        minutes,
        m.until_at,
      ]
    )
  } else {
    const c = await one(
      db,
      'SELECT * FROM gn_scene_cards WHERE id=$1 AND mission=$2 AND until_at>now()',
      [uuid(f.carte), mission]
    )
    requireThat(c, 'scène', 'Carte de scène expirée.')
    if (f.operation === 'accepter-scène') {
      requireThat(
        m.guest === a.id && c.state === 'proposée',
        'consentement',
        'Chaque participant choisit sa scène.'
      )
      await db.query("UPDATE gn_scene_cards SET state='active',consented_at=now() WHERE id=$1", [c.id])
    } else if (f.operation === 'retour-scène') {
      requireThat(
        m.referee_ok &&
          ['active', 'stabilisée', 'traitée'].includes(c.state) &&
          !(await one(
            db,
            "SELECT FROM gn_windows WHERE mission=$1 AND state IN ('ouverte','suspendue')",
            [mission]
          )),
        'retour',
        'La remise en jeu se confirme entre les phases.'
      )
      await db.query("UPDATE gn_scene_cards SET state='terminée',outcome=$2 WHERE id=$1", [
        c.id,
        field(f, 'motif', 500),
      ])
    } else requireThat(false, 'carte', 'Décision de carte inconnue.')
  }
  return eventUrl(id, 'missions')
}
