import { audit, one, permit, requireThat, rows, type Actor, type Db } from './db'
import { auraBalance, auraEnabled, ownAura } from './aura'
import { activeMember, personalAccount, post } from './economy-ledger'

export type PollParameters = { quorumNumerator:number; quorumDenominator:number;
  majorityNumerator:number; majorityDenominator:number; strictMajority:boolean; showTotals:boolean; ruleVersion:string }

// Approved for House councils and the two Chambers on 8 December 2026. Each Chamber
// retains its own poll and ratification; no existing poll is converted automatically.
export const APPROVED_COUNCIL_AURA_RULES: PollParameters = Object.freeze({
  quorumNumerator:1, quorumDenominator:2, majorityNumerator:1, majorityDenominator:2,
  strictMajority:true, showTotals:false, ruleVersion:'V5.1-valide-2026-12-08',
})

export async function configureApprovedCouncilAuraPoll(db: Db, actor: Actor, poll: string) {
  const scope=await one(db,`SELECT p.constituency,t.kind FROM political_polls p
    JOIN political_texts t ON t.id=p.document WHERE p.id=$1`,[poll])
  requireThat(scope && (scope.kind==='loi' && ['lords','guildes'].includes(scope.constituency) ||
    ['alliance','serment'].includes(scope.kind) && Boolean(await one(db,
      'SELECT 1 FROM houses WHERE id=$1',[scope.constituency]))),
    'aura_instance','Ce barème est réservé aux Conseils de Maison et aux deux Chambres.')
  return configureAuraPoll(db,actor,poll,APPROVED_COUNCIL_AURA_RULES)
}

export async function configureImperialAuraPoll(db: Db, actor: Actor, poll: string) {
  await permit(db,actor,'souverain')
  const nomination = await one(db,`SELECT 1 FROM political_polls p JOIN political_texts t ON t.id=p.document
    JOIN imperial_appointments a ON a.document=t.id
    WHERE p.id=$1 AND p.constituency IN ('lords','guildes') AND t.kind='nomination' AND t.state='vote'
      AND t.author=$2 AND a.state='acceptée' AND a.office IN ('chancelier','argentier')`,[poll,actor.id])
  requireThat(nomination,'aura_instance','Scrutin de nomination indisponible.')
  return setAuraPollPolicy(db,actor,poll,APPROVED_COUNCIL_AURA_RULES)
}

// For an explicitly homologated poll only. Existing fixed ballots cannot be converted in place.
export async function configureAuraPoll(db: Db, actor: Actor, poll: string, rules: PollParameters) {
  await permit(db,actor,'régie')
  await setAuraPollPolicy(db,actor,poll,rules)
}

