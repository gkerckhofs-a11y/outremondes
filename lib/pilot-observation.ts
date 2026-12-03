import { one, rows, permit, field, requireThat, type Db, type Actor, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { memberSql, uuid } from './politics'

export const pilotPath = '/regie/pilote'
export function isCycle(n: number) {
  return Number.isSafeInteger(n) && n > 0 && n <= 2147483644
}
export const decisions = ['à observer', 'poursuivre', 'corriger', 'suspendre']
export const pilotHouseChoices = (db: Db) =>
  rows(db, "SELECT id,name FROM houses WHERE state='reconnu' ORDER BY name,id")
export const runs = (db: Db) =>
  rows(db, 'SELECT id,first_cycle FROM pilot_sessions ORDER BY first_cycle DESC')
function check(ok: unknown, msg: string): asserts ok {
  requireThat(ok, 'pilote', msg)
}
function optionalCount(value: string | undefined) {
  if (!value?.trim()) return null
  const n = Number(value)
  check(
    /^\d{1,8}$/.test(value) && Number.isSafeInteger(n),
    'Saisissez un nombre entier positif ou nul, ou laissez le champ vide.'
  )
  return n
}
export async function pilotAction(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  check(await economyTest(db), 'Le suivi est réservé à la campagne d’essai.')
  const id = field(f, 'id', 36)
  check(uuid(id), 'Référence du suivi invalide.')
  if (f.operation === 'préparer') {
    const houses = (f.maisons || '').split(',').filter(Boolean).sort()
    check(
      houses.length >= 3 && houses.length <= 6 && new Set(houses).size === houses.length,
      'Sélectionnez entre trois et six Maisons distinctes.'
    )
    const first = Number(f.premier)
    check(isCycle(first), 'Cycle de départ invalide.')
    const previous = await one(db, 'SELECT * FROM pilot_sessions WHERE id=$1', [id])
    if (previous) {
      const roster = await rows(db, 'SELECT house FROM pilot_houses WHERE pilot=$1', [id])
      check(
        previous.opened_by === a.id &&
          first === previous.first_cycle &&
          roster
            .map((x) => x.house)
            .sort()
            .join() === houses.join(),
        'Cette demande correspond à un autre suivi.'
      )
    } else {
      const next = await one(db, 'SELECT coalesce(max(number),0)+1 n FROM eco_cycles')
      check(
        first === next!.n,
        'Le calendrier a changé. Rechargez la page pour voir la prochaine ouverture.'
      )
      check(
        !(await one(db, 'SELECT 1 FROM pilot_sessions WHERE first_cycle+3 >= $1', [first])),
        'Un suivi couvre déjà cette période.'
      )
      const eligible = await pilotHouseChoices(db)
      check(
        houses.every((h) => eligible.some((x) => x.id === h)),
        'Seules les nouvelles Maisons reconnues peuvent être suivies.'
      )
      await db.query('INSERT INTO pilot_sessions(id,first_cycle,opened_by) VALUES($1,$2,$3)', [
        id,
        first,
        a.id,
      ])
      await db.query('INSERT INTO pilot_houses(pilot,house) SELECT $1,unnest($2::text[])', [id, houses])
    }
    return pilotPath + '?suivi=' + id
  }
  check(f.operation === 'bilan' && uuid(f.suivi || ''), 'Opération de suivi inconnue.')
  const n = Number(f.cycle),
    revision = Number(f.revision)
  check(
    isCycle(n) && Number.isSafeInteger(revision) && revision >= 0,
    'Cycle ou version du bilan invalide.'
  )
  check(
    await one(db, "SELECT 1 FROM pilot_readings WHERE pilot=$1 AND cycle=$2 AND phase='clôture'", [
      f.suivi,
      n,
    ]),
    'La clôture doit être publiée avant le bilan.'
  )
  const minutes = optionalCount(f.minutes),
    participants = optionalCount(f.participants),
    notes = field(f, 'observations', 1500, false)
  check(decisions.includes(f.decision), 'Sélectionnez une suite pour la régie.')
  const duplicate = await one(db, 'SELECT * FROM pilot_reviews WHERE id=$1', [id])
  if (duplicate) {
    check(
      duplicate.pilot === f.suivi &&
        duplicate.cycle === n &&
        duplicate.author === a.id &&
        duplicate.minutes === minutes &&
        duplicate.participants === participants &&
        duplicate.notes === notes &&
        duplicate.decision === f.decision &&
        duplicate.revision === revision + 1,
      'Une autre observation utilise cette référence.'
    )
  } else {
    const result = await one(
      db,
      'SELECT coalesce(max(revision),0) rev FROM pilot_reviews WHERE pilot=$1 AND cycle=$2',
      [f.suivi, n]
    )
    check(revision === result!.rev, 'Le bilan a été modifié. Rechargez sa dernière version.')
    await db.query(
      'INSERT INTO pilot_reviews(id,pilot,cycle,revision,author,minutes,participants,notes,decision) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, f.suivi, n, revision + 1, a.id, minutes, participants, notes, f.decision]
    )
  }
  return pilotPath + '?suivi=' + f.suivi + '&cycle=' + n
}

export async function observePublication(db: Db, n: number, step: 'ouvrir' | 'publier', hash: string) {
  const run = await one(
    db,
    'SELECT id FROM pilot_sessions WHERE $1 BETWEEN first_cycle AND first_cycle+3',
    [n]
  )
  if (!run) return
  // Read the committed game result inside its publication transaction. A forecast never reaches this hook.
  await db.query(
    `INSERT INTO pilot_readings(pilot,house,cycle,phase,report_hash,house_name,mode,titled,held_titles,ancestral_control,members,contracts,slots,research_done,artwork,sales,deliveries,units,unpaid_units,treasury)
 SELECT ph.pilot,h.id,$2,$3,$4,h.name,m.mode,land.titles,land.held,
 (SELECT controller IS NOT DISTINCT FROM h.id FROM fiefs WHERE ancestral=h.id),
 (SELECT count(*) FROM (` +
      memberSql +
      `) s WHERE s.house=h.id),
 (SELECT count(*) FROM pro_contracts c JOIN people p ON p.id=c.provider WHERE c.cycle=$2 AND p.house=h.id AND c.state='réglée'),
 (SELECT count(*) FROM pro_slots s JOIN people p ON p.id=s.person WHERE s.cycle=$2 AND p.house=h.id AND s.state='effectuée'),
 (SELECT count(*) FROM pro_research r JOIN people p ON p.id=r.researcher WHERE r.cycle=$2 AND p.house=h.id AND r.state='achevée'),
 (SELECT count(*) FROM pro_art a JOIN people p ON p.id=a.author WHERE a.cycle=$2 AND p.house=h.id AND a.state='retenue'),
 (SELECT count(*) FROM eco_offers o WHERE o.cycle=$2 AND o.seller='maison:'||h.id AND o.state='vendue'),
 (SELECT count(*) FROM eco_freight c WHERE c.house=h.id AND c.delivered=$2 AND c.state='livré'),
 forces.units,forces.unpaid,coalesce((SELECT total FROM eco_balances WHERE owner='maison:'||h.id AND resource='C'),0)
 FROM pilot_houses ph JOIN houses h ON h.id=ph.house LEFT JOIN eco_modes m ON m.house=h.id AND m.cycle=$2
 CROSS JOIN LATERAL(SELECT count(*) titles,count(*) FILTER(WHERE controller=h.id) held FROM fiefs WHERE holder=h.id)land
 CROSS JOIN LATERAL(SELECT count(*) units,count(*) FILTER(WHERE u.arrears>0) unpaid FROM war_units u JOIN war_groups g ON g.id=u.army WHERE g.house=h.id AND u.retired IS NULL)forces
 WHERE ph.pilot=$1`,
    [run.id, n, step === 'ouvrir' ? 'ouverture' : 'clôture', hash]
  )
}
export const readings = (db: Db, id: string) =>
  rows(db, 'SELECT * FROM pilot_readings WHERE pilot=$1 ORDER BY cycle,phase DESC,house', [id])
export const reviews = (db: Db, id: string) =>
  rows(
    db,
    'SELECT cycle,revision,minutes,participants,notes,decision,created_at FROM pilot_reviews WHERE pilot=$1 ORDER BY cycle DESC,revision DESC',
    [id]
  )
