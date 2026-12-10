import { auraEnabled, awardAura } from './aura'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, economyTest, openForOrders } from './economy-ledger'
import { operatingLoan } from './house-assistance'
import { battleVerdict, type Battle, type Site } from './war-resolver'

const policyCodes = {
  mineure: 'prime-victoire-mineure',
  majeure: 'prime-victoire-majeure',
  défense: 'prime-defense',
  conquête: 'prime-conquete',
} as const
type Category = keyof typeof policyCodes
type Rate = { points: number; version: string }
type Rates = Record<Category, Rate>
type Plan = {
  order_revision: number; revision: number; lord: string; officer: string | null
  allocation: 'suzerain' | 'commandement' | 'partage'; objective: string; rates: Rates
  lord_signed: boolean; officer_signed: boolean
}
type Leaders = { lord: string; officer: string | null; version: number; house: string; orbital: boolean }

async function ratesForWarRewards(db: Db) {
  if (!await economyTest(db) || !await auraEnabled(db)) return null
  const rates = await rows<Rate & { code: string }>(db, `SELECT code,points,version FROM aura_action_policies
    WHERE enabled AND code=ANY($1)`, [Object.values(policyCodes)])
  const find = (category: Category) => rates.find(rate => rate.code === policyCodes[category])
  const mineure = find('mineure'), majeure = find('majeure'), défense = find('défense'), conquête = find('conquête')
  return mineure && majeure && défense && conquête ? { mineure, majeure, défense, conquête } : null
}

async function leadersForOrder(db: Db, cycle: number, army: string) {
  return one<Leaders>(db, `SELECT t.person AS lord,p.id AS officer,o.revision AS version,g.house,g.orbital FROM war_orders o
    JOIN war_groups g ON g.id=o.army JOIN titles t ON t.house=g.house AND t.ended_at IS NULL
    JOIN war_warrants w ON w.house=g.house AND w.cycle=o.cycle AND w.active AND w.revision=o.warrant_revision
    LEFT JOIN war_commands c ON c.cycle=o.cycle AND c.army=o.army
    LEFT JOIN people p ON p.account=c.officer AND p.house=g.house AND 'COMMANDEMENT'=ANY(p.skills)
    WHERE o.cycle=$1 AND o.army=$2 AND coalesce(c.revision,0)=o.command_revision`, [cycle, army])
}

const current = (plan: Plan | undefined, leaders: Leaders): plan is Plan =>
  Boolean(plan && plan.order_revision === leaders.version && plan.lord === leaders.lord && plan.officer === leaders.officer)

export async function warRewardPlanDesk(db: Db, actor: Actor, cycle: number, army: string) {
  if (!await ratesForWarRewards(db) || await operatingLoan(db, cycle, army)) return null
  const leaders = await leadersForOrder(db, cycle, army), player = await activeMember(db, actor.id)
  if (!leaders || !player || ![leaders.lord, leaders.officer].includes(player.id)) return null
  const plan = await one<Plan>(db, 'SELECT * FROM war_reward_plans_v51 WHERE cycle=$1 AND army=$2', [cycle, army])
  return {
    ...leaders, revision: plan?.revision ?? 0, player: player.id,
    plan: current(plan, leaders) ? plan : null,
  }
}

export async function warRewardPlanAction(db: Db, actor: Actor, f: Fields) {
  const cycle = await openForOrders(db, Number(f.cycle)), army = field(f, 'groupe', 200)
  const desk = await warRewardPlanDesk(db, actor, cycle, army)
  const currentRates = await ratesForWarRewards(db)
  requireThat(desk && currentRates && f.accord === 'oui', 'mandat', 'Le suzerain ou le commandement titulaire doit signer cette répartition.')
  requireThat(f.ordre === String(desk.version) && f.version === String(desk.revision), 'version', 'Relisez l’ordre et la répartition à jour.')
  const lordSigned = desk.player === desk.lord, officerSigned = desk.player === desk.officer
  if (f.operation === 'proposer') {
    const allocation = f.repartition, objective = field(f, 'objectif', 400, false)
    requireThat(['suzerain', 'commandement', 'partage'].includes(allocation) && (allocation === 'suzerain' || desk.officer),
      'répartition', 'Choisissez une répartition compatible avec les charges de la formation.')
    await db.query(`INSERT INTO war_reward_plans_v51(cycle,army,order_revision,revision,lord,officer,allocation,objective,rates,lord_signed,officer_signed)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT(cycle,army) DO UPDATE SET order_revision=excluded.order_revision,revision=excluded.revision,lord=excluded.lord,
        officer=excluded.officer,allocation=excluded.allocation,objective=excluded.objective,rates=excluded.rates,
        lord_signed=excluded.lord_signed,officer_signed=excluded.officer_signed`,
      [cycle, army, desk.version, desk.revision + 1, desk.lord, desk.officer, allocation, objective, currentRates, lordSigned, officerSigned])
  } else {
    requireThat(f.operation === 'signer' && desk.plan, 'répartition', 'Cette répartition n’est plus disponible.')
    await db.query(`UPDATE war_reward_plans_v51 SET lord_signed=lord_signed OR $3,officer_signed=officer_signed OR $4
      WHERE cycle=$1 AND army=$2`, [cycle, army, lordSigned, officerSigned])
  }
}

