import { ordinationTrainingSkills } from './souffle-ordinations'
import { souffleEnabled } from './souffle-offices'
import { field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { civil, current, hasMandate, mayContact, profile, skillName, uuid, writing, type Professional } from './professional'
import { economyTest } from './economy-ledger'
export async function evidence(db: Db, a: Actor, p: Professional | undefined, f: Fields, staff = false) {
  if (staff) {
    await permit(db, a, 'régie')
    requireThat(await economyTest(db), 'campagne', 'Cette campagne est réservée à l’essai.')
  }
  if (f.operation === 'déposer-preuve') {
    requireThat(p, 'personnage', 'Personnage indisponible.')
    const skill = civil(f.competence), cycle = Number(f.cycle)
    requireThat(p.skills.includes(skill) && await one(db, "SELECT 1 FROM eco_cycles WHERE number=$1 AND (state='publié' OR state='ouvert' AND starts<=now() AND ends>now())", [cycle]), 'cycle', 'Choisissez le cycle de la réalisation et une compétence acquise.')
    const ref = field(f, 'reference', 200).trim().toLocaleLowerCase('fr'), title = field(f, 'objet', 200), proof = field(f, 'preuve', 1600), id = 'pièce/' + uuid(f.id)
    const prior = await one(db, 'SELECT * FROM pro_evidence WHERE person=$1 AND reference=$2 OR id=$3', [p.id, ref, id])
    if (prior) {
      requireThat(prior.id === id && prior.person === p.id && prior.reference === ref && prior.cycle === cycle && prior.title === title && prior.proof === proof && prior.skill === skill, 'preuve', 'Cette pièce a déjà été déposée.')
      return
    }
    await db.query('INSERT INTO pro_evidence(id,person,cycle,skill,title,proof,reference) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, p.id, cycle, skill, title, proof, ref])
    return
  }
  const record = await one(db, 'SELECT * FROM pro_evidence WHERE id=$1', [field(f, 'id', 170)])
  requireThat(record, 'preuve', 'Pièce professionnelle indisponible.')
  if (f.operation === 'recours') {
    requireThat(record.person === p?.id && record.state === 'refusée' && !record.appeal, 'recours', 'Ce recours est indisponible.')
    current(record, f)
    await db.query("UPDATE pro_evidence SET state='en recours',appeal=$2,revision=revision+1 WHERE id=$1", [record.id, field(f, 'motif', 1000)])
    return
  }
  requireThat((staff || p && await hasMandate(db, p.id, 'attester', record.skill)) && ['à examiner', 'en recours'].includes(record.state), 'mandat', 'Un mandat d’attestation dans ce domaine est nécessaire.')
  const interested = await one(db, 'SELECT 1 FROM people WHERE account=$1 AND (id=$2 OR id=$3)', [a.id, record.person, record.party])
  requireThat(!interested && record.witness !== a.id, 'indépendance', 'Cette décision doit être prise par un témoin indépendant.')
  current(record, f)
  const accepted = f.choix === 'reconnaître', reason = field(f, 'motif', 1000)
  requireThat(accepted || f.choix === 'refuser', 'preuve', 'Décision inconnue.')
  await db.query('UPDATE pro_evidence SET state=$2,witness=$3,reason=$4,revision=revision+1 WHERE id=$1', [record.id, accepted ? 'reconnue' : 'refusée', a.id, reason])
  if (accepted)
    await db.query('INSERT INTO pro_marks(person,cycle,evidence) VALUES($1,$2,$3) ON CONFLICT(person,cycle) DO NOTHING', [record.person, record.cycle, record.id])
}
export async function lesson(db: Db, p: Professional, f: Fields) {
  const id = uuid(f.id)
  const l = await one(db, 'SELECT * FROM pro_lessons WHERE id=$1', [id])
  if (f.operation === 'solliciter') {
    const offer = await one(db, "SELECT * FROM pro_listings WHERE id=$1 AND active AND kind='formation'", [uuid(f.annonce)])
    const knownTraining = offer && p.profession==='DESSERVANT' &&
      ordinationTrainingSkills.includes(offer.skill) && await souffleEnabled(db)
    requireThat(offer && offer.person !== p.id && await hasMandate(db, offer.person, 'enseigner', offer.skill) && (!p.skills.includes(civil(offer.skill)) || knownTraining) && await mayContact(db, p.id, offer.person), 'formation', 'Cette formation est indisponible.')
    const subject = field(f, 'objet', 600), format = f.format
    requireThat(['à distance', 'en présence', 'travail accompagné'].includes(format), 'formation', 'Choisissez une forme de transmission.')
    if (l) {
      requireThat(l.student === p.id && l.listing === offer.id && l.subject === subject && l.format === format, 'formation', 'Cette référence a déjà été utilisée.')
      return
    }
    requireThat(!await one(db, "SELECT 1 FROM pro_lessons WHERE student=$1 AND skill=$2 AND state<>'annulée'", [p.id, offer.skill]), 'formation', 'Une formation pour cette compétence est déjà ouverte.')
    await db.query('INSERT INTO pro_lessons(id,listing,student,teacher,skill,subject,format) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, offer.id, p.id, offer.person, offer.skill, subject, format])
    await writing(db, p, offer.person, 'Demande de formation · ' + skillName(offer.skill), subject)
    return
  }
  requireThat(l && [l.student, l.teacher].includes(p.id), 'formation', 'Cette formation est privée.')
  if (f.operation === 'acquérir' && l.state === 'acquise' && p.id === l.student)
    return
  current(l, f)
  if (f.operation === 'annuler-formation') {
    requireThat(!['acquise', 'annulée'].includes(l.state), 'formation', 'Cette formation est close.')
    await db.query("UPDATE pro_lessons SET state='annulée',revision=revision+1 WHERE id=$1", [id])
    return
  }
  requireThat(await hasMandate(db, l.teacher, 'enseigner', civil(l.skill)) && await profile(db, l.student), 'formation', 'Le maître, sa compétence et son droit de transmission doivent être en vigueur.')
  if (f.operation === 'accepter-formation') {
    requireThat(p.id === l.teacher && l.state === 'demandée', 'formation', 'La demande doit être acceptée par le maître.')
    await db.query("UPDATE pro_lessons SET state='acceptée',revision=revision+1 WHERE id=$1", [id])
  }
  else if (f.operation === 'attester-formation') {
    requireThat(p.id === l.teacher && l.state === 'acceptée', 'formation', 'Le maître doit avoir accepté la formation.')
    await db.query("UPDATE pro_lessons SET state='attestée',proof=$2,revision=revision+1 WHERE id=$1", [id, field(f, 'preuve', 1200)])
  }
  else if (f.operation === 'confirmer-formation') {
    requireThat(p.id === l.student && l.state === 'attestée', 'formation', 'L’élève doit confirmer une formation attestée.')
    await db.query("UPDATE pro_lessons SET state='confirmée',revision=revision+1 WHERE id=$1", [id])
  }
  else {
    requireThat(f.operation === 'acquérir' && p.id === l.student && l.state === 'confirmée' && !p.skills.includes(l.skill), 'acquisition', 'Une formation confirmée pour une nouvelle compétence est nécessaire.')
    const marks = await rows(db, 'SELECT cycle FROM pro_marks WHERE person=$1 AND spent IS NULL ORDER BY cycle LIMIT 3 FOR UPDATE', [p.id])
    requireThat(marks.length === 3, 'marques', 'Trois marques de trois cycles distincts sont nécessaires. La formation reste confirmée.')
    await db.query('UPDATE pro_marks SET spent=$3 WHERE person=$1 AND cycle=ANY($2::int[])', [p.id, marks.map(x => x.cycle), id])
    await db.query('UPDATE people SET skills=array_append(skills,$2),revision=revision+1 WHERE id=$1', [p.id, l.skill])
    await db.query("UPDATE pro_lessons SET state='acquise',revision=revision+1 WHERE id=$1", [id])
  }
}
const ranks = ['apprenti', 'compagnon', 'maître']
export async function grade(db: Db, p: Professional, f: Fields) {
  const id = uuid(f.id)
  const row = await one(db, 'SELECT * FROM pro_grades WHERE id=$1', [id])
  if (f.operation === 'demander-grade') {
    const guild = await one(db, "SELECT guild FROM pro_affiliations WHERE person=$1 AND state='active' AND principal", [p.id])
    const skill = civil(f.competence), rank = f.grade, step = ranks.indexOf(rank)
    requireThat(guild && p.skills.includes(skill) && step >= 0, 'grade', 'Choisissez votre affiliation principale, un domaine acquis et un grade.')
    const selected = [f.piece1, f.piece2, f.piece3].filter(Boolean)
    const work = field(f, 'ouvrage', 1400, false), beneficiary = f.beneficiaire ? uuid(f.beneficiaire) : null
    if (row) {
      requireThat(row.person === p.id && row.guild === guild.guild && row.skill === skill && row.rank === rank && row.work === work && row.beneficiary === beneficiary &&
        JSON.stringify(row.evidence) === JSON.stringify(selected), 'référence', 'Cette référence a déjà été utilisée.')
      return
    }
    const previous = await rows(db, "SELECT * FROM pro_grades WHERE person=$1 AND guild=$2 AND skill=$3 AND state<>'retiré'", [p.id, guild.guild, skill])
    requireThat(!previous.some(g => g.rank === rank) && (step === 0 || previous.some(g => g.rank === ranks[step - 1] && g.state === 'reconnu')), 'grade', 'Le grade précédent doit être reconnu avant ce dossier.')
    const count = [0, 2, 3][step]
    requireThat(selected.length === count && new Set(selected).size === count && !previous.some(g => g.evidence.some((x: string) => selected.includes(x))), 'réalisations', 'Joignez le nombre demandé de réalisations distinctes, encore inutilisées dans ce parcours.')
    for (const ev of selected)
      requireThat(await one(db, "SELECT 1 FROM pro_evidence WHERE id=$1 AND person=$2 AND skill=$3 AND state='reconnue'", [ev, p.id, skill]), 'réalisation', 'Réalisation non reconnue dans ce domaine.')
    if (step === 2)
      requireThat(work && (!beneficiary || await profile(db, beneficiary)), 'ouvrage', 'Joignez votre ouvrage de maîtrise et vérifiez le bénéficiaire déclaré.')
    await db.query('INSERT INTO pro_grades(id,person,guild,skill,rank,evidence,work,beneficiary) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, p.id, guild.guild, skill, rank, selected, work, beneficiary])
    return
  }
  requireThat(row && row.state === 'proposé', 'grade', 'Dossier de grade indisponible.')
  if (f.operation === 'retirer-grade') {
    requireThat(row.person === p.id, 'grade', 'Seul le candidat peut retirer son dossier.')
    await db.query("UPDATE pro_grades SET state='retiré' WHERE id=$1", [id])
    return
  }
  const role = row.rank === 'maître' ? 'examiner' : 'enseigner'
  requireThat(row.person !== p.id && row.beneficiary !== p.id && await hasMandate(db, p.id, role, row.skill) &&
    await one(db, "SELECT 1 FROM pro_affiliations WHERE person=$1 AND guild=$2 AND principal AND state='active'", [row.person, row.guild]), 'grade', 'Le domaine, le mandat et l’indépendance du lecteur doivent être reconnus.')
  requireThat(f.independant === 'oui' && !await one(db, 'SELECT 1 FROM pro_evidence WHERE id=ANY($1::text[]) AND party=$2', [row.evidence, p.id]), 'indépendance', 'Le lecteur doit être indépendant du candidat et de l’ouvrage.')
  const note = field(f, 'avis', 1000)
  const existing = await one(db, 'SELECT source FROM pro_reviews WHERE dossier=$1 AND peer=$2', [id, p.id])
  requireThat(!existing, 'avis', 'Votre avis figure déjà au dossier.')
  await db.query('INSERT INTO pro_reviews VALUES($1,$2,$3)', [id, p.id, note])
  const reviews = await rows(db, 'SELECT peer FROM pro_reviews WHERE dossier=$1', [id])
  const valid = []
  for (const r of reviews)
    valid.push(await hasMandate(db, r.peer, role, row.skill))
  if (valid.filter(Boolean).length >= (row.rank === 'maître' ? 2 : 1))
    await db.query("UPDATE pro_grades SET state='reconnu' WHERE id=$1", [id])
}
