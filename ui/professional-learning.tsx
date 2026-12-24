import { FencingDesk } from './escrime'
import { catalogue } from '../lib/catalogue'
import { eligibleProfessions, missingInitialSkills } from '../lib/profession-rights'
import { pool, rows } from '../lib/db'
import { civilSkills, guilds, skillName } from '../lib/professional'
import { Empty, Panel, Select, type R } from './shared'
import { Act, at, Decision, Note, type Desk } from './professional-common'

export function EvidenceReview({ e, staff = false }: { e: R; staff?: boolean }) {
  return <details className="record"><summary>{e.title} · cycle {e.cycle}</summary><p>{e.proof}</p>
    <p>{skillName(e.skill)} · Référence {e.reference}</p>{e.appeal && <p>Recours · {e.appeal}</p>}
    <Act view="parcours" op="examiner-preuve" row={e} staff={staff} label="Consigner ma décision">
      <Select name="choix" label="Décision" required items={['reconnaître', 'refuser']} /><Note name="motif" label="Motif de la décision" /></Act></details>
}
export async function ProfessionalLearning({ p, cycle, a }: Desk) {
  const db = pool(), lessons = await rows(db, `SELECT s.*,a.sheet->>'nom' mentor,b.sheet->>'nom' pupil FROM pro_lessons s JOIN people a ON a.id=s.teacher JOIN people b ON b.id=s.student
    WHERE s.teacher=$1 OR s.student=$1 ORDER BY s.id`, [p.id])
  const marks = await rows(db, 'SELECT * FROM pro_marks WHERE person=$1 ORDER BY cycle', [p.id]), proofs = await rows(db, 'SELECT * FROM pro_evidence WHERE person=$1 ORDER BY cycle DESC,id', [p.id])
  const cases = await rows(db, `SELECT e.* FROM pro_evidence e JOIN pro_mandates m ON m.scope=e.skill AND m.role='attester'
    WHERE m.person=$1 AND m.active AND m.until_at>statement_timestamp() AND e.skill=ANY($3::text[])
    AND e.person<>$1 AND e.party IS DISTINCT FROM $1 AND e.witness IS DISTINCT FROM $2 AND e.state IN ('à examiner','en recours') ORDER BY e.cycle,e.id`, [p.id, p.account, p.skills])
  const list = await rows(db, `SELECT g.*,p.sheet->>'nom' nom FROM pro_grades g JOIN people p ON p.id=g.person WHERE g.person=$1 OR
    (g.state='proposé' AND g.beneficiary IS DISTINCT FROM $1 AND g.skill=ANY($2::text[]) AND EXISTS(SELECT FROM pro_mandates m WHERE m.person=$1
      AND m.role=CASE WHEN g.rank='maître' THEN 'examiner' ELSE 'enseigner' END AND m.scope=g.skill AND m.active AND m.until_at>statement_timestamp())
      AND NOT EXISTS(SELECT FROM pro_reviews r WHERE r.dossier=g.id AND r.peer=$1)
      AND NOT EXISTS(SELECT FROM pro_evidence e WHERE e.id=ANY(g.evidence) AND e.party=$1)) ORDER BY g.rank,g.id`, [p.id, p.skills])
  const gradeProofs = await rows(db, 'SELECT id,title,proof,reason FROM pro_evidence WHERE id=ANY($1::text[]) ORDER BY cycle,id', [list.flatMap(g => g.evidence)])
  const cycles = await rows(db, "SELECT number FROM eco_cycles WHERE state='publié' OR state='ouvert' AND starts<=now() AND ends>now() ORDER BY number DESC")
  const aff = await rows(db, "SELECT guild FROM pro_affiliations WHERE person=$1 AND state='active' AND principal", [p.id])
  const visible = await rows(db, "SELECT id,name FROM pro_players WHERE published OR house=$1 ORDER BY name,id", [p.house])
  const options = p.skills.filter(id => civilSkills.some(s => s.id === id)).map(id => [id, skillName(id)] as [string, string])
  return <><Panel title="Mon parcours"><p>Vous disposez de <strong>{marks.filter(m => !m.spent).length} marque{marks.filter(m => !m.spent).length > 1 ? 's' : ''}</strong>. Pour acquérir une compétence, confirmez votre formation et réunissez trois marques obtenues au cours de trois cycles distincts.</p>
    <p>Compétences civiles · {options.map(([, name]) => name).join(', ') || 'Aucune compétence reconnue'}</p>
    <details className="record"><summary>Métier actuel · {catalogue.jobs.find(j => j.id === p.profession)?.name || 'À renseigner'}</summary>
      <p>Métier d’origine · {catalogue.jobs.find(j => j.id === (p.sheet.métier || p.profession))?.name || 'À renseigner'}. Vous conservez vos compétences si vous changez de métier.</p>
      <p>Pour exercer un autre métier, vous devez posséder ses trois compétences initiales. Votre métier d’origine, vos compétences et vos dossiers sont conservés.</p>
      <Act op="métier" view="parcours" label="Enregistrer mon métier"><Select name="metier" label="Métier exercé" items={eligibleProfessions(p.skills,p.profession).map(j => [j.id, j.name])} value={p.profession || ''} required /></Act>
      <details className="record"><summary>Préparer une reconversion</summary><ul>{catalogue.jobs.filter(j=>j.id!==p.profession).map(j=>{
        const missing=missingInitialSkills(j.id,p.skills)??[]
        return <li key={j.id}><strong>{j.name}</strong> · {missing.length?'À acquérir : '+missing.map(skillName).join(', '):'Compétences initiales acquises'}</li>
      })}</ul><a href={at('annuaire')+'&type=formation'}>Rechercher une formation</a></details></details>
    {marks.length > 0 && <details className="record"><summary>Registre de mes marques</summary><ul>{marks.map(m => <li key={m.cycle}>Cycle {m.cycle} · {m.spent ? 'consommée en formation' : 'disponible'}</li>)}</ul></details>}
  </Panel>
    <FencingDesk a={a}/>
    <Panel title="Mes formations" id="mes-formations">{!lessons.length && <Empty><a href={at('annuaire') + '&type=formation'}>Trouver un maître volontaire</a></Empty>}
      {lessons.map(l => {
        const t = l.teacher === p.id; return <article className="article" key={l.id} id={'formation-'+l.id}><h3>{skillName(l.skill)}</h3>
          <p>{l.pupil} auprès de {l.mentor} · {l.format} · {l.state}</p><p>{l.subject}</p>{l.proof && <p>Attestation · {l.proof}</p>}
          {t && l.state === 'demandée' && <Act op="accepter-formation" view="parcours" row={l} label="Accepter l’élève" />}
          {t && l.state === 'acceptée' && <Act op="attester-formation" view="parcours" row={l} label="Attester la formation"><Note name="preuve" label="Travail réalisé avec l’élève" max={1200} /></Act>}
          {!t && l.state === 'attestée' && <Act op="confirmer-formation" view="parcours" row={l} label="Confirmer que j’ai suivi la formation" />}
          {!t && l.state === 'confirmée' && !p.skills.includes(l.skill) && <Act op="acquérir" view="parcours" row={l} label="Acquérir la compétence avec trois marques" />}
          {!['acquise', 'annulée'].includes(l.state) && <details className="record"><summary>Retrait</summary><Act op="annuler-formation" view="parcours" row={l} label="Annuler cette formation" /></details>}
        </article>
      })}</Panel>
    <Panel title="Mes réalisations" id="mes-realisations">{proofs.map(e => <details className="record" key={e.id}><summary>{e.title} · {e.state}</summary><p>Cycle {e.cycle} · {skillName(e.skill)}</p><p>{e.proof}</p>{e.reason && <p>{e.reason}</p>}
      {e.state === 'refusée' && !e.appeal && <Act op="recours" view="parcours" row={e} label="Demander un nouvel examen"><Note name="motif" label="Motif du recours" /></Act>}</details>)}
      {cycles.length > 0 && <details className="record"><summary>Déposer une pièce à examiner</summary><Act op="déposer-preuve" view="parcours" label="Soumettre ma réalisation">
        <Select name="cycle" label="Cycle de la réalisation" items={cycles.map(c => String(c.number))} empty={null} value={String(cycle?.number || cycles[0].number)} />
        <Select name="competence" label="Domaine" items={options} required />
        <label>Réalisation<input name="objet" maxLength={200} required /></label><label>Référence de l’acte ou de la pièce<input name="reference" maxLength={200} required /></label>
        <Note name="preuve" label="Contribution et preuve vérifiable" max={1600} /></Act></details>}</Panel>
    {cases.length > 0 && <Panel title="Attestations à examiner">{cases.map(e => <EvidenceReview key={e.id} e={e} />)}</Panel>}
    <Panel title="Grades professionnels">{list.map(g => <details className="record" key={g.id}><summary>{g.nom} · {g.rank} · {g.state}</summary>
      <p>{guilds[g.guild]} · {skillName(g.skill)}. {g.work}</p>{g.evidence.length > 0 && <ul>{gradeProofs.filter(e => g.evidence.includes(e.id)).map(e => <li key={e.id}><strong>{e.title}</strong> · {e.proof} {e.reason}</li>)}</ul>}
      {g.state === 'proposé' && (g.person === p.id ? <Act op="retirer-grade" view="parcours" row={g} label="Retirer le dossier" /> :
        <Act op="avis-grade" view="parcours" row={g} label="Signer mon avis favorable"><Decision label="Je suis indépendant du candidat et du bénéficiaire de l’ouvrage." /><Note name="avis" label="Avis sur le parcours et l’ouvrage" /></Act>)}</details>)}
      {aff.length > 0 ? <details className="record"><summary>Présenter un dossier de grade</summary>
        <Act op="demander-grade" view="parcours" label="Déposer le dossier"><Select name="grade" label="Grade sollicité" items={['apprenti', 'compagnon', 'maître']} required />
          <Select name="competence" label="Domaine de maîtrise" items={options} required /><p>Le compagnon joint deux réalisations reconnues. Le maître en joint trois nouvelles et présente son ouvrage à deux pairs.</p>
          {[1, 2, 3].map(i => <Select key={i} name={'piece' + i} label={'Réalisation ' + i} items={proofs.filter(e => e.state === 'reconnue').map(e => [e.id, e.title + ' · ' + skillName(e.skill)])} />)}
          <label>Ouvrage de maîtrise<textarea name="ouvrage" maxLength={1400} /></label><Select name="beneficiaire" label="Bénéficiaire direct de l’ouvrage" items={visible.map(v => [v.id, v.name])} empty="Aucun bénéficiaire désigné" />
        </Act></details> : <p><a href={at('guildes')}>Choisir mon affiliation professionnelle principale</a> pour y présenter un dossier de grade.</p>}</Panel></>
}
