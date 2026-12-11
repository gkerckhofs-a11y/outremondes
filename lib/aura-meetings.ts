import { randomBytes } from 'node:crypto'
import { audit, notify, one, permit, requireThat, rows, type Actor, type Db } from './db'
import { auraEnabled, awardAura } from './aura'
import { activeGuest, eventAccess, type EventView } from './encounter-access'
import { latestCycle } from './economy-ledger'
import { accountLegalStatus, personMayReceiveAura } from './legal-access'
import { meetingAttendanceAura } from './encounter-formats'

export async function meetingRules(db: Db) {
  if (!await auraEnabled(db)) return null
  const rules = await one(db, 'SELECT * FROM aura_meeting_rules WHERE singleton AND enabled')
  return rules || null
}

async function sealRecord(db: Db, token: string) {
  if (!token || token.length>120 || !/^[A-Za-z0-9_-]+$/.test(token)) return null
  return one(db, `SELECT s.*,r.title,e.state,e.ends_at,r.starts_at,r.cancelled FROM aura_meeting_seals s
    JOIN gn_events e ON e.event=s.event JOIN social_receptions r ON r.id=e.event
    WHERE s.token=$1 AND s.approval IS NOT NULL AND NOT s.revoked AND s.issued_revision=e.revision`, [token])
}

