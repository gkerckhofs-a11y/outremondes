import { prepareSynodBudget } from './souffle-treasuries'
import { bishopDioceses, diocesanBishop, diocesanElectors } from './souffle-synods'
import { requireSouffleVacancy } from './souffle-acts'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { auraBalance, auraEnabled } from './aura'
import { personalAccount, post } from './economy-ledger'
import { uuid, type Professional } from './professional'
import { eligibleSouffleOffice, isSouffleElection, souffleElectionOffice, souffleEnabled, souffleTraditions } from './souffle-offices'

export const soufflePollKinds = {
  synode: 'Synode diocésain', ordinaire: 'Concile ordinaire', doctrine: 'Décision doctrinale',
  conclave: 'Conclave', direction: 'Élection de la direction', 'trois-voix': 'Conseil des Trois Voix',
} as const
const traditions = Object.keys(souffleTraditions)
type PollKind = keyof typeof soufflePollKinds

const electiveOffices = `SELECT o.id,o.holder,o.tradition,o.role,p.name FROM souffle_offices_v51 o
  JOIN pro_players p ON p.id=o.holder AND p.profession='DESSERVANT'
  WHERE o.state='active' AND (o.tradition='naera' AND o.role IN ('évêque','cardinal')
    OR o.tradition='eren' AND o.role IN ('guide','délégué')
    OR o.tradition='ilyr' AND o.role IN ('maître du seuil','délégué'))`

export async function souffleElectors(db: Db) {
  return rows(db, electiveOffices + ' ORDER BY o.tradition,p.name,o.id')
}

