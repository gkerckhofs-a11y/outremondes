import { randomBytes } from 'node:crypto'
import { audit, one, requireThat, rows, type Actor, type Db } from './db'
import { auraEnabled, awardAura } from './aura'
import { activeGuest, eventAccess } from './encounter-access'
import { latestCycle } from './economy-ledger'

export async function meetingRules(db: Db) {
  if (!await auraEnabled(db)) return null
  const rules = await one(db, 'SELECT * FROM aura_meeting_rules WHERE singleton AND enabled')
  return rules || null
}

async function sealRecord(db: Db, token: string) {
  if (!token || token.length>120 || !/^[A-Za-z0-9_-]+$/.test(token)) return null
  return one(db, `SELECT s.*,r.title,e.state,e.ends_at,r.starts_at,r.cancelled FROM aura_meeting_seals s
    JOIN gn_events e ON e.event=s.event JOIN social_receptions r ON r.id=e.event
    WHERE s.token=$1 AND NOT s.revoked AND s.issued_revision=e.revision`, [token])
}

export async function hostSeal(db: Db, actor: Actor, event: string) {
  if (!await meetingRules(db)) return null
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  if (!view?.host) return null
  return one(db, `SELECT s.token,(s.revoked OR s.issued_revision<>e.revision) AS revoked,s.issued_at
    FROM aura_meeting_seals s JOIN gn_events e ON e.event=s.event WHERE s.event=$1`, [event])
}

export async function hostMeetingClaims(db: Db, actor: Actor, event: string) {
  if (!await meetingRules(db)) return []
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  requireThat(view?.host, 'aura_rencontre', 'La liste de présence appartient à l’organisateur.')
  return rows<{ name: string; claimed_at: Date; state: 'provisional' | 'rewarded' | 'capped' | 'forfeited' }>(db,
    `SELECT p.sheet->>'nom' name,c.claimed_at,c.state FROM aura_meeting_claims c
    JOIN people p ON p.id=c.person JOIN gn_events e ON e.event=c.event AND e.revision=c.revision
    WHERE c.event=$1 ORDER BY c.claimed_at,c.person`, [event])
}

export async function issueMeetingSeal(db: Db, actor: Actor, event: string) {
  const rules = await meetingRules(db)
  requireThat(rules, 'aura_rencontre_inactive', 'La résonance des rencontres est désactivée.')
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  requireThat(view?.host && view.live && view.e.current,
    'aura_rencontre', 'Seul l’organisateur peut ouvrir le sceau d’une rencontre publiée.')
  const current = await one(db, 'SELECT token,revoked,issued_revision FROM aura_meeting_seals WHERE event=$1', [event])
  if (current && !current.revoked && current.issued_revision===view.e.revision) return current.token as string
  const token = randomBytes(24).toString('base64url')
  await db.query(`INSERT INTO aura_meeting_seals(event,token,issued_by,reward,minimum,maximum_per_cycle,rule_version,issued_revision)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(event) DO UPDATE SET
    token=EXCLUDED.token,issued_by=EXCLUDED.issued_by,issued_at=now(),revoked=false,revoked_at=NULL,
    issued_revision=EXCLUDED.issued_revision,
    reward=EXCLUDED.reward,minimum=EXCLUDED.minimum,
    maximum_per_cycle=EXCLUDED.maximum_per_cycle,rule_version=EXCLUDED.rule_version`,
    [event, token, actor.id, rules.reward, rules.minimum, rules.maximum_per_cycle, rules.version, view.e.revision])
  await audit(db, actor.id, 'aura-sceau-émis', event, rules.version)
  return token
}

export async function revokeMeetingSeal(db: Db, actor: Actor, event: string) {
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  requireThat(view?.host, 'aura_rencontre', 'Seul l’organisateur peut retirer ce sceau.')
  const result = await db.query(`UPDATE aura_meeting_seals SET revoked=true,revoked_at=now()
    WHERE event=$1 AND NOT revoked`, [event])
  if (result.rowCount) await audit(db, actor.id, 'aura-sceau-révoqué', event)
}

