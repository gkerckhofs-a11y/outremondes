import plates from '../data/atlas/index.json'
import { normalizedName } from './welcome-catalogue'
import { catalogue } from './catalogue'
import {
  audit,
  field,
  one,
  permit,
  player,
  requireThat,
  rows,
  version,
  type Actor,
  type Db,
  type Fields,
} from './db'
const live = "status IN ('active','héritée') AND coalesce(review_until,expires_at)>now()"
export async function verifiedFounder(db: Db, a: Actor) {
  const account = await player(db, a)
  requireThat(
    account.kind === 'player' ||
      (account.kind === 'test' && (await one(db, 'SELECT kind FROM campaign'))?.kind === 'test'),
    'fondateur',
    'Un compte de joueur vérifié est requis pour fonder une Maison.',
  )
}
export async function activeChoice(db: Db, house: string) {
  return one(
    db,
    `SELECT r.*,f.name,f.system_name,w.record FROM world_reservations r JOIN fiefs f ON f.id=r.fief LEFT JOIN welcome_worlds w ON w.fief=f.id WHERE r.house=$1 AND ${live}`,
    [house],
  )
}
export async function expireChoices(db: Db) {
  const ended = await rows(
    db,
    "UPDATE world_reservations SET status='expirée',reason='Échéance atteinte' WHERE status IN ('active','héritée') AND coalesce(review_until,expires_at)<=now() RETURNING house,id",
  )
  for (const r of ended) {
    await db.query(
      "UPDATE houses SET state='correction',revision=revision+1,reason='Réservation expirée, veuillez confirmer un autre choix.' WHERE id=$1 AND state='soumis'",
      [r.house],
    )
    await audit(db, null, 'accueil.expiration', r.house, r.id)
  }
  return ended.length
}
export async function availableWorlds(db: Db, house: string, banner: string) {
  const home = catalogue.houses.find((h) => h.id === banner)?.home
  const near = catalogue.systems.find((s) => s.name === home)?.links || []
  return rows(
    db,
    `SELECT f.id,f.name,f.system_name,w.profile,w.record,w.banner,(w.published AND COALESCE(ar.approved,false)) art FROM welcome_worlds w JOIN fiefs f ON f.id=w.fief JOIN reception_policies p ON p.fief=f.id
 LEFT JOIN atlas_reviews ar ON ar.asset='p/'||w.fief LEFT JOIN reception_passages g ON g.suzerain=w.banner AND g.destination=f.system_name
 WHERE w.banner=$2 AND w.opening='ouvert' AND atlas_visible_v51(f.id) AND atlas_accueil_v51(f.id) AND ((w.published AND ar.approved) OR EXISTS(SELECT FROM world_reservations l WHERE l.house=$1 AND l.fief=f.id AND l.legacy IS NOT NULL AND ${live}))
 AND p.viable AND f.kind='accueil' AND f.holder IS NULL AND f.ancestral IS NULL AND f.controller IS NULL
 AND (f.system_name=$3 OR (f.system_name=ANY($4) AND g.functional AND g.permitted))
 AND NOT EXISTS(SELECT FROM world_reservations r WHERE r.fief=f.id AND r.house<>$1 AND ${live}) ORDER BY f.name`,
    [house, banner, home, near],
  )
}
async function progress(db: Db, id: string) {
  return (await one(
    db,
    `SELECT ARRAY(SELECT s.account FROM seats s JOIN houses h ON h.id=s.house JOIN accounts a ON a.id=s.account WHERE s.house=$1 AND a.verified AND NOT a.suspended AND (a.kind='player' OR (a.kind='test' AND (SELECT kind FROM campaign)='test')) AND s.agreement=h.terms_revision) confirmed,
 ARRAY(SELECT p.account FROM people p JOIN accounts a ON a.id=p.account WHERE p.house=$1 AND p.state IN ('approuvé','actif') AND a.verified AND NOT a.suspended AND (a.kind='player' OR (a.kind='test' AND (SELECT kind FROM campaign)='test'))) ready`,
    [id],
  ))!
}
export async function releaseChoice(db: Db, house: string, reason: string, status = 'libérée') {
  return db.query(
    "UPDATE world_reservations SET status=$2,reason=$3 WHERE house=$1 AND status IN ('active','héritée')",
    [house, status, reason],
  )
}
async function resetAgreement(db: Db, id: string, founder: string) {
  const h = await one(
    db,
    "UPDATE houses SET terms_revision=terms_revision+1,reason='Le monde a changé. Relisez le récit, la capitale et le palais projetés.' WHERE id=$1 RETURNING terms_revision",
    [id],
  )
  await db.query('UPDATE seats SET agreement=$3 WHERE house=$1 AND account=$2', [
    id,
    founder,
    h!.terms_revision,
  ])
  await db.query(
    "UPDATE homages SET decision='remplacé' WHERE house=$1 AND decision IN ('accepté','proposé')",
    [id],
  )
}
export async function chooseWorld(db: Db, a: Actor, f: Fields) {
  await verifiedFounder(db, a)
  const previousRevision = (
    await one(db, 'SELECT revision FROM houses WHERE id=$1 FOR UPDATE', [f.maison])
  )?.revision
  await expireChoices(db)
  const h = await one(db, 'SELECT * FROM houses WHERE id=$1', [f.maison])
  requireThat(
    h && h.founder === a.id,
    'accès',
    'Seul le fondateur vérifié peut confirmer ce choix.',
  )
  const assigned = await one(db, 'SELECT 1 FROM fiefs WHERE ancestral=$1', [h.id])
  requireThat(
    !assigned && ['projet', 'correction', 'refusé', 'reconnu'].includes(h.state),
    'dossier',
    'Le dossier ne permet pas cette modification.',
  )
  const own = await activeChoice(db, h.id)
  if (f.choix === 'réserver' && own?.status === 'active' && own.fief === f.fief) return own
  requireThat(
    previousRevision === version(f),
    'revision_obsolète',
    'Rechargez la sélection du monde.',
  )
  const settings = (await one(db, 'SELECT * FROM welcome_settings'))!
  if (f.choix === 'libérer') {
    requireThat(
      f.confirmer === 'oui' && own,
      'réservation',
      'Confirmez la libération de votre monde.',
    )
    await releaseChoice(db, h.id, 'Libération par le fondateur')
    if (h.state !== 'reconnu') await resetAgreement(db, h.id, a.id)
  } else if (f.choix === 'renouveler') {
    requireThat(
      own?.status === 'active' && !own.renewed && !own.review_until,
      'renouvellement',
      'Ce renouvellement est indisponible.',
    )
    const now = await progress(db, h.id)
    requireThat(
      now.confirmed.some((id: string) => !own.confirmed.includes(id)) ||
        now.ready.some((id: string) => !own.ready.includes(id)),
      'progression',
      'Une nouvelle confirmation ou fiche prête est nécessaire.',
    )
    await db.query(
      'UPDATE world_reservations SET renewed=true,expires_at=expires_at+make_interval(days=>$2) WHERE id=$1',
      [own.id, settings.renewal_days],
    )
  } else if (f.choix === 'attendre' || f.choix === 'protégé') {
    requireThat(
      !own && !(await availableWorlds(db, h.id, h.overlord)).length,
      'disponibilité',
      'Des mondes d’accueil sont encore disponibles.',
    )
    requireThat(
      f.choix !== 'protégé' || f.confirmer === 'oui',
      'accord',
      'Confirmez l’accueil protégé.',
    )
    const prior = await one(db, 'SELECT * FROM welcome_waitlist WHERE house=$1', [h.id])
    await db.query(
      'INSERT INTO welcome_waitlist(house,banner,protected) VALUES($1,$2,$3) ON CONFLICT(house) DO UPDATE SET banner=excluded.banner,protected=welcome_waitlist.protected OR excluded.protected',
      [h.id, h.overlord, f.choix === 'protégé'],
    )
    if (f.choix === 'protégé' && !prior?.protected) await resetAgreement(db, h.id, a.id)
  } else {
    requireThat(
      f.choix === 'réserver' && f.confirmer === 'oui',
      'choix',
      'Confirmez explicitement la réservation du monde.',
    )
    await db.query('SELECT id FROM fiefs WHERE id=$1 FOR UPDATE', [f.fief])
    requireThat(
      (await availableWorlds(db, h.id, h.overlord)).some((x) => x.id === f.fief),
      'ineligible',
      'Ce monde est indisponible ou inéligible pour cette bannière.',
    )
    const state = await progress(db, h.id)
    if (own?.fief === f.fief && own.status === 'héritée') {
      await db.query(
        "UPDATE world_reservations SET status='active',expires_at=now()+make_interval(days=>$2),confirmed=$3,ready=$4 WHERE id=$1",
        [own.id, settings.initial_days, state.confirmed, state.ready],
      )
    } else {
      const previous =
        own ||
        (await one(
          db,
          'SELECT fief,status FROM world_reservations WHERE house=$1 ORDER BY created_at DESC LIMIT 1',
          [h.id],
        ))
      if (own) await releaseChoice(db, h.id, 'Changement confirmé par le fondateur')
      if (
        previous &&
        previous.fief !== f.fief &&
        previous.status !== 'libérée' &&
        h.state !== 'reconnu'
      )
        await resetAgreement(db, h.id, a.id)
      await db.query(
        "INSERT INTO world_reservations(house,fief,banner,status,expires_at,confirmed,ready) VALUES($1,$2,$3,'active',now()+make_interval(days=>$4),$5,$6)",
        [h.id, f.fief, h.overlord, settings.initial_days, state.confirmed, state.ready],
      )
    }
    if (h.state !== 'reconnu') await db.query('DELETE FROM welcome_waitlist WHERE house=$1', [h.id])
  }
  await db.query('UPDATE houses SET revision=revision+1 WHERE id=$1', [h.id])
  await audit(db, a.id, 'accueil.' + f.choix, h.id, f.fief || own?.fief || '')
  return activeChoice(db, h.id)
}
export async function reviewChoice(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  const reason = field(f, 'motif', 800)
  if (f.choix === 'nettoyer') {
    await expireChoices(db)
  } else if (f.choix === 'délai') {
    await expireChoices(db)
    const r = await one(
      db,
      "UPDATE world_reservations SET review_until=now()+make_interval(days=>(SELECT review_days FROM welcome_settings)),reason=$2 WHERE id=$1 AND status='active' AND review_until>now() RETURNING house",
      [f.réservation, reason],
    )
    requireThat(r, 'examen', 'Cette réservation n’est pas en examen.')
  } else if (f.choix === 'invalider') {
    const r = await one(
      db,
      "UPDATE world_reservations SET status='invalidée',reason=$2 WHERE id=$1 AND status IN ('active','héritée') RETURNING house",
      [f.réservation, reason],
    )
    requireThat(r, 'réservation', 'Cette réservation est close.')
    await db.query(
      "UPDATE houses SET revision=revision+1,state=CASE WHEN state='soumis' THEN 'correction' ELSE state END,reason=$2 WHERE id=$1",
      [r.house, reason],
    )
  } else if (f.choix === 'renommer-officiel') {
    const name = field(f, 'nom', 100),
      world = await one(
        db,
        'SELECT f.name FROM fiefs f LEFT JOIN reception_policies p ON p.fief=f.id WHERE f.id=$1 AND coalesce(p.official,true) FOR UPDATE OF f',
        [f.fief],
      )
    requireThat(
      world && f.confirmer === 'oui',
      'canon',
      'Confirmez la révision exceptionnelle du nom officiel.',
    )
    const names = await rows(
      db,
      "SELECT name FROM fiefs UNION SELECT previous_name FROM official_name_history UNION SELECT new_name FROM official_name_history UNION SELECT name FROM world_editions WHERE status='publié' AND name<>''",
    )
    requireThat(
      normalizedName(name) && !names.some((n) => normalizedName(n.name) === normalizedName(name)),
      'canon',
      'Désignation officielle déjà inscrite.',
    )
    await db.query(
      'INSERT INTO official_name_history(fief,previous_name,new_name,actor,reason) VALUES($1,$2,$3,$4,$5)',
      [f.fief, world.name, name, a.id, reason],
    )
    await db.query('UPDATE fiefs SET name=$2 WHERE id=$1', [f.fief, name])
  } else if (f.choix === 'illustration') {
    const asset = f.asset
    const supported = asset.startsWith('s/')
      ? catalogue.systems.some((s) => s.id === asset.slice(2))
      : asset.startsWith('p/') &&
        (await one(db, 'SELECT 1 FROM fiefs WHERE id=$1', [asset.slice(2)]))
    requireThat(
      supported && Object.hasOwn(plates, asset),
      'illustration',
      'Aucune planche spécifique préparée pour cette fiche.',
    )
    await db.query(
      `INSERT INTO atlas_reviews(asset,approved,reviewer,reason) VALUES($1,$2,$3,$4) ON CONFLICT(asset) DO UPDATE SET approved=excluded.approved,reviewer=excluded.reviewer,reason=excluded.reason,updated_at=now()`,
      [asset, f.approuver === 'oui', a.id, reason],
    )
    if (f.approuver !== 'oui' && asset.startsWith('p/'))
      await db.query('UPDATE welcome_worlds SET published=false WHERE fief=$1', [asset.slice(2)])
  } else {
    requireThat(['ouvrir', 'suspendre'].includes(f.choix), 'opération', 'Opération inconnue.')
    requireThat(
      f.vague !== 'oui' || f.choix === 'ouvrir',
      'vague',
      'La vague sert à ouvrir quatre mondes.',
    )
    const ids =
      f.vague === 'oui'
        ? (
            await rows(
              db,
              `SELECT DISTINCT ON(profile) fief FROM welcome_worlds
               WHERE banner=$1 AND opening='réserve' AND NOT EXISTS(SELECT FROM frontier_charters_v51 c
                 WHERE c.world=fief AND c.discovery IS NOT NULL AND c.enabled)
               ORDER BY profile,fief`,
              [f.bannière],
            )
          ).map((p) => p.fief)
        : [f.fief]
    requireThat(
      ids.length > 0 && (f.vague !== 'oui' || ids.length === 4),
      'vague',
      'Une vague équilibrée exige quatre profils.',
    )
    for (const id of ids) {
      const w = await one(
        db,
        'SELECT w.*,f.holder,f.controller,f.ancestral,f.kind,p.viable FROM welcome_worlds w JOIN fiefs f ON f.id=w.fief JOIN reception_policies p ON p.fief=f.id WHERE w.fief=$1 FOR UPDATE',
        [id],
      )
      requireThat(
        w &&
          !w.holder &&
          !w.controller &&
          !w.ancestral &&
          (f.choix !== 'ouvrir' || (w.viable && w.kind === 'accueil')),
        'monde',
        'Monde déjà attribué ou inconnu.',
      )
      requireThat(!await one(db,'SELECT 1 FROM frontier_charters_v51 WHERE world=$1 AND discovery IS NOT NULL AND enabled',[id]),
        'charte','Ce monde découvert relève de sa charte d’expansion.')
      if (f.choix === 'suspendre')
        requireThat(
          !(await one(db, `SELECT 1 FROM world_reservations WHERE fief=$1 AND ${live}`, [id])),
          'réservation',
          'Examinez et invalidez la réservation en cours avant une suspension.',
        )
      if (f.choix === 'ouvrir')
        requireThat(
          await one(db, 'SELECT 1 FROM atlas_reviews WHERE asset=$1 AND approved', ['p/' + id]),
          'illustration',
          'Faites valider la planche avant son ouverture.',
        )
      await db.query('UPDATE welcome_worlds SET opening=$2,published=$3 WHERE fief=$1', [
        id,
        f.choix === 'ouvrir' ? 'ouvert' : 'suspendu',
        f.choix === 'ouvrir',
      ])
      if (f.choix === 'ouvrir')
        await db.query(
          'INSERT INTO notifications(account,body) SELECT h.founder,$2 FROM welcome_waitlist l JOIN houses h ON h.id=l.house WHERE l.banner=$1',
          [w.banner, 'Un monde d’accueil vient d’ouvrir dans votre bannière.'],
        )
    }
  }
  await audit(
    db,
    a.id,
    'régie.accueil.' + f.choix,
    f.réservation || f.asset || f.fief || f.bannière || 'catalogue',
    reason,
  )
}
