import { pilotPremium } from './premium'
import { createHash } from 'node:crypto'
import { one, requireThat, rows, type Db } from './db'
import { openForOrders } from './economy-ledger'
import { defaultActivityCosts, individualModule } from './individual-modules'

export type ProfessionalActivity = keyof typeof defaultActivityCosts
type Parameters = Record<string, unknown>
type Points = { dotation: number; reserved: number; spent: number; available: number }

function wholePoints(value: unknown, fallback: number, minimum = 0) {
  if (value === undefined) return fallback
  requireThat(typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= 1000,
    'pa_paramètres', 'Les barèmes de PA doivent respecter les limites prévues et ne comporter aucune décimale.')
  return value
}

function prices(parameters: Parameters): Record<ProfessionalActivity, number> {
  const overrides = parameters.couts
  requireThat(overrides === undefined || (overrides && typeof overrides === 'object' && !Array.isArray(overrides)),
    'pa_paramètres', 'Les coûts de PA doivent être définis par activité.')
  return Object.fromEntries(Object.entries(defaultActivityCosts).map(([kind, fallback]) => [
    kind, wholePoints((overrides as Record<string, unknown> | undefined)?.[kind], fallback),
  ])) as Record<ProfessionalActivity, number>
}

export async function activityPointPrices(db: Db, cycle: number) {
  const config = await individualModule(db, 'pa', cycle)
  return config ? prices(config.parameters) : null
}

export async function openIndividualPoints(db: Db, cycle: number) {
  const config = await individualModule(db, 'pa', cycle)
  if (!config) return null
  const dotation = wholePoints(config.parameters.dotation, 14, 1)
  const costs = prices(config.parameters)
  await db.query(`INSERT INTO individual_pa_budgets(cycle,person,dotation)
    SELECT $1,id,$2 FROM civil_players ORDER BY id ON CONFLICT(cycle,person) DO NOTHING`, [cycle, dotation])
  const budgets = await rows<{ person: string; dotation: number }>(db,
    'SELECT person,dotation FROM individual_pa_budgets WHERE cycle=$1 ORDER BY person', [cycle])
  return {
    dotation,
    personnages: budgets.length,
    empreinte: createHash('sha256').update(JSON.stringify([costs, budgets])).digest('hex'),
  }
}

async function grantPoints(db: Db, cycle: number, person: string, dotation: number) {
  await db.query(`INSERT INTO individual_pa_budgets(cycle,person,dotation)
    SELECT $1,id,$3 FROM civil_players WHERE id=$2 ON CONFLICT(cycle,person) DO NOTHING`, [cycle, person, dotation])
}

export async function grantOpenActivityPoints(db: Db, person: string) {
  const config = await individualModule(db, 'pa')
  if (config) await grantPoints(db, config.cycle, person, wholePoints(config.parameters.dotation, 14, 1))
}

async function usage(db: Db, cycle: number, person: string) {
  const current = await one<{ reserved: number; spent: number }>(db, `SELECT
    COALESCE(sum(pa_cost) FILTER(WHERE state='réservée'),0)::int AS reserved,
    COALESCE(sum(pa_cost) FILTER(WHERE state='effectuée'),0)::int AS spent
    FROM pro_slots WHERE cycle=$1 AND person=$2 AND pa_cost IS NOT NULL`, [cycle, person])
  return current!
}

export async function activityPoints(db: Db, cycle: number, person: string): Promise<Points | null> {
  const profile = await one<{ dotation: number | null }>(db, `SELECT b.dotation FROM civil_players p
    LEFT JOIN individual_pa_budgets b ON b.person=p.id AND b.cycle=$1 WHERE p.id=$2`, [cycle, person])
  if (!profile) return null
  let dotation = profile.dotation
  if (dotation === null) {
    const config = await individualModule(db, 'pa', cycle)
    if (!config) return null
    // Late entrants receive the same test allocation. Reading the desk does not post it.
    dotation = wholePoints(config.parameters.dotation, 14, 1)
  }
  const { reserved, spent } = await usage(db, cycle, person)
  return { dotation, reserved, spent, available: dotation - reserved - spent }
}

