import { recordOfficialDuty } from './official-duty'
import { diocesanBishop } from './souffle-synods'
import { auraEnabled } from './aura'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { profile, uuid, type Professional } from './professional'
import { closeExpiredSouffleOffices, eligibleSouffleOffice, isSouffleElection, souffleEnabled, souffleLeaders } from './souffle-offices'

export async function activePontiff(db: Db, person: string) {
  const active = await profile(db,person)
  return active?.profession==='DESSERVANT' && await eligibleSouffleOffice(db,person,'naera','grand pontife') || undefined
}

export async function soufflePromulgationRights(db: Db, person: Professional) {
  const directions: string[] = []
  if (person.profession==='DESSERVANT') {
    for (const [tradition,role] of Object.entries(souffleLeaders)) {
      if (await eligibleSouffleOffice(db,person.id,tradition,role)) directions.push(tradition)
    }
  }
  const acting = person.profession==='DESSERVANT' &&
    await eligibleSouffleOffice(db,person.id,'naera','doyen') &&
    await eligibleSouffleOffice(db,person.id,'naera','cardinal') &&
    !await one(db,`SELECT 1 FROM souffle_offices_v51 o WHERE o.role='grand pontife' AND o.state='active'
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=o.holder)`)
  return {directions, acting:Boolean(acting)}
}

export async function requireSouffleVacancy(db: Db, tradition: keyof typeof souffleLeaders) {
  await closeExpiredSouffleOffices(db)
  requireThat(!await one(db, "SELECT 1 FROM souffle_offices_v51 WHERE role=$1 AND state IN ('proposée','active')",[souffleLeaders[tradition]]),
    'souffle_vacance','Le siège de direction est pourvu ou une installation attend l’accord de l’élu.')
  requireThat(!await one(db, `SELECT 1 FROM souffle_polls_v51 p WHERE kind IN ('conclave','direction') AND tradition=$1
    AND p.result->>'elected' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM souffle_offices_v51 o WHERE o.election=p.id)`,[tradition]),
    'souffle_vacance','Consignez l’installation issue de la dernière élection avant d’en ouvrir une autre.')
}

