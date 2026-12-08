import { auraEnabled } from './aura'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { profile, uuid, type Professional } from './professional'
import { souffleEnabled } from './souffle-offices'

export async function activePontiff(db: Db, person: string) {
  return one(db, `SELECT 1 FROM souffle_offices_v51 o JOIN pro_players p ON p.id=o.holder
    WHERE o.holder=$1 AND o.role='grand pontife' AND o.state='active' AND p.profession='DESSERVANT'`, [person])
}

export async function requireConclaveVacancy(db: Db) {
  requireThat(!await one(db, "SELECT 1 FROM souffle_offices_v51 WHERE role='grand pontife' AND state IN ('proposée','active')"),
    'souffle_vacance','Le siège pontifical est pourvu ou une installation attend l’accord de l’élu.')
  requireThat(!await one(db, `SELECT 1 FROM souffle_polls_v51 p WHERE kind='conclave'
    AND p.result->>'elected' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM souffle_offices_v51 o WHERE o.election=p.id)`),
    'souffle_vacance','Consignez l’installation issue du dernier conclave avant d’en ouvrir un autre.')
}

export async function prepareNextConclaveRound(db: Db, actor: Actor, fields: Fields) {
  const previous = await one(db, 'SELECT * FROM souffle_polls_v51 WHERE id=$1 FOR UPDATE', [uuid(fields.id)])
  requireThat(previous?.kind==='conclave' && previous.closed_at && !previous.result?.elected,
    'souffle_tour','Seul un tour clos sans élu peut donner lieu à un nouveau tour.')
  await requireConclaveVacancy(db)
  requireThat(!await one(db, 'SELECT 1 FROM souffle_polls_v51 WHERE previous_round=$1',[previous.id]),
    'souffle_tour','Le tour suivant existe déjà.')
  requireThat(!await one(db, "SELECT 1 FROM souffle_polls_v51 WHERE kind='conclave' AND closed_at IS NULL"),
    'souffle_tour','Un tour est déjà préparé ou ouvert.')
  const round = uuid(fields.tour)
  await db.query(`INSERT INTO souffle_polls_v51(id,kind,tradition,title,text_version,prepared_by,previous_round,vacancy_source)
    VALUES($1,'conclave','naera',$2,$3,$4,$5,$6)`,
    [round,previous.title,previous.text_version,actor.id,previous.id,previous.vacancy_source])
  await audit(db,actor.id,fields.operation,round,previous.id)
}

export async function souffleActStaff(db: Db, actor: Actor, fields: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await souffleEnabled(db) && await auraEnabled(db), 'souffle_fermé', 'Les actes du Souffle sont fermés.')
  const id = uuid(fields.id)
  if (fields.operation==='souffle-tour-suivant') return prepareNextConclaveRound(db,actor,fields)
  if (fields.operation==='souffle-promulguer-acte') return promulgateSouffleAct(db,actor,fields,null)
  const result = await one(db, `SELECT result FROM souffle_polls_v51
    WHERE id=$1 AND kind='conclave' AND closed_at IS NOT NULL FOR UPDATE`, [id])
  const elected = result?.result.elected
  requireThat(elected, 'souffle_élection','Ce tour ne désigne aucun élu.')
  const source = field(fields,'acte',400)
  const eligible = await profile(db,elected)
  if (fields.operation==='souffle-clore-installation') {
    requireThat(eligible?.profession!=='DESSERVANT','souffle_élection','L’élu est en mesure de recevoir une proposition.')
    const closed = await one(db,`INSERT INTO souffle_offices_v51(tradition,role,place,holder,source,proposed_by,election,state,ended_at,end_reason)
      VALUES('naera','grand pontife','Astréa',$1,$2,$3,$4,'terminée',now(),$2) ON CONFLICT DO NOTHING RETURNING id`,
      [elected,source,actor.id,id])
    requireThat(closed,'souffle_élection','Cette élection a déjà été traitée.')
    await audit(db,actor.id,fields.operation,id)
    return
  }
  requireThat(fields.operation==='souffle-installer-élu','souffle_élection','Acte d’installation inconnu.')
  requireThat(eligible?.profession==='DESSERVANT','souffle_élection','L’élu doit être disponible pour recevoir la proposition.')
  const offer = await one(db,`INSERT INTO souffle_offices_v51(tradition,role,place,holder,source,proposed_by,election)
    VALUES('naera','grand pontife','Astréa',$1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,
    [elected,source,actor.id,id])
  requireThat(offer,'souffle_élection','Cette élection a déjà été traitée ou le siège pontifical est pourvu.')
  await notify(db,eligible.account,'Le résultat du conclave vous ouvre une proposition d’installation comme Grand Pontife.')
  await audit(db,actor.id,fields.operation,id)
}

export async function promulgateSouffleAct(db: Db, actor: Actor, fields: Fields, person: Professional | null) {
  requireThat(await souffleEnabled(db) && await auraEnabled(db), 'souffle_fermé', 'Les actes du Souffle sont fermés.')
  const id = uuid(fields.id)
  const poll = await one(db,`SELECT * FROM souffle_polls_v51 WHERE id=$1 AND closed_at IS NOT NULL
    AND kind<>'conclave' FOR UPDATE`,[id])
  requireThat(poll?.result.adopted,'souffle_acte','Seul un texte régulièrement adopté peut être promulgué.')
  if (poll.tradition==='naera') {
    requireThat(person && await activePontiff(db,person.id),'souffle_acte','Le Grand Pontife promulgue les décisions de la Première Parole.')
  } else {
    requireThat(!person,'souffle_acte','La Régie consigne l’acte de promulgation de cette institution.')
    await permit(db,actor,'régie')
  }
  const act = await one(db,`INSERT INTO souffle_acts_v51(poll,title,text_version,source,promulgated_by)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING poll`,
    [id,poll.title,poll.text_version,field(fields,'acte',400),actor.id])
  requireThat(act,'souffle_acte','Ce texte a déjà été promulgué.')
  await audit(db,actor.id,'souffle-acte-promulgué',id)
}

export async function soufflePublishedActs(db: Db) {
  if (!await souffleEnabled(db)) return []
  return rows(db,`SELECT a.poll,a.title,a.text_version,a.promulgated_at,p.kind,p.tradition FROM souffle_acts_v51 a
    JOIN souffle_polls_v51 p ON p.id=a.poll ORDER BY a.promulgated_at DESC,a.poll`)
}
