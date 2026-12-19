import {Watch} from './college-watch'
import {CollegeOffice} from './college-desk'
import {climates,grades,suggestion,surveyList} from '../lib/college-surveys'
import {MedicalPreview} from './medical-preview'
import {codex} from '../lib/medical-codex'
import { randomUUID } from 'node:crypto'
import { pool,rows } from '../lib/db'
import { publishedScenarios } from '../lib/health-scenarios'
import { Area,Btn,Form,Input,Panel,Select,type R } from './shared'
const back='/regie/ateliers'
function Draft({m={},next=false}:{m?:R;next?:boolean}){
  return <Form action="santé" back={back} values={{operation:'brouillon',id:m.id??randomUUID(),edition:m.edition?m.edition+Number(next):1}}>
    <Input name="nom" label="Titre du modèle" value={m.label} required/><Input name="symptome" label="Signe fictionnel visible" value={m.symptom} required/>
    <Select name="gravite" label="Intensité de la scène" items={['légère','marquée','exceptionnelle']} value={m.severity} required/>
    <Input name="heures" label="Durée maximale (1 à 48 heures)" type="number" value={String(m.duration??12)} required/>
    <Area name="jeu" label="Consigne de jeu proposée au personnage" value={m.constraint_text} required/>
    <Area name="adaptation" label="Adaptation ou issue de secours proposée au joueur" value={m.adjustment} required/>
    <Area name="cause" label="Indice confidentiel pour le médecin" value={m.finding} required/>
    <Area name="issue" label="Piste de résolution en jeu pour le médecin" value={m.remedy} required/><Btn>Enregistrer le brouillon</Btn></Form>
}
export async function HealthEditor({people,open}:{people:R[];open:boolean}){
  const db=pool(),models=await rows(db,'SELECT * FROM health_scenarios ORDER BY label,edition DESC'),live=await publishedScenarios(db)
  const worlds=await surveyList(db)
  const latest=new Map<string,number>()
  for(const m of models)latest.set(m.id,Math.max(m.edition,latest.get(m.id)??0))
  return <Panel id="sante" title="Éditeur de scènes de santé"><details><summary>Créer un modèle de scène</summary><Draft/></details>
    <details><summary>Expertises planétaires · {worlds.filter(w=>w.current).length} / {worlds.length}</summary>
      <p>Le milieu suggéré vient du biome de l’Atlas. Choisissez un indice et vérifiez le milieu avant de publier. Les propositions automatiques nécessitent une activation séparée.</p>
      <Form action="santé" back={back} values={{operation:'veille-profils'}}><Btn>Appliquer les profils proposés aux mondes connus sans expertise ni mission en attente</Btn></Form>
      {worlds.map(w=><details key={w.id} className="record"><summary>{w.name} · {w.current?grades[w.current.grade-1]:'À étudier'}</summary>
        <p>{w.biome||'Milieu encore inconnu'}</p>
        <Form action="santé" back={back} values={{operation:'expertise',monde:w.id,version:w.current?.revision??0}}>
          <Select name="milieu" label="Milieu" items={climates} value={w.current?.climate??w.proposal?.climate??suggestion(w.biome)} required/>
          <Select name="indice" label="Indice sanitaire" items={grades.map((g,i)=>[String(i+1),g])} value={String(w.current?.grade??w.proposal?.grade??'')} required/>
          <Btn>Publier dans l’Atlas</Btn>
        </Form></details>)}
    </details><Watch people={people} worlds={worlds}/><CollegeOffice/><MedicalPreview/><details><summary>Importer une scène du Codex médical</summary>
      <p>Relisez les indications avant d’enregistrer un brouillon. Les dossiers des Anciens restent confidentiels.</p>
      {codex.map(c=><details key={c.label}><summary>{c.category} · {c.label}</summary><Draft m={c}/></details>)}
    </details>
    {models.map(m=><details key={m.id+m.edition}><summary>{m.label} · édition {m.edition} · {m.state}</summary>
      <h3>Aperçu du joueur</h3><p>{m.symptom} · {m.severity} · {m.duration} h</p><p>{m.constraint_text}</p><p>{m.adjustment}</p>
      <h3>Aperçu du médecin après examen</h3><p>{m.finding}</p><p>{m.remedy}</p>
      {latest.get(m.id)===m.edition&&<details><summary>{m.state==='brouillon'?'Modifier le brouillon':'Préparer une nouvelle édition'}</summary><Draft m={m} next={m.state!=='brouillon'}/></details>}
      {m.state==='brouillon'&&<Form action="santé" back={back} values={{operation:'publier-modèle',id:m.id,edition:m.edition}}>
        <Input name="date" label="Date d’effet avec fuseau (facultative)" placeholder="2026-12-10T18:00+01:00"/><Btn>Publier cette édition</Btn></Form>}
      {m.state!=='retiré'&&<Form action="santé" back={back} values={{operation:'retirer-modèle',id:m.id,edition:m.edition}}><Btn quiet>Retirer cette édition</Btn></Form>}
    </details>)}
    {open&&live.length>0&&<Form action="santé" back={back} values={{operation:'proposer',id:randomUUID()}}>
      <Select name="modele" label="Modèle publié" items={live.map(m=>[m.id+'/'+m.edition,m.label+' · éd. '+m.edition])} required/>
      <Select name="patient" label="Personnage invité" items={people.map(p=>[p.id,p.name])} required/><Btn>Proposer la scène de cette édition</Btn></Form>}
  </Panel>
}