export async function meetingSealPreview(db: Db, actor: Actor, token: string) {
  if (!await meetingRules(db)) return null
  const seal = await sealRecord(db, token)
  if (!seal) return null
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, seal.event)
  if (!view || !(view.host || view.admitted)) return null
  const cycle = await latestCycle(db)
  const claim = await one(db, `SELECT state FROM aura_meeting_claims
    WHERE event=$1 AND person=$2 AND revision=$3`, [seal.event, person.person, seal.issued_revision])
  const priorReward = await one(db, `SELECT 1 FROM aura_meeting_claims
    WHERE event=$1 AND person=$2 AND state='rewarded'`, [seal.event, person.person])
  const open = view.live && view.e.begun && view.e.current && Boolean(cycle?.trading)
  const past = cycle?.trading ? await one(db, `SELECT count(*)::int amount FROM aura_meeting_claims
    WHERE person=$1 AND cycle=$2 AND state='rewarded'`, [person.person, cycle.number]) : null
  return { event: seal.event as string, title: seal.title as string,
    reward: seal.reward as number, minimum: seal.minimum as number,
    status: priorReward ? 'rewarded' : claim?.state as string|undefined,
    capped: Boolean(past && past.amount>=seal.maximum_per_cycle), open, token }
}

export async function claimMeetingSeal(db: Db, actor: Actor, token: string) {
  const rules = await meetingRules(db)
  requireThat(rules, 'aura_rencontre_inactive', 'La résonance des rencontres est désactivée.')
  const seal = await sealRecord(db, token)
  requireThat(seal, 'aura_sceau', 'Ce sceau est indisponible.')
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, seal.event)
  requireThat(view && (view.host || view.admitted) && view.live && view.e.begun && view.e.current,
    'aura_présence', 'La présence n’est pas ouverte pour ce personnage et cette rencontre.')
  const cycle = await latestCycle(db)
  requireThat(cycle?.trading, 'aura_cycle', 'Aucun cycle ne reçoit de présences pour le moment.')
  const prior = await one(db, `SELECT cycle,state FROM aura_meeting_claims
    WHERE event=$1 AND person=$2 AND revision=$3`, [seal.event, person.person, seal.issued_revision])
  if (!prior) {
    await db.query(`INSERT INTO aura_meeting_claims(event,person,cycle,rule_version,revision)
      VALUES($1,$2,$3,$4,$5)`, [seal.event, person.person, cycle.number, seal.rule_version, seal.issued_revision])
    await audit(db, actor.id, 'aura-présence-provisoire', seal.event)
  }
  const validCycle = prior?.cycle ?? cycle.number
  if (validCycle !== cycle.number) return prior?.state ?? 'provisional'
  const participants = await rows(db, `SELECT c.person,c.state,d.person IS NOT NULL AS deceased,
      (p.state='actif' AND a.verified AND NOT a.suspended AND w.closed_at IS NULL) AS eligible
    FROM aura_meeting_claims c JOIN people p ON p.id=c.person LEFT JOIN accounts a ON a.id=p.account
    LEFT JOIN aura_wallets w ON w.person=c.person LEFT JOIN aura_death_recognitions d ON d.person=c.person
    WHERE c.event=$1 AND c.cycle=$2 AND c.revision=$3 ORDER BY c.claimed_at,c.person`,
    [seal.event, cycle.number, seal.issued_revision])
  if (participants.length < seal.minimum) return prior?.state ?? 'provisional'
  for (const claim of participants) {
    if (claim.state !== 'provisional') continue
    if (claim.deceased) {
      await db.query("UPDATE aura_meeting_claims SET state='forfeited' WHERE event=$1 AND person=$2 AND revision=$3",
        [seal.event, claim.person, seal.issued_revision])
      continue
    }
    if (!claim.eligible) continue
    const awarded = await one(db, `SELECT count(*)::int count FROM aura_meeting_claims
      WHERE person=$1 AND cycle=$2 AND state='rewarded'`, [claim.person, cycle.number])
    const alreadyEvent = await one(db, `SELECT 1 FROM aura_meeting_claims
      WHERE event=$1 AND person=$2 AND state='rewarded'`, [seal.event, claim.person])
    if (awarded!.count >= seal.maximum_per_cycle || alreadyEvent) {
      await db.query("UPDATE aura_meeting_claims SET state='capped' WHERE event=$1 AND person=$2 AND revision=$3",
        [seal.event, claim.person, seal.issued_revision])
      continue
    }
    await awardAura(db, claim.person, seal.reward, `meeting/${seal.event}/${claim.person}`,
      'Rencontre attestée', cycle.number)
    await db.query(`UPDATE aura_meeting_claims SET state='rewarded',rewarded_at=now()
      WHERE event=$1 AND person=$2 AND revision=$3`, [seal.event, claim.person, seal.issued_revision])
  }
  return (await one(db,'SELECT state FROM aura_meeting_claims WHERE event=$1 AND person=$2 AND revision=$3',
    [seal.event, person.person, seal.issued_revision]))!.state as string
}