export async function freezeWarRewardPlans(db: Db, cycle: number, permissions: Record<string, boolean>) {
  if (!await auraEnabled(db)) return
  const signed = await rows<Plan & { army: string }>(db, `SELECT * FROM war_reward_plans_v51
    WHERE cycle=$1 AND lord_signed AND (officer IS NULL OR officer_signed) ORDER BY army`, [cycle])
  for (const plan of signed) {
    if (!permissions[plan.army] || await operatingLoan(db, cycle, plan.army)) continue
    const leaders = await leadersForOrder(db, cycle, plan.army)
    if (leaders && current(plan, leaders)) await db.query('UPDATE war_reward_plans_v51 SET frozen=true WHERE cycle=$1 AND army=$2', [cycle, plan.army])
  }
}

type Theatre = 'terre' | 'orbite'
export async function recordWarRewardFacts(db: Db, cycle: number, theatre: Theatre, battles: Battle[], sites: ReadonlyMap<string, Site>, captures: Record<string, string>) {
  const signed = await rows<Plan & { army: string; house: string }>(db, `SELECT p.*,r.house FROM war_reward_plans_v51 p
    JOIN war_reports r ON r.cycle=p.cycle AND r.army=p.army
    JOIN war_groups g ON g.id=p.army WHERE p.cycle=$1 AND p.frozen AND g.orbital=$2`, [cycle, theatre === 'orbite'])
  if (!signed.length) return
  for (const [index, battle] of battles.entries()) {
    const plan = signed.find(p => p.army === battle.winner)
    if (!plan || battleVerdict(battle, plan.army) !== 'victoire') continue
    const site = battle.site ? sites.get(battle.site) : undefined
    const opposition = [...battle.attackers, battle.defenders].some(side => side && side.group && side.group !== plan.army && side.strength > 0)
      || (theatre === 'terre' && Boolean(site?.neutralResistance) && Boolean(battle.defenders?.strength))
    if (!opposition) continue
    const defense = battle.defenders?.group === plan.army && battle.site !== null &&
      (theatre === 'orbite' ? Boolean(await one(db, 'SELECT 1 FROM war_groups WHERE id=$1 AND orbit=$2', [plan.army, battle.site])) : site && site.controller === plan.house)
    const conquest = theatre === 'terre' && site && site.holder !== plan.house && battle.site !== null && captures[battle.site] === plan.house
    const colony = conquest && await one<{id: string}>(db, `SELECT id FROM frontier_colonies_v51
      WHERE captured_cycle=$1 AND army=$2 AND world=$3 AND house=$4 AND state='chantier'`, [cycle, plan.army, battle.site, plan.house])
    if (conquest && site?.neutralResistance && !colony) continue
    await db.query(`INSERT INTO war_reward_facts_v51(id,cycle,army,house,theatre,site,type,report,colony)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
      cycle + '/' + theatre + '/' + (index + 1), cycle, plan.army, plan.house, theatre, battle.site,
      conquest ? 'conquête' : defense ? 'défense' : 'victoire', battle, colony ? colony.id : null,
    ])
  }
}

type Fact = Plan & {
  id: string; cycle: number; army: string; house: string; theatre: Theatre; site: string | null
  type: 'victoire' | 'défense' | 'conquête'; colony: string | null
  ready_cycle: number | null; qualified: Category | null; site_name: string | null; house_name: string
  report: Battle; award_reason: string | null; distribution: { share: number; paid: number }[] | null; colony_state: string | null; lord_name: string | null; officer_name: string | null
}

async function rewardFacts(db: Db, id: string | null) {
  return rows<Fact>(db, `SELECT f.*,p.*,h.name AS house_name,w.name AS site_name,a.category AS qualified,a.reason AS award_reason,a.distribution,k.state AS colony_state,
    lord.sheet->>'nom' AS lord_name,officer.sheet->>'nom' AS officer_name,
    CASE WHEN f.type<>'conquête' THEN f.cycle
      WHEN f.colony IS NOT NULL AND i.state='publié' THEN k.invested_cycle
      WHEN f.colony IS NULL AND w.holder=f.house AND w.controller=f.house AND EXISTS(
        SELECT FROM acts t WHERE t.house=f.house AND t.kind='investiture' AND t.details->>'planète'=f.site AND t.created_at>=c.starts)
        THEN f.cycle END AS ready_cycle
    FROM war_reward_facts_v51 f JOIN eco_cycles c ON c.number=f.cycle AND c.state='publié'
    JOIN war_reward_plans_v51 p ON p.cycle=f.cycle AND p.army=f.army JOIN houses h ON h.id=f.house
    JOIN people lord ON lord.id=p.lord LEFT JOIN people officer ON officer.id=p.officer
    LEFT JOIN war_reward_awards_v51 a ON a.fact=f.id LEFT JOIN frontier_colonies_v51 k ON k.id=f.colony
    LEFT JOIN eco_cycles i ON i.number=k.invested_cycle LEFT JOIN fiefs w ON w.id=f.site
    WHERE ($1::text IS NULL OR f.id=$1) ORDER BY f.cycle DESC,f.id`, [id])
}

export function militaryRewardCategories(f: Fact): Category[] {
  if (f.ready_cycle === null || f.qualified) return []
  if (f.type !== 'victoire') return [f.type]
  return f.objective ? ['majeure', 'mineure'] : ['mineure']
}

export async function militaryRewardDesk(db: Db, actor: Actor) {
  await permit(db, actor, 'régie')
  return await economyTest(db) && await auraEnabled(db) ? rewardFacts(db, null) : []
}

function distributeReward(f: Fact, points: number) {
  if (f.allocation === 'suzerain' || f.lord === f.officer) return [{ person: f.lord, share: points }]
  if (f.allocation === 'commandement') return [{ person: f.officer!, share: points }]
  const lord = Math.floor(points / 2)
  return [{ person: f.lord, share: lord }, { person: f.officer!, share: points - lord }]
}

export async function qualifyMilitaryReward(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db) && await auraEnabled(db), 'campagne', 'Les primes militaires en Aura ne sont pas ouvertes pour cette campagne.')
  const [fact] = await rewardFacts(db, field(f, 'fait', 140))
  const category = f.categorie as Category
  requireThat(fact && militaryRewardCategories(fact).includes(category), 'résultat', 'Ce résultat publié ne permet pas cette prime ou a déjà été qualifié.')
  const reason = field(f, 'motif', 1000)
  const rate = fact.rates[category], distribution = []
  for (const { person, share } of distributeReward(fact, rate.points)) {
    const beneficiary = await one(db, `SELECT p.state='actif' AND a.verified AND NOT a.suspended AND w.closed_at IS NULL AS eligible,
      EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=p.id) AS deceased
      FROM people p LEFT JOIN accounts a ON a.id=p.account LEFT JOIN aura_wallets w ON w.person=p.id WHERE p.id=$1`, [person])
    requireThat(!share || beneficiary?.deceased || beneficiary?.eligible,
      'aura-bénéficiaire', 'Un bénéficiaire ne peut pas recevoir sa part pour le moment. La décision reste à consigner.')
    if (share && !beneficiary?.deceased)
      await awardAura(db, person, share, 'prime-militaire/' + fact.id + '/' + person, 'Prime de résultat militaire', fact.ready_cycle)
    distribution.push({ person, share, paid: beneficiary?.deceased ? 0 : share })
  }
  await db.query(`INSERT INTO war_reward_awards_v51(fact,policy,category,points,distribution,reason,registrar)
    VALUES($1,$2,$3,$4,$5,$6,$7)`, [fact.id, rate.version, category, rate.points, JSON.stringify(distribution), reason, actor.id])
  await audit(db, actor.id, 'prime-militaire.qualifiée', fact.id, reason)
}
