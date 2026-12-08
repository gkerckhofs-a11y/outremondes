import { auraEnabled, awardAura } from './aura'
import { personMayReceiveAura } from './legal-access'
import { audit, one, rows, type Db } from './db'
import { economyTest, latestCycle } from './economy-ledger'

export async function officialDutiesEnabled(db: Db) {
  return await economyTest(db) && await auraEnabled(db) && Boolean(await one(db,
    "SELECT 1 FROM aura_action_policies WHERE enabled AND code IN ('fonction-officielle','direction-officielle') LIMIT 1"))
}

export async function recordOfficialDuty(db: Db, person: string, leadership: boolean, action: string, reference: string, frozenOrderCycle?: number) {
  if (!await economyTest(db) || !await auraEnabled(db)) return
  const code = leadership ? 'direction-officielle' : 'fonction-officielle'
  const policy = await one<{points: number; version: string}>(db,
    'SELECT points,version FROM aura_action_policies WHERE enabled AND code=$1', [code])
  if (!policy) return
  const cycle = await latestCycle(db)
  if (cycle?.state !== 'ouvert' || !(frozenOrderCycle === undefined ? cycle.trading : cycle.number === frozenOrderCycle)) return
  await db.query(`INSERT INTO official_duty_facts_v51(cycle,person,action,reference,points,policy)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [cycle.number, person, action, reference, Math.min(leadership ? 2 : 1, policy.points), policy.version])
}

export async function settleOfficialDuties(db: Db, cycle: number) {
  if (!await economyTest(db) || !await auraEnabled(db)) return
  const recipients = await rows<{person: string; action: string; reference: string; points: number; policy: string}>(db, `
    SELECT DISTINCT ON (f.person) f.person,f.action,f.reference,f.points,f.policy
    FROM official_duty_facts_v51 f JOIN people p ON p.id=f.person JOIN accounts a ON a.id=p.account
    LEFT JOIN aura_wallets w ON w.person=f.person
    WHERE f.cycle=$1 AND p.state='actif' AND a.verified AND NOT a.suspended AND w.closed_at IS NULL
    ORDER BY f.person,f.points DESC,f.recorded_at,f.action,f.reference`, [cycle])
  for (const reward of recipients) {
    if(!await personMayReceiveAura(db,reward.person))continue
    const event = 'fonction/' + reward.person + '/' + cycle
    if (await one(db, 'SELECT 1 FROM eco_operations WHERE id=$1', ['aura/attribution/' + event])) continue
    await awardAura(db, reward.person, reward.points, event, 'Prime de fonction officielle', cycle)
    await audit(db, null, 'aura-fonction-reconnue', reward.reference, reward.action + ' · ' + reward.policy)
  }
}
