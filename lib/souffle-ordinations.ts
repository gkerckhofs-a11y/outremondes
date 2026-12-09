import { recordOfficialDuty } from './official-duty'
import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { profile, uuid, type Professional } from './professional'
import { eligibleSouffleOffice, souffleEnabled } from './souffle-offices'

export const ordinationTrainingSkills = ['THEOLOGIE','CEREMONIAL','PROTOCOLE']
const examinationRoles = ['évêque','premier guide','premier maître']

export async function ordinationPieces(db: Db, person: string) {
  const lessons = await rows(db,`SELECT id,subject FROM pro_lessons WHERE student=$1
    AND state IN ('confirmée','acquise','attestée') AND skill=ANY($2) ORDER BY subject,id`,[person,ordinationTrainingSkills])
  const works = await rows(db,`SELECT id,title FROM pro_evidence WHERE person=$1
    AND state='reconnue' AND skill=ANY($2) ORDER BY title,id`,[person,ordinationTrainingSkills])
  return {lessons,works}
}

export async function availableOrdinationExaminers(db: Db, person: string) {
  return rows(db,`SELECT o.id,o.role,o.place,o.tradition,p.name FROM souffle_offices_v51 o
    JOIN pro_players p ON p.id=o.holder AND p.profession='DESSERVANT'
    WHERE o.holder<>$1 AND o.state='active' AND o.role=ANY($2)
      AND (o.term_until_cycle IS NULL OR o.term_until_cycle>(SELECT max(number) FROM eco_cycles WHERE starts<=statement_timestamp()))
    ORDER BY o.tradition,p.name,o.id`,[person,examinationRoles])
}

async function requirePieces(db: Db, person: string, lesson: string, first: string, second: string) {
  const {lessons,works} = await ordinationPieces(db,person)
  requireThat(lessons.some(record=>record.id===lesson) && first!==second &&
    [first,second].every(id=>works.some(record=>record.id===id)), 'souffle_pièces',
    'Joignez votre formation attestée et deux rites ou travaux distincts reconnus.')
}

export async function souffleOrdinationAction(db: Db, actor: Actor, person: Professional, fields: Fields) {
  requireThat(await souffleEnabled(db), 'souffle_fermé', 'Les ordinations sont fermées.')
  const id = uuid(fields.id)
  if (fields.operation==='souffle-demander-ordination') {
    requireThat(person.profession==='DESSERVANT' && fields.accord==='oui','souffle_ordination','Confirmez votre candidature dans le parcours de Desservant.')
    const examiner = (await availableOrdinationExaminers(db,person.id)).find(office=>office.id===fields.examinateur)
    requireThat(examiner,'souffle_ordination','Choisissez un examinateur habilité distinct du candidat.')
    const lesson=uuid(fields.formation), first=field(fields,'premier',170), second=field(fields,'second',170)
    await requirePieces(db,person.id,lesson,first,second)
    const place = examiner.tradition==='naera' ? examiner.place : field(fields,'communauté',120)
    const request = await one(db,`INSERT INTO souffle_ordinations_v51(id,candidate,examiner,lesson,first_work,second_work,place)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
      [id,person.id,examiner.id,lesson,first,second,place])
    requireThat(request,'souffle_ordination','Une demande est déjà déposée.')
  } else {
    const request = await one(db,`SELECT d.*,o.holder AS reviewer,o.role,o.tradition,o.state AS mandate
      FROM souffle_ordinations_v51 d JOIN souffle_offices_v51 o ON o.id=d.examiner WHERE d.id=$1 FOR UPDATE OF d`,[id])
    requireThat(request?.state==='déposée','souffle_ordination','Cette demande est indisponible.')
    if (fields.operation==='souffle-retirer-ordination') {
      requireThat(request.candidate===person.id && fields.accord==='oui','souffle_ordination','Seul le candidat peut retirer sa propre demande.')
      await db.query("UPDATE souffle_ordinations_v51 SET state='retirée',decided_at=now() WHERE id=$1",[id])
    } else {
      requireThat(person.profession==='DESSERVANT' && request.candidate!==person.id && request.reviewer===person.id &&
        request.mandate==='active' && examinationRoles.includes(request.role) &&
        await eligibleSouffleOffice(db,person.id,request.tradition,request.role),
        'souffle_ordination','Seul l’examinateur désigné et habilité peut décider.')
      requireThat(['ordonner','refuser'].includes(fields.choix), 'souffle_ordination','Choisissez la décision à consigner.')
      const source = field(fields,'motif',400)
      let office: string | null = null
      if (fields.choix==='ordonner') {
        const candidate = await profile(db,request.candidate)
        requireThat(candidate?.profession==='DESSERVANT','souffle_ordination','Le candidat doit encore être actif dans le parcours de Desservant.')
        await requirePieces(db,request.candidate,request.lesson,request.first_work,request.second_work)
        const other = await one(db,"SELECT 1 FROM souffle_offices_v51 WHERE holder=$1 AND state='active' AND tradition<>$2",
          [request.candidate,request.tradition])
        requireThat(!other,'souffle_ordination','Le candidat exerce une charge incompatible dans une autre tradition.')
        const created = await one(db,`INSERT INTO souffle_offices_v51(tradition,role,place,holder,source,proposed_by,state,accepted_at)
          VALUES($1,'desservant',$2,$3,$4,$5,'active',now()) ON CONFLICT DO NOTHING RETURNING id`,
          [request.tradition,request.place,request.candidate,source,actor.id])
        requireThat(created,'souffle_ordination','Une charge de Desservant existe déjà à cet endroit.')
        office=created.id
        await notify(db,candidate.account,'Votre ordination est inscrite dans le registre du Souffle.')
      }
      await db.query('UPDATE souffle_ordinations_v51 SET state=$2,decided_at=now(),decision=$3,ordination=$4 WHERE id=$1',
        [id,office?'ordonnée':'refusée',source,office])
      await recordOfficialDuty(db,person.id,['premier guide','premier maître','grand pontife'].includes(request.role),'décision d’ordination',id)
    }
  }
  await audit(db,actor.id,fields.operation,id)
}
