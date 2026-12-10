import { pool, rows } from '../lib/db'
import { availableOrdinationExaminers, ordinationPieces } from '../lib/souffle-ordinations'
import { souffleTraditions } from '../lib/souffle-offices'
import { Act, Decision, Note, type Desk, type Options } from './professional-common'
import { Panel, Select } from './shared'

export async function SouffleOrdinations({p}:{p:Desk['p']}) {
  const db=pool()
  const records = await rows(db,`SELECT d.*,o.holder AS reviewer,o.tradition,
    coalesce(p.sheet->>'nom','Personnage') AS name,l.subject,l.proof AS training,
    a.title AS first_title,a.proof AS first_proof,b.title AS second_title,b.proof AS second_proof
    FROM souffle_ordinations_v51 d JOIN souffle_offices_v51 o ON o.id=d.examiner
    JOIN people p ON p.id=d.candidate JOIN pro_lessons l ON l.id=d.lesson
    JOIN pro_evidence a ON a.id=d.first_work JOIN pro_evidence b ON b.id=d.second_work
    WHERE d.candidate=$1 OR o.holder=$1 ORDER BY d.requested_at DESC,d.id`,[p.id])
  if (p.profession!=='DESSERVANT' && !records.length) return null
  const canApply = p.profession==='DESSERVANT' && !records.some(record=>record.candidate===p.id && record.state==='déposée')
  const [pieces,examiners] = canApply ? await Promise.all([ordinationPieces(db,p.id),availableOrdinationExaminers(db,p.id)]) : [null,[]]
  const works: Options = pieces?.works.map(w=>[w.id,w.title])??[]
  return <Panel title="Ordination">
    {pieces && (pieces.lessons.length && works.length>=2 && examiners.length ? <details className="record">
      <summary>Déposer une demande d’ordination</summary>
      <Act view="souffle" op="souffle-demander-ordination" label="Déposer ma candidature">
        <Select name="examinateur" label="Examinateur" items={examiners.map(o=>[o.id,o.name+' · '+o.role+' · '+o.place])} required/>
        <Select name="formation" label="Formation attestée" items={pieces.lessons.map(l=>[l.id,l.subject])} required/>
        <Select name="premier" label="Premier rite ou travail reconnu" items={works} required/>
        <Select name="second" label="Second rite ou travail reconnu" items={works} required/>
        <label>Communauté pour Éren ou Ilyr<input name="communauté" maxLength={120}/></label>
        <Decision name="accord" label="Je consens à l’ordination si mon dossier est accepté."/>
      </Act>
    </details> : <p>Pour demander l’ordination, présentez une attestation de formation et deux rites ou travaux reconnus. Un examinateur habilité doit pouvoir étudier votre dossier.</p>)}
    {records.map(record=><details className="record" key={record.id}>
      <summary>{record.name} · {souffleTraditions[record.tradition as keyof typeof souffleTraditions].name} · {record.state}</summary>
      <p>{record.place}</p>
      <p>{record.subject} · {record.training}</p>
      <ul><li>{record.first_title} · {record.first_proof}</li><li>{record.second_title} · {record.second_proof}</li></ul>
      {record.decision && <p>{record.decision}</p>}
      {record.state==='déposée' && (record.candidate===p.id ?
        <Act view="souffle" op="souffle-retirer-ordination" row={record} label="Retirer la demande">
          <Decision name="accord" label="Je confirme le retrait de ma demande."/>
        </Act> : <Act view="souffle" op="souffle-juger-ordination" row={record} label="Inscrire la décision">
          <Select name="choix" label="Décision" items={['ordonner','refuser']} required/>
          <Note name="motif" label="Acte motivé" max={400}/>
        </Act>)}
    </details>)}
  </Panel>
}
