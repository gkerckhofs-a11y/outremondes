import { audit, one, permit, requireThat, rows, type Actor, type Db } from './db'
import { auraBalance, auraEnabled, ownAura } from './aura'
import { activeMember } from './economy-ledger'

export const AURA_TIERS = ['Discret', 'Reconnu', 'Influent', 'Très influent',
  'Figure majeure', 'Figure incontournable'] as const

// Only an active player may see another character's published category.
// This query never selects a balance, threshold or individual voting activity.
export async function visibleAuraRadiance(db: Db, actor: Actor | null, person: string) {
  if (!actor || !await auraEnabled(db) || !await activeMember(db, actor.id)) return null
  return one<{ tier:string; published_at:Date; cycle:number }>(db,
    `SELECT s.tier,b.published_at,s.cycle FROM aura_snapshots s
      JOIN aura_radiance_batches b ON b.cycle=s.cycle
      JOIN people p ON p.id=s.person
      JOIN accounts a ON a.id=p.account
      JOIN houses h ON h.id=p.house
      WHERE s.person=$1 AND p.state='actif' AND p.published
        AND a.verified AND NOT a.suspended AND h.listed
        AND h.state IN ('historique','reconnu')
      ORDER BY s.cycle DESC LIMIT 1`,[person])
}

export async function visibleAuraRadiances(db: Db, actor: Actor | null, people: string[]) {
  if (!people.length || !actor || !await auraEnabled(db) || !await activeMember(db, actor.id))
    return new Map<string,string>()
  const published=await rows<{ person:string; tier:string }>(db,
    `SELECT DISTINCT ON (s.person) s.person,s.tier FROM aura_snapshots s
      JOIN aura_radiance_batches b ON b.cycle=s.cycle
      JOIN people p ON p.id=s.person
      JOIN accounts a ON a.id=p.account
      JOIN houses h ON h.id=p.house
      WHERE s.person=ANY($1::uuid[]) AND p.state='actif' AND p.published
        AND a.verified AND NOT a.suspended AND h.listed
        AND h.state IN ('historique','reconnu')
      ORDER BY s.person,s.cycle DESC`,[people])
  return new Map(published.map(row=>[row.person,row.tier]))
}

export async function ownAuraRadiance(db: Db, actor: Actor, person: string) {
  if (!await auraEnabled(db)) return null
  await ownAura(db,actor,person)
  const published=await one<{ tier:string; published_at:Date; cycle:number; thresholds:number[] }>(db,
    `SELECT s.tier,b.published_at,s.cycle,p.thresholds FROM aura_snapshots s
      JOIN aura_radiance_batches b ON b.cycle=s.cycle
      JOIN aura_radiance_policies p ON p.version=b.policy_version
      WHERE s.person=$1 ORDER BY s.cycle DESC LIMIT 1`,[person])
  if (!published) return null
  const balance=await auraBalance(db,actor,person)
  const next=published.thresholds.find(limit=>limit>(balance?.total ?? 0))
  return {tier:published.tier,publishedAt:published.published_at,cycle:published.cycle,
    nextThreshold:next ?? null,pointsToNext:next===undefined ? null : next-(balance?.total ?? 0)}
}

export async function publishAuraRadiance(db: Db, actor: Actor, cycle: number, version: string) {
  await permit(db, actor, 'régie')
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte.')
  requireThat(Number.isSafeInteger(cycle) && cycle > 0, 'aura_cycle', 'Cycle incorrect.')
  const policy = await one<{ thresholds: number[] }>(db,
    'SELECT thresholds FROM aura_radiance_policies WHERE version=$1', [version])
  requireThat(policy, 'aura_rayonnement', 'La politique de rayonnement doit être homologuée.')
  const existing = await one(db, 'SELECT policy_version FROM aura_radiance_batches WHERE cycle=$1', [cycle])
  requireThat(!existing || existing.policy_version === version,
    'aura_rayonnement', 'Ce cycle a déjà été publié avec une autre politique.')
  if (existing) return
  requireThat((await one(db, 'SELECT state FROM eco_cycles WHERE number=$1', [cycle]))?.state === 'publié',
    'aura_cycle', 'Le cycle doit être clos avant publication du rayonnement.')
  // Defer globally, so the very fact of a deferral cannot identify an elector.
  requireThat(!(await one(db, `SELECT 1 FROM aura_poll_policies ap
    JOIN political_polls p ON p.id=ap.poll WHERE p.result IS NULL
    UNION ALL SELECT 1 FROM souffle_polls_v51 WHERE opened_at IS NOT NULL AND closed_at IS NULL LIMIT 1`)),
    'aura_scrutin_ouvert', 'Le rayonnement attend la clôture des scrutins à l’Aura.')
  const candidates = await rows<{ id: string; total: string }>(db, `SELECT p.id,
    coalesce(b.total,0)::text AS total FROM people p JOIN accounts a ON a.id=p.account
    LEFT JOIN aura_wallets w ON w.person=p.id
    LEFT JOIN eco_balances b ON b.owner='personne:'||p.id::text AND b.resource='I' AND b.fief IS NULL
    WHERE p.state='actif' AND a.verified AND NOT a.suspended AND w.closed_at IS NULL ORDER BY p.id`)
  for (const candidate of candidates) {
    const balance = Number(candidate.total)
    requireThat(Number.isSafeInteger(balance) && balance >= 0,
      'aura_solde', 'Le solde de rayonnement est incorrect.')
    const tier = policy!.thresholds.filter(limit => balance >= limit).length
    await db.query(`INSERT INTO aura_snapshots(person,cycle,tier,thresholds_version)
      VALUES($1,$2,$3,$4)`, [candidate.id, cycle, AURA_TIERS[tier], version])
  }
  await db.query('INSERT INTO aura_radiance_batches(cycle,policy_version) VALUES($1,$2)', [cycle, version])
  await audit(db, actor.id, 'aura-rayonnement-publié', String(cycle),
    `politique ${version} · ${candidates.length} personnages`)
}
