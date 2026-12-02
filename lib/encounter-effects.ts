import { one, rows, requireThat, type Db, type Fields } from './db'
import { openForOrders } from './economy-ledger'
import { warMap } from './war-command'
// A prepared tabletop modifier is read only for an eligible contest in the frozen cycle.
export async function planEffect(db: Db, model: string, f: Fields) {
  if (!f.effet) return
  const n = await openForOrders(db, Number(f.cycle)),
    site = (await warMap(db, n)).find((s) => s.id === f.site && !s.protected)
  requireThat(
    !f.piste && site && ['avantage', 'neutralisation'].includes(f.effet),
    'effet',
    'Choisissez un effet unique sur un fief ouvert du plateau.'
  )
  const army = f.effet === 'avantage' ? f.groupe : null
  if (army)
    requireThat(
      await one(db, 'SELECT FROM war_groups WHERE id=$1 AND place IS NOT NULL', [army]),
      'groupe',
      'Groupe de jeu indisponible.'
    )
  requireThat(
    f.effet === 'neutralisation' ? site.fort : !!army,
    'effet',
    'Choisissez une fortification active ou le groupe bénéficiaire du point.'
  )
  await db.query('INSERT INTO gn_effect_plans VALUES($1,$2,$3,$4,$5)', [
    model,
    n,
    site.id,
    f.effet,
    army,
  ])
}
export async function applyEffect(db: Db, m: Record<string, any>) {
  const plan = await one(db, 'SELECT * FROM gn_effect_plans WHERE model=$1', [m.model])
  if (!plan) return
  await openForOrders(db, plan.cycle)
  const site = (await warMap(db, m.cycle)).find((s) => s.id === plan.site && !s.protected)
  requireThat(
    plan.cycle === m.cycle &&
      site &&
      (plan.kind !== 'neutralisation' || site.fort) &&
      !(await one(db, 'SELECT FROM war_freezes WHERE cycle=$1', [plan.cycle])),
    'effet',
    'Ce plateau ou cette fenêtre ne reçoit plus cet effet.'
  )
  const old = await one(db, 'SELECT FROM gn_effects WHERE cycle=$1 AND site=$2', [plan.cycle, plan.site])
  requireThat(!old, 'effet', 'Un effet a déjà été retenu pour cette bataille et ce cycle.')
  await db.query('INSERT INTO gn_effects VALUES($1,$2,$3,$4,$5)', [
    m.id,
    plan.cycle,
    plan.site,
    plan.kind,
    plan.army,
  ])
}
export const effectAtFreeze = (db: Db, cycle: number) =>
  rows(db, 'SELECT site,kind,army FROM gn_effects WHERE cycle=$1 ORDER BY site', [cycle])
