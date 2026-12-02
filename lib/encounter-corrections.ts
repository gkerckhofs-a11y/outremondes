import { audit, field, notify, one, requireThat, type Actor, type Db, type Fields } from './db'
import { openForOrders } from './economy-ledger'
import { version } from './encounter-access'

export async function correctFact(db: Db, a: Actor, m: Record<string, any>, f: Fields) {
  const fact = await one(db, 'SELECT * FROM gn_facts WHERE mission=$1', [m.id])
  requireThat(
    m.state === 'reconnue' &&
      fact &&
      m.guest !== a.id &&
      m.applicant !== a.id &&
      !(await one(db, 'SELECT FROM gn_referees WHERE mission=$1 AND account=$2', [m.id, a.id])),
    'rectification',
    'Le greffe indépendant rectifie un acte reconnu.'
  )
  const last = await one(
    db,
    'SELECT coalesce(max(revision),0)::int n FROM gn_fact_reviews WHERE mission=$1',
    [m.id]
  )
  version(f.acte_version, last?.n || 0)
  const decision = f.decision,
    reason = field(f, 'motif', 1000),
    amended = field(f, 'preuve', 1200)
  requireThat(
    ['précision', 'retirer du plateau', 'réexamen'].includes(decision),
    'rectification',
    'Choisissez la suite à donner à l’acte.'
  )
  const effect = await one(db, 'SELECT cycle,site,kind,army FROM gn_effects WHERE mission=$1', [m.id])
  if (decision === 'retirer du plateau') {
    requireThat(effect, 'plateau', 'Cet acte ne porte aucun effet actif sur le plateau.')
    await openForOrders(db, effect.cycle)
    requireThat(
      !(await one(db, 'SELECT FROM war_freezes WHERE cycle=$1', [effect.cycle])),
      'gel',
      'La résolution de ce cycle est déjà gelée.'
    )
    await db.query('DELETE FROM gn_effects WHERE mission=$1', [m.id])
  }
  const rev = (last?.n || 0) + 1
  await db.query(
    'INSERT INTO gn_fact_reviews(mission,revision,registrar,decision,reason,prior_evidence,amendment,impact) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      m.id,
      rev,
      a.id,
      decision,
      reason,
      fact.evidence,
      amended,
      { plateau: effect || null, piste: m.lead || null },
    ]
  )
  if (decision !== 'réexamen') {
    await db.query('UPDATE gn_facts SET evidence=$2 WHERE mission=$1', [m.id, amended])
    await db.query('UPDATE gn_missions SET verification=$2 WHERE id=$1', [m.id, amended])
  }
  await notify(db, m.guest, 'Une décision complémentaire figure au dossier de votre mission.')
  await audit(db, a.id, 'mission.rectification', m.id, decision + ' · ' + reason)
}