export async function soufflePollStaff(db: Db, actor: Actor, fields: Fields, bishop?: Professional) {
  if (bishop) {
    requireThat(bishop.profession==='DESSERVANT' && ['souffle-préparer-scrutin','souffle-ouvrir-scrutin','souffle-clore-scrutin'].includes(fields.operation),
      'souffle_synode','Ce pouvoir est réservé à l’évêque diocésain.')
  } else await permit(db, actor, 'régie')
  requireThat(await souffleEnabled(db) && await auraEnabled(db), 'souffle_fermé', 'Les scrutins du Souffle sont fermés.')
  const id = uuid(fields.id)
  if (fields.operation === 'souffle-préparer-scrutin') {
    const kind = bishop ? 'synode' : fields.type_scrutin
    requireThat(kind!=='synode' || bishop,'souffle_synode','Un synode est préparé par l’évêque du diocèse.')
    const diocese = bishop ? (await bishopDioceses(db,bishop.id)).find(office=>office.id===fields.diocèse)?.place : null
    requireThat(!bishop || diocese,'souffle_synode','Choisissez l’un de vos diocèses.')
    const tradition = kind === 'trois-voix' ? null : ['conclave','synode'].includes(kind) ? 'naera' : fields.tradition
    requireThat(Object.hasOwn(soufflePollKinds, kind) && (tradition===null || traditions.includes(tradition)) &&
      (kind!=='direction' || tradition==='eren' || tradition==='ilyr'),
      'souffle_scrutin', 'Choisissez une institution du Souffle.')
    const vacancy = isSouffleElection(kind) ? field(fields,'vacance',400) : null
    if (isSouffleElection(kind)) {
      await requireSouffleVacancy(db,tradition as 'naera'|'eren'|'ilyr')
      requireThat(!await one(db, `SELECT 1 FROM souffle_polls_v51 p WHERE kind=$1 AND tradition=$2
        AND (closed_at IS NULL OR (result->>'elected' IS NULL
          AND NOT EXISTS(SELECT 1 FROM souffle_polls_v51 next WHERE next.previous_round=p.id)))`,[kind,tradition]),
        'souffle_tour','Poursuivez le conclave déjà engagé.')
    }
    await db.query(`INSERT INTO souffle_polls_v51(id,kind,tradition,title,text_version,prepared_by,vacancy_source,diocese)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id,kind,tradition,field(fields,'titre',150),field(fields,'texte',4000),actor.id,vacancy,diocese??null])
    if (bishop && diocese) await prepareSynodBudget(db,bishop,fields,id,diocese)
  } else {
    const poll = await one(db, 'SELECT *,closes_at<=statement_timestamp() AS elapsed FROM souffle_polls_v51 WHERE id=$1 FOR UPDATE', [id])
    requireThat(poll && !poll.closed_at, 'souffle_scrutin', 'Ce scrutin est indisponible.')
    if (bishop || (poll.kind==='synode' && fields.operation==='souffle-ouvrir-scrutin')) {
      requireThat(poll.kind==='synode' && bishop && await diocesanBishop(db,bishop.id,poll.diocese),
        'souffle_synode','Seul l’évêque de ce diocèse peut conduire ce synode.')
    }
    if (fields.operation === 'souffle-ouvrir-scrutin') {
      const hours = Number(fields.heures)
      requireThat(!poll.opened_at && Number.isInteger(hours) && hours>=1 && hours<=336, 'souffle_scrutin',
        'Choisissez une durée de 1 à 336 heures pour un scrutin préparé.')
      const offices = poll.kind==='synode' ? await diocesanElectors(db,poll.diocese) : await souffleElectors(db)
      let electorate = offices.filter(office => office.tradition===poll.tradition && (!isSouffleElection(poll.kind) || office.role===souffleElectionOffice(poll.tradition)))
      if (poll.kind === 'trois-voix') {
        electorate = traditions.map(tradition => {
          const office = offices.find(candidate =>
            candidate.tradition===tradition && candidate.id===fields['siège_'+tradition] &&
            (tradition==='naera' || candidate.role==='délégué'))
          requireThat(office, 'souffle_collège', 'Choisissez un représentant habilité de chaque tradition.')
          return office
        })
      }
      const voters = [...new Map(electorate.map(office => [office.holder,office])).values()]
      requireThat(voters.length>0, 'souffle_collège', 'Le collège doit compter au moins un électeur.')
      if (isSouffleElection(poll.kind)) {
        await requireSouffleVacancy(db,poll.tradition)
        requireThat(!await one(db, "SELECT 1 FROM souffle_polls_v51 WHERE kind=$1 AND tradition=$2 AND opened_at IS NOT NULL AND closed_at IS NULL",[poll.kind,poll.tradition]),
          'souffle_scrutin', 'Clôturez le tour en cours de cette élection.')
        await db.query('DELETE FROM souffle_candidates_v51 WHERE poll=$1 AND NOT(person=ANY($2::uuid[]))', [id,voters.map(v=>v.holder)])
        requireThat(await one(db,'SELECT 1 FROM souffle_candidates_v51 WHERE poll=$1',[id]),
          'souffle_candidat', 'Au moins un membre du collège doit avoir consenti à sa candidature.')
      }
      for (const voter of voters) await db.query('INSERT INTO souffle_voters_v51(poll,person,office,tradition) VALUES($1,$2,$3,$4)',
        [id,voter.holder,voter.id,voter.tradition])
      await db.query("UPDATE souffle_polls_v51 SET opened_at=statement_timestamp(),closes_at=statement_timestamp()+$2*interval '1 hour' WHERE id=$1",[id,hours])
    } else {
      requireThat(fields.operation==='souffle-clore-scrutin' && poll.elapsed, 'souffle_scrutin', 'Attendez la clôture du vote.')
      const totals = await rows(db, `SELECT choice,sum(amount)::text AS weight FROM souffle_vote_stakes_v51
        WHERE poll=$1 GROUP BY choice`,[id])
      const count = await one(db,`SELECT (SELECT count(*)::int FROM souffle_voters_v51 WHERE poll=$1) AS seats,
        count(DISTINCT person)::int AS turnout FROM souffle_vote_stakes_v51 WHERE poll=$1`,[id])
      const assents = await rows(db,'SELECT tradition FROM souffle_assents_v51 WHERE poll=$1',[id])
      const result = tallySouffle(poll.kind, count!.seats, count!.turnout,
        totals.map(row => ({ choice: row.choice, weight: BigInt(row.weight) })), assents.map(row=>row.tradition))
      await db.query('UPDATE souffle_polls_v51 SET closed_at=now(),result=$2 WHERE id=$1',[id,JSON.stringify(result)])
    }
  }
  await audit(db,actor.id,fields.operation,id)
}

export function tallySouffle(kind: PollKind, seats: number, turnout: number,
  votes: {choice: string; weight: bigint}[], assents: string[]) {
  const qualified = kind==='conclave' || kind==='doctrine'
  const quorum = seats>0 && (qualified ? 3*turnout>=2*seats : 2*turnout>=seats)
  const total = votes.reduce((sum,vote)=>sum+vote.weight,0n)
  const choice = votes.find(vote => vote.choice!=='abstention' && (isSouffleElection(kind) || vote.choice==='pour') &&
    (qualified ? 3n*vote.weight>=2n*total : 2n*vote.weight>total))?.choice
  const agreement = kind!=='trois-voix' || traditions.every(tradition=>assents.includes(tradition))
  return {quorum, agreement, adopted:quorum && total>0n && Boolean(choice) && agreement,
    elected:isSouffleElection(kind) && quorum && total>0n ? choice??null : null}
}

export async function soufflePollAction(db: Db, actor: Actor, person: Professional, fields: Fields) {
  requireThat(await souffleEnabled(db) && await auraEnabled(db), 'souffle_fermé', 'Les scrutins du Souffle sont fermés.')
  const id = uuid(fields.id)
  const poll = await one(db,'SELECT *,closes_at>statement_timestamp() AS accepting FROM souffle_polls_v51 WHERE id=$1 FOR UPDATE',[id])
  requireThat(poll && !poll.closed_at && person.profession==='DESSERVANT', 'souffle_scrutin', 'Ce scrutin est indisponible.')
  if (fields.operation==='souffle-candidature') {
    requireThat(isSouffleElection(poll.kind) && !poll.opened_at && ['oui','non'].includes(fields.accord) &&
      await eligibleSouffleOffice(db,person.id,poll.tradition,souffleElectionOffice(poll.tradition)),
      'souffle_candidat', 'Seul un membre habilité du collège peut consentir à une candidature avant le tour.')
    if (fields.accord==='oui') await db.query('INSERT INTO souffle_candidates_v51(poll,person,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,person.id,person.name])
    else await db.query('DELETE FROM souffle_candidates_v51 WHERE poll=$1 AND person=$2',[id,person.id])
    await audit(db,actor.id,fields.operation,id)
    return
  }
  const voter = await one(db,`SELECT v.tradition FROM souffle_voters_v51 v JOIN souffle_offices_v51 o ON o.id=v.office AND o.state='active'
    WHERE v.poll=$1 AND v.person=$2`,[id,person.id])
  requireThat(voter && poll.accepting,'souffle_collège','Ce scrutin ne reçoit plus votre vote.')
  if (fields.operation==='souffle-assentiment') {
    requireThat(poll.kind==='trois-voix' && fields.accord==='oui','souffle_accord','Confirmez l’accord explicite de votre tradition.')
    await db.query('INSERT INTO souffle_assents_v51(poll,tradition,person) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,voter.tradition,person.id])
  } else {
    const reference = uuid(fields.mise)
    const choice = fields.choix
    const amount = Number(fields.quantite)
    requireThat(/^\d+$/.test(fields.quantite) && Number.isSafeInteger(amount) && amount<=1_000_000 &&
      (choice==='abstention' ? amount===0 : amount>0), 'aura_mise', 'Saisissez une mise entière positive, ou zéro pour l’abstention.')
    const valid = choice==='abstention' || (isSouffleElection(poll.kind) ?
      Boolean(await one(db,'SELECT 1 FROM souffle_candidates_v51 WHERE poll=$1 AND person::text=$2',[id,choice])) :
      ['pour','contre'].includes(choice))
    requireThat(valid,'souffle_scrutin','Choisissez une option du scrutin.')
    const prior = await one(db, 'SELECT * FROM souffle_vote_stakes_v51 WHERE id=$1', [reference])
    if (prior) {
      requireThat(prior.poll===id && prior.person===person.id && prior.choice===choice && prior.amount===amount,
        'aura_référence','Cette référence appartient à une autre mise.')
      return
    }
    const ballot = await one(db,'SELECT choice FROM souffle_vote_stakes_v51 WHERE poll=$1 AND person=$2 AND amount>0 LIMIT 1',[id,person.id])
    requireThat(!ballot || ballot.choice===choice,'aura_option','Le choix est définitif après la première mise.')
    if (amount>0) {
      const balance = await auraBalance(db,actor,person.id)
      requireThat(balance && balance.available>=amount,'aura_insuffisante','Aura disponible insuffisante.')
      await post(db,{id:'aura/souffle/'+reference,cycle:null,kind:'aura-vote',label:'Mise au scrutin',actor:actor.id,
        detail:{poll:id,person:person.id,units:amount}},[{asset:'I',units:amount,from:personalAccount(person.id),to:'puits:aura-scrutin'}])
    }
    await db.query('INSERT INTO souffle_vote_stakes_v51(id,poll,person,choice,amount) VALUES($1,$2,$3,$4,$5)',[reference,id,person.id,choice,amount])
  }
  await audit(db,actor.id,fields.operation,id)
}