export async function prepareNextConclaveRound(db: Db, actor: Actor, fields: Fields) {
  const previous = await one(db, 'SELECT * FROM souffle_polls_v51 WHERE id=$1 FOR UPDATE', [uuid(fields.id)])
  requireThat(previous && isSouffleElection(previous.kind) && previous.closed_at && !previous.result?.elected,
    'souffle_tour','Seul un tour clos sans élu peut donner lieu à un nouveau tour.')
  await requireSouffleVacancy(db,previous.tradition)
  requireThat(!await one(db, 'SELECT 1 FROM souffle_polls_v51 WHERE previous_round=$1',[previous.id]),
    'souffle_tour','Le tour suivant existe déjà.')
  requireThat(!await one(db, "SELECT 1 FROM souffle_polls_v51 WHERE kind=$1 AND tradition=$2 AND closed_at IS NULL",[previous.kind,previous.tradition]),
    'souffle_tour','Un tour est déjà préparé ou ouvert.')
  const round = uuid(fields.tour)
  await db.query(`INSERT INTO souffle_polls_v51(id,kind,tradition,title,text_version,prepared_by,previous_round,vacancy_source)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [round,previous.kind,previous.tradition,previous.title,previous.text_version,actor.id,previous.id,previous.vacancy_source])
  await audit(db,actor.id,fields.operation,round,previous.id)
}

export async function souffleActStaff(db: Db, actor: Actor, fields: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await souffleEnabled(db) && await auraEnabled(db), 'souffle_fermé', 'Les actes du Souffle sont fermés.')
  const id = uuid(fields.id)
  if (fields.operation==='souffle-tour-suivant') return prepareNextConclaveRound(db,actor,fields)
  if (fields.operation==='souffle-promulguer-acte') return promulgateSouffleAct(db,actor,fields,null)
  const result = await one(db, `SELECT result,tradition FROM souffle_polls_v51
    WHERE id=$1 AND kind IN ('conclave','direction') AND closed_at IS NOT NULL FOR UPDATE`, [id])
  const elected = result?.result.elected
  requireThat(elected, 'souffle_élection','Ce tour ne désigne aucun élu.')
  const source = field(fields,'acte',400)
  const tradition = result!.tradition as keyof typeof souffleLeaders
  const role = souffleLeaders[tradition]
  const seat = tradition==='naera' ? 'Astréa' : 'Siège de direction'
  const eligible = await profile(db,elected)
  if (fields.operation==='souffle-clore-installation') {
    requireThat(eligible?.profession!=='DESSERVANT','souffle_élection','L’élu est en mesure de recevoir une proposition.')
    const closed = await one(db,`INSERT INTO souffle_offices_v51(tradition,role,place,holder,source,proposed_by,election,state,ended_at,end_reason)
      VALUES($5,$6,$7,$1,$2,$3,$4,'terminée',now(),$2) ON CONFLICT DO NOTHING RETURNING id`,
      [elected,source,actor.id,id,tradition,role,seat])
    requireThat(closed,'souffle_élection','Cette élection a déjà été traitée.')
    await audit(db,actor.id,fields.operation,id)
    return
  }
  requireThat(fields.operation==='souffle-installer-élu','souffle_élection','Acte d’installation inconnu.')
  requireThat(eligible?.profession==='DESSERVANT','souffle_élection','L’élu doit être disponible pour recevoir la proposition.')
  const offer = await one(db,`INSERT INTO souffle_offices_v51(tradition,role,place,holder,source,proposed_by,election)
    VALUES($5,$6,$7,$1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,
    [elected,source,actor.id,id,tradition,role,seat])
  requireThat(offer,'souffle_élection','Cette élection a déjà été traitée ou le siège est pourvu.')
  await notify(db,eligible.account,'Le résultat de l’élection vous ouvre une proposition d’installation à la direction de votre institution.')
  await audit(db,actor.id,fields.operation,id)
}

export async function promulgateSouffleAct(db: Db, actor: Actor, fields: Fields, person: Professional | null) {
  requireThat(await souffleEnabled(db) && await auraEnabled(db), 'souffle_fermé', 'Les actes du Souffle sont fermés.')
  const id = uuid(fields.id)
  const poll = await one(db,`SELECT * FROM souffle_polls_v51 WHERE id=$1 AND closed_at IS NOT NULL
    AND kind NOT IN ('conclave','direction') FOR UPDATE`,[id])
  requireThat(poll?.result.adopted,'souffle_acte','Seul un texte régulièrement adopté peut être promulgué.')
  let leadership = false
  if (poll.kind==='synode') {
    requireThat(person?.profession==='DESSERVANT' && await diocesanBishop(db,person.id,poll.diocese),
      'souffle_acte','L’évêque du diocèse promulgue la décision du synode.')
  } else if (poll.kind==='trois-voix') {
    requireThat(!person,'souffle_acte','La Régie consigne l’accord commun signé des trois traditions.')
    await permit(db,actor,'régie')
  } else {
    requireThat(person,'souffle_acte','Le titulaire habilité promulgue le texte adopté.')
    const rights = await soufflePromulgationRights(db,person)
    leadership = rights.directions.includes(poll.tradition)
    requireThat(rights.directions.includes(poll.tradition) || (rights.acting && poll.tradition==='naera' && poll.kind==='ordinaire'),
      'souffle_acte','Cette décision relève de la direction de l’institution.')
  }
  const act = await one(db,`INSERT INTO souffle_acts_v51(poll,title,text_version,source,promulgated_by)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING poll`,
    [id,poll.title,poll.text_version,field(fields,'acte',400),actor.id])
  requireThat(act,'souffle_acte','Ce texte a déjà été promulgué.')
  await audit(db,actor.id,'souffle-acte-promulgué',id)
  if (person) await recordOfficialDuty(db,person.id,leadership,'promulgation du Souffle',id)
}

export async function soufflePublishedActs(db: Db, person?: string) {
  if (!await souffleEnabled(db)) return []
  return rows(db,`SELECT a.poll,a.title,a.text_version,a.promulgated_at,p.kind,p.tradition,p.diocese FROM souffle_acts_v51 a
    JOIN souffle_polls_v51 p ON p.id=a.poll
    WHERE p.kind<>'synode' OR EXISTS(SELECT 1 FROM souffle_offices_v51 o
      WHERE o.holder=$1 AND o.state='active' AND o.tradition='naera'
        AND o.role IN ('évêque','desservant') AND lower(o.place)=lower(p.diocese))
    ORDER BY a.promulgated_at DESC,a.poll`,[person??null])
}