async function setAuraPollPolicy(db: Db, actor: Actor, poll: string, rules: PollParameters) {
  requireThat(await auraEnabled(db),'aura_scrutin_inactif','L’Aura n’est pas ouverte.')
  requireThat(Number.isInteger(rules.quorumNumerator) && Number.isInteger(rules.quorumDenominator) &&
    rules.quorumDenominator>=1 && rules.quorumDenominator<=100 && rules.quorumNumerator>=0 && rules.quorumNumerator<=rules.quorumDenominator &&
    Number.isInteger(rules.majorityNumerator) && Number.isInteger(rules.majorityDenominator) &&
    rules.majorityDenominator>=1 && rules.majorityDenominator<=100 && rules.majorityNumerator*2>=rules.majorityDenominator &&
    rules.majorityNumerator<=rules.majorityDenominator && /^[\w.-]{1,60}$/.test(rules.ruleVersion),
    'aura_politique','Les paramètres du scrutin sont incorrects.')
  const p = await one(db,`SELECT 1 FROM political_polls p WHERE p.id=$1 AND p.result IS NULL AND
    p.closes_at>statement_timestamp() AND NOT EXISTS(SELECT 1 FROM political_voters v
      WHERE v.poll=p.id AND v.ballot IS NOT NULL)`,[poll])
  requireThat(p,'aura_scrutin','Ce scrutin a déjà des bulletins ou n’est plus ouvert.')
  const old=await one(db,'SELECT * FROM aura_poll_policies WHERE poll=$1',[poll])
  requireThat(!old || old.quorum_numerator===rules.quorumNumerator &&
    old.quorum_denominator===rules.quorumDenominator &&
    old.majority_numerator===rules.majorityNumerator &&
    old.majority_denominator===rules.majorityDenominator &&
    old.strict_majority===rules.strictMajority && old.show_totals===rules.showTotals &&
    old.rule_version===rules.ruleVersion,
    'aura_politique','La politique de ce scrutin est déjà figée.')
  if(old)return
  await db.query(`INSERT INTO aura_poll_policies(poll,quorum_numerator,quorum_denominator,
    majority_numerator,majority_denominator,strict_majority,show_totals,rule_version)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[poll,rules.quorumNumerator,rules.quorumDenominator,
    rules.majorityNumerator,rules.majorityDenominator,rules.strictMajority,rules.showTotals,rules.ruleVersion])
  await audit(db,actor.id,'aura-politique-scrutin',poll,rules.ruleVersion)
}

export async function auraPollPolicy(db: Db, poll: string) {
  return one(db, 'SELECT * FROM aura_poll_policies WHERE poll=$1', [poll])
}

export async function ownAuraBallot(db: Db, actor: Actor, poll: string) {
  if (!await auraPollPolicy(db,poll)) return null
  return one(db, `SELECT choice,units,created_at,updated_at FROM aura_ballots
    WHERE poll=$1 AND account=$2`, [poll,actor.id])
}

export async function ownAuraMises(db: Db, actor: Actor, poll: string) {
  if (!await auraPollPolicy(db,poll)) return []
  return rows(db, `SELECT m.choice,m.amount,m.created_at FROM aura_ballot_mises m
    JOIN people p ON p.id=m.person AND p.account=$2 WHERE m.poll=$1
    ORDER BY m.created_at,m.reference`,[poll,actor.id])
}

export async function commitAuraBallot(db: Db, actor: Actor, poll: string, document: string,
  choice: 'pour' | 'contre' | 'abstention', units: number, reference: string) {
  const policy = await auraPollPolicy(db,poll)
  requireThat(policy, 'aura_scrutin_inactif', 'Ce scrutin ne reçoit pas de mises d’Aura.')
  requireThat(await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas ouverte.')
  requireThat(['pour','contre','abstention'].includes(choice) && Number.isSafeInteger(units) &&
    (choice==='abstention' ? units===0 : units>0 && units<=1_000_000),
    'aura_mise', 'Choisissez une option et une mise entière valide.')
  requireThat(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(reference),
    'aura_mise', 'La référence de mise est incorrecte.')
  const person = await activeMember(db,actor.id)
  requireThat(person, 'aura_électeur', 'Un personnage actif est nécessaire.')
  await ownAura(db,actor,person.id)
  const priorMise = await one(db, `SELECT poll,person,amount,choice FROM aura_ballot_mises
    WHERE reference=$1`, [reference])
  requireThat(!priorMise || priorMise.poll===poll && priorMise.person===person.id &&
    priorMise.amount===units && priorMise.choice===choice,
    'aura_référence', 'Cette référence appartient à une autre mise.')
  if (priorMise) return
  const right = await one(db, `SELECT p.id,t.kind,v.seat FROM political_polls p
    JOIN political_texts t ON t.id=p.document JOIN political_voters v ON v.poll=p.id AND v.account=$3
    WHERE p.id=$1 AND p.document=$2 AND p.result IS NULL AND p.closes_at>statement_timestamp()
    AND t.state IN ('vote','débat') AND
      ((t.kind IN ('alliance','serment') AND p.constituency=$4) OR
       (t.kind IN ('loi','nomination') AND EXISTS(SELECT 1 FROM political_seats s
        WHERE s.seat=v.seat AND s.chamber=p.constituency AND s.holder=v.account AND (s.chamber<>'lords' OR s.seat=$4))))`,
    [poll,document,actor.id,person.house])
  requireThat(right, 'aura_électeur', 'Vous ne disposez pas de voix dans ce scrutin ouvert.')
  const ballot = await one(db, 'SELECT choice,units FROM aura_ballots WHERE poll=$1 AND person=$2',
    [poll,person.id])
  requireThat(!ballot || ballot.units===0 && ballot.choice==='abstention' || ballot.choice===choice,
    'aura_option', 'Votre option est définitive après la première mise.')
  requireThat(!ballot || ballot.choice!=='abstention' || choice!=='abstention' || units===0,
    'aura_mise', 'Une abstention n’engage pas d’Aura.')
  if (units) {
    const balance = await auraBalance(db,actor,person.id)
    requireThat(balance && balance.available>=units,'aura_insuffisante','Aura disponible insuffisante.')
  }
  await db.query(`INSERT INTO aura_ballots(poll,person,account,choice,units)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(poll,person) DO UPDATE SET
    choice=EXCLUDED.choice,units=aura_ballots.units+EXCLUDED.units,updated_at=now()`,
    [poll,person.id,actor.id,choice,units])
  if (units) {
    await post(db, { id:'aura/vote/'+reference, cycle:null, kind:'aura-vote', label:'Mise au scrutin',
      actor:actor.id, detail:{ poll, person:person.id, units, rules:policy.rule_version } },
    [{asset:'I',units,from:personalAccount(person.id),to:'puits:aura-scrutin'}])
  }
  await db.query('INSERT INTO aura_ballot_mises(reference,poll,person,choice,amount) VALUES($1,$2,$3,$4,$5)',
    [reference,poll,person.id,choice,units])
  await audit(db,actor.id,choice==='abstention'?'aura-abstention':'aura-mise',poll,
    `référence ${reference} · ${units} I`)
}

export async function auraPollOutcome(db: Db, poll: string) {
  const policy = await auraPollPolicy(db,poll)
  requireThat(policy,'aura_scrutin_inactif','Ce scrutin ne dispose pas de politique d’Aura.')
  const count = await one(db,`SELECT (SELECT count(*)::int FROM political_voters WHERE poll=$1) registered,
    count(*)::int turnout,
    coalesce(sum(units) FILTER(WHERE choice='pour'),0)::bigint yes,
    coalesce(sum(units) FILTER(WHERE choice='contre'),0)::bigint no,
    count(*) FILTER(WHERE choice='pour')::int yes_people,
    count(*) FILTER(WHERE choice='contre')::int no_people
    FROM aura_ballots WHERE poll=$1`, [poll])
  const registered=Number(count!.registered), turnout=Number(count!.turnout)
  const yes=Number(count!.yes), no=Number(count!.no), total=yes+no
  const quorum=turnout*policy.quorum_denominator>=registered*policy.quorum_numerator && registered>0
  const comparison=yes*policy.majority_denominator-total*policy.majority_numerator
  const accepted=quorum && total>0 && (policy.strict_majority ? comparison>0 : comparison>=0)
  return { registered,turnout,yes,no,yesPeople:Number(count!.yes_people),noPeople:Number(count!.no_people),
    quorum,accepted,showTotals:Boolean(policy.show_totals),policy }
}