export async function hostSeal(db: Db, actor: Actor, event: string) {
  if (!await meetingRules(db)) return null
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  if (!view?.host) return null
  return one(db, `SELECT s.token,(s.revoked OR s.approval IS NULL OR s.issued_revision<>e.revision) AS revoked,
      s.issued_at,s.reward,s.minimum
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

export async function hostMeetingRequest(db: Db, actor: Actor, event: string) {
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  if (!view?.host) return null
  return one(db, `SELECT purpose FROM aura_meeting_requests_v51
    WHERE event=$1 AND revision=$2 AND requester=$3 AND approved_at IS NULL`,
    [event, view.e.revision, actor.id])
}

export async function requestMeetingSeal(db: Db, actor: Actor, event: string, purpose: string) {
  requireThat(await meetingRules(db), 'aura_rencontre_inactive', 'La résonance des rencontres est désactivée.')
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, event)
  requireThat(view?.host && view.live && view.e.current,
    'aura_rencontre', 'Seul l’organisateur peut solliciter un QR pour une rencontre publiée et encore ouverte.')
  purpose = purpose.trim()
  requireThat(purpose.length > 0 && purpose.length <= 2000, 'aura_projet', 'Décrivez le projet en 2 000 caractères maximum.')
  requireThat(!(await one(db, `SELECT 1 FROM aura_meeting_seals
    WHERE event=$1 AND issued_revision=$2 AND approval IS NOT NULL AND NOT revoked`, [event, view.e.revision])),
    'aura_sceau', 'Cette rencontre dispose déjà d’un QR actif.')
  const added = await one(db, `INSERT INTO aura_meeting_requests_v51(event,revision,requester,purpose)
    VALUES($1,$2,$3,$4) ON CONFLICT(event,revision) WHERE approved_at IS NULL DO NOTHING RETURNING id`,
    [event, view.e.revision, actor.id, purpose])
  if (added) {
    await audit(db, actor.id, 'aura-sceau-demandé', event, added.id)
    await db.query(`INSERT INTO notifications(account,body)
      SELECT a.id,'Une demande de QR de présence attend dans la Régie des rencontres.'
      FROM accounts a JOIN mandates m ON m.account=a.id AND m.role='régie' AND m.scope=''
      WHERE a.verified AND NOT a.suspended`)
  }
}

export async function meetingSealQueue(db: Db, actor: Actor) {
  await permit(db, actor, 'régie')
  const rules = await meetingRules(db)
  if (!rules) return []
  return rows(db, `SELECT q.id,q.event,q.purpose,q.requested_at,r.title,a.alias,
      coalesce(CASE WHEN EXISTS (SELECT 1 FROM aura_meeting_claims c WHERE c.event=q.event AND c.revision=q.revision)
    THEN s.reward END,$1::integer) AS proposed_reward,
      EXISTS (SELECT FROM rp_event_editions_v51 v WHERE v.event=e.event AND v.state='published'
        AND v.content->>'kit'='true' AND v.kit_approved_at IS NULL) AS kit_pending
    FROM aura_meeting_requests_v51 q JOIN gn_events e ON e.event=q.event AND e.revision=q.revision
    JOIN social_receptions r ON r.id=q.event AND r.host=q.requester JOIN accounts a ON a.id=q.requester
    LEFT JOIN aura_meeting_seals s ON s.event=q.event AND s.issued_revision=q.revision
    WHERE q.approved_at IS NULL AND e.state='publié' AND e.ends_at>statement_timestamp() AND NOT r.cancelled
    ORDER BY q.requested_at,q.id`, [meetingAttendanceAura])
}

export async function issueMeetingSeal(db: Db, actor: Actor, event: string, request: string, reward: number) {
  await permit(db, actor, 'régie')
  const rules = await meetingRules(db)
  requireThat(rules, 'aura_rencontre_inactive', 'La résonance des rencontres est désactivée.')
  requireThat(Number.isSafeInteger(reward) && reward >= 1 && reward <= 100, 'aura_montant', 'Montant de présence invalide.')
  const pending = await one(db, `SELECT q.requester,q.revision,q.approved_at
    FROM aura_meeting_requests_v51 q JOIN gn_events e ON e.event=q.event AND e.revision=q.revision
    JOIN social_receptions r ON r.id=q.event AND r.host=q.requester
    WHERE q.id=$1 AND q.event=$2 AND e.state='publié' AND e.ends_at>statement_timestamp()
    AND NOT EXISTS (SELECT FROM rp_event_editions_v51 v WHERE v.event=e.event AND v.state='published'
      AND v.content->>'kit'='true' AND v.kit_approved_at IS NULL)
    AND NOT r.cancelled FOR UPDATE OF q`, [request, event])
  requireThat(pending && !pending.approved_at, 'aura_demande', 'Cette demande n’est plus en attente pour la version actuelle de la rencontre.')
  const current = await one(db, 'SELECT reward,minimum,maximum_per_cycle,rule_version,issued_revision FROM aura_meeting_seals WHERE event=$1', [event])
  const hasClaims = current?.issued_revision === pending.revision && await one(db,
    'SELECT 1 FROM aura_meeting_claims WHERE event=$1 AND revision=$2 LIMIT 1', [event, pending.revision])
  requireThat(reward === (hasClaims ? current!.reward : meetingAttendanceAura), 'aura_montant', hasClaims ? 'Des présences ont déjà été enregistrées. Rééditez le QR avec le même montant.' : 'La prime de présence est fixée à 5 points d’Aura.')
  const terms = hasClaims ? current! : rules
  const token = randomBytes(24).toString('base64url')
  await db.query(`INSERT INTO aura_meeting_seals(event,token,issued_by,reward,minimum,maximum_per_cycle,rule_version,issued_revision,approval)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(event) DO UPDATE SET
    token=EXCLUDED.token,issued_by=EXCLUDED.issued_by,issued_at=now(),revoked=false,revoked_at=NULL,
    issued_revision=EXCLUDED.issued_revision,
    reward=EXCLUDED.reward,minimum=EXCLUDED.minimum,
    maximum_per_cycle=EXCLUDED.maximum_per_cycle,rule_version=EXCLUDED.rule_version,approval=EXCLUDED.approval`,
    [event, token, actor.id, reward, terms.minimum, terms.maximum_per_cycle, terms.rule_version ?? rules.version, pending.revision, request])
  await db.query('UPDATE aura_meeting_requests_v51 SET approved_at=now(),approved_by=$2 WHERE id=$1', [request, actor.id])
  await audit(db, actor.id, 'aura-sceau-émis', event, request + ' · ' + reward + ' points par présence')
  await notify(db, pending.requester, 'La Régie a préparé ton QR de présence. Il est disponible sur la page de ta rencontre.')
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

const mayClaim = (view: EventView) => view.host || view.admitted ||
  (view.e.managed_rp && view.e.audience==='ouverte')

export async function meetingSealPreview(db: Db, actor: Actor, token: string) {
  if (!await meetingRules(db)) return null
  const seal = await sealRecord(db, token)
  if (!seal) return null
  const person = await activeGuest(db, actor)
  const view = await eventAccess(db, person, seal.event)
  if (!view || !mayClaim(view)) return null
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
  requireThat(view && mayClaim(view) && view.live && view.e.begun && view.e.current,
    'aura_présence', 'La présence n’est pas ouverte pour ce personnage et cette rencontre.')
  const cycle = await latestCycle(db)
  requireThat(cycle?.trading, 'aura_cycle', 'Aucun cycle ne reçoit de présences pour le moment.')
  return recordMeetingClaim(db, actor, person.person, seal, cycle.number)
}

export async function attestMeetingPresence(db: Db, actor: Actor, event: string, person: string, reason: string) {
  await permit(db, actor, 'régie')
  requireThat(await meetingRules(db), 'aura_rencontre_inactive', 'La résonance des rencontres est désactivée.')
  const cycle = await latestCycle(db)
  requireThat(cycle?.trading, 'aura_cycle', 'Le cycle de la rencontre doit encore recevoir les présences.')
  const seal = await one(db,`SELECT s.* FROM aura_meeting_seals s
    JOIN gn_events e ON e.event=s.event JOIN social_receptions r ON r.id=e.event
    WHERE s.event=$1 AND s.approval IS NOT NULL AND NOT s.revoked AND NOT r.cancelled
      AND ((e.state='publié' AND s.issued_revision=e.revision) OR
        (e.state='clos' AND s.issued_revision=e.revision-1))
      AND r.starts_at<=now() AND r.starts_at>=$2 AND r.starts_at<$3`,[event,cycle.starts,cycle.ends])
  requireThat(seal,'aura_sceau','Choisissez une rencontre de ce cycle avec un sceau approuvé.')
  const recipient = await one(db,`SELECT p.account FROM people p JOIN rp_adult_attestations_v51 age ON age.account=p.account
    LEFT JOIN aura_wallets w ON w.person=p.id WHERE p.id=$1 AND p.state='actif' AND w.closed_at IS NULL`,[person])
  requireThat(recipient,'aura_personnage','Ce personnage ne peut pas recevoir d’Aura.')
  requireThat(await accountLegalStatus(db,recipient.account)==='admis','majorité','Le compte du personnage doit être admissible au jeu en ligne.')
  const guest = await activeGuest(db,{id:recipient.account,elevated:false})
  const view = await eventAccess(db,guest,event)
  requireThat(view && mayClaim(view),'aura_présence','Ce personnage ne peut pas déclarer une présence pour cette rencontre.')
  return recordMeetingClaim(db,actor,person,seal,cycle.number,reason)
}

async function recordMeetingClaim(db:Db, actor:Actor, person:string, seal:Record<string,any>, cycle:number, reason?:string) {
  const prior = await one(db, `SELECT cycle,state FROM aura_meeting_claims
    WHERE event=$1 AND person=$2 AND revision=$3`, [seal.event, person, seal.issued_revision])
  if (!prior) {
    await db.query(`INSERT INTO aura_meeting_claims(event,person,cycle,rule_version,revision)
      VALUES($1,$2,$3,$4,$5)`, [seal.event, person, cycle, seal.rule_version, seal.issued_revision])
    await audit(db, actor.id, reason ? 'aura-présence-régie' : 'aura-présence-provisoire', seal.event,
      reason ? person+' · '+reason : '')
  }
  const validCycle = prior?.cycle ?? cycle
  if (validCycle !== cycle) return prior?.state ?? 'provisional'
  const participants = await rows(db, `SELECT c.person,c.state,d.person IS NOT NULL AS deceased,
      (p.state='actif' AND a.verified AND NOT a.suspended AND w.closed_at IS NULL) AS eligible
    FROM aura_meeting_claims c JOIN people p ON p.id=c.person LEFT JOIN accounts a ON a.id=p.account
    LEFT JOIN aura_wallets w ON w.person=c.person LEFT JOIN aura_death_recognitions d ON d.person=c.person
    WHERE c.event=$1 AND c.cycle=$2 AND c.revision=$3 ORDER BY c.claimed_at,c.person`,
    [seal.event, cycle, seal.issued_revision])
  if (participants.length < seal.minimum) return prior?.state ?? 'provisional'
  for (const claim of participants) {
    if (claim.state !== 'provisional') continue
    if (claim.deceased) {
      await db.query("UPDATE aura_meeting_claims SET state='forfeited' WHERE event=$1 AND person=$2 AND revision=$3",
        [seal.event, claim.person, seal.issued_revision])
      continue
    }
    if (!claim.eligible || !await personMayReceiveAura(db,claim.person)) continue
    const awarded = await one(db, `SELECT count(*)::int count FROM aura_meeting_claims
      WHERE person=$1 AND cycle=$2 AND state='rewarded'`, [claim.person, cycle])
    const alreadyEvent = await one(db, `SELECT 1 FROM aura_meeting_claims
      WHERE event=$1 AND person=$2 AND state='rewarded'`, [seal.event, claim.person])
    if (awarded!.count >= seal.maximum_per_cycle || alreadyEvent) {
      await db.query("UPDATE aura_meeting_claims SET state='capped' WHERE event=$1 AND person=$2 AND revision=$3",
        [seal.event, claim.person, seal.issued_revision])
      continue
    }
    await awardAura(db, claim.person, seal.reward, `meeting/${seal.event}/${claim.person}`,
      'Rencontre attestée', cycle)
    await db.query(`UPDATE aura_meeting_claims SET state='rewarded',rewarded_at=now()
      WHERE event=$1 AND person=$2 AND revision=$3`, [seal.event, claim.person, seal.issued_revision])
  }
  return (await one(db,'SELECT state FROM aura_meeting_claims WHERE event=$1 AND person=$2 AND revision=$3',
    [seal.event, person, seal.issued_revision]))!.state as string
}