export async function reserveActivitySlots(db: Db, cycle: number, participants: string[], kind: ProfessionalActivity, ref: string, explicitCost?: number) {
  const config = await individualModule(db, 'pa', cycle)
  if (!config) requireThat(!await one(db, "SELECT 1 FROM individual_cycle_modules WHERE cycle=$1 AND module='pa'", [cycle]),
    'pa_cycle', 'Ce cycle ne reçoit plus de nouvelles réservations de PA.')
  if (explicitCost !== undefined) requireThat(config && Number.isInteger(explicitCost) && explicitCost>=0 && explicitCost<=42,
    'pa_paramètres','Ce cycle ne permet pas cet engagement de PA.')
  const previous = kind === 'recherche' ? await rows<{ person: string; with_pa: boolean }>(db, `SELECT person,
    bool_or(pa_cost IS NOT NULL) AS with_pa FROM pro_slots WHERE person=ANY($1::uuid[]) AND ref=$2
    AND kind='recherche' AND state='effectuée' AND cycle<$3 GROUP BY person`, [participants, ref, cycle]) : []
  if (!config) {
    if (!previous.length || previous.length !== participants.length || previous.some(p => !p.with_pa)) {
      for(const person of participants) {
        const owner=await one(db,'SELECT account FROM civil_players WHERE id=$1',[person])
        requireThat(owner && await pilotPremium(db,'individuel',owner.account,cycle),'premium_individuel','Cette activité requiert le droit individuel pour ce cycle.')
      }
      return false
    }
    await openForOrders(db, cycle)
  }

  const people = [...participants].sort()
  requireThat(people.length > 0 && new Set(people).size === people.length, 'pa_personnages',
    'Choisissez des personnages actifs et distincts.')
  const existing = await rows<{ person: string; pa_cost: number | null; state: string }>(db,
    'SELECT person,pa_cost,state FROM pro_slots WHERE cycle=$1 AND kind=$2 AND ref=$3 ORDER BY person', [cycle, kind, ref])
  if (existing.length) {
    requireThat(existing.length === people.length && existing.every((slot, i) =>
      slot.person === people[i] && slot.pa_cost !== null && slot.state !== 'libérée'),
    'pa_référence', 'Cette référence appartient à un autre engagement ou à une activité annulée.')
    return true
  }

  for(const person of people) {
    if(previous.some(p=>p.person===person)) continue
    const owner=await one(db,'SELECT account FROM civil_players WHERE id=$1',[person])
    requireThat(owner && await pilotPremium(db,'individuel',owner.account,cycle),'premium_individuel','Cette activité requiert le droit individuel pour ce cycle.')
  }
  const baseCost = explicitCost ?? (config ? prices(config.parameters)[kind] : 0)
  for (const person of people) {
    requireThat(await one(db, 'SELECT 1 FROM civil_players WHERE id=$1', [person]), 'pa_personnages',
      'Le personnage doit être actif pour engager cette activité.')
    const cost = previous.some(p => p.person === person) ? 0 : baseCost
    if (config) {
      // The first commitment materializes a late entrant's allocation in the same transaction.
      await grantPoints(db, cycle, person, wholePoints(config.parameters.dotation, 14, 1))
      const budget = await one<{ dotation: number }>(db,
        'SELECT dotation FROM individual_pa_budgets WHERE cycle=$1 AND person=$2 FOR UPDATE', [cycle, person])
      const { reserved, spent } = await usage(db, cycle, person)
      requireThat(budget && budget.dotation - reserved - spent >= cost, 'pa_insuffisants',
        'Le budget de PA disponible ne couvre pas cet engagement.')
    }
    await db.query(`INSERT INTO pro_slots(cycle,person,kind,ref,state,pa_cost)
      VALUES($1,$2,$3,$4,'réservée',$5)`, [cycle, person, kind, ref, cost])
    if (cost > 0) await db.query(`INSERT INTO individual_pa_events(cycle,person,kind,ref,step,points)
      VALUES($1,$2,$3,$4,'réserver',$5)`, [cycle, person, kind, ref, cost])
  }
  return true
}

export async function settleActivitySlots(db: Db, cycle: number, kind: string, ref: string, completed: boolean) {
  await db.query(`WITH settled AS (
    UPDATE pro_slots SET state=$4 WHERE cycle=$1 AND kind=$2 AND ref=$3 AND state='réservée'
    RETURNING cycle,person,kind,ref,pa_cost)
    INSERT INTO individual_pa_events(cycle,person,kind,ref,step,points)
    SELECT cycle,person,kind,ref,$5,pa_cost FROM settled WHERE pa_cost>0`, [
    cycle, kind, ref, completed ? 'effectuée' : 'libérée', completed ? 'dépenser' : 'restituer',
  ])
}
