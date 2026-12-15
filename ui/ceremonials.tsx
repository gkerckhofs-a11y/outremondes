import { randomUUID } from 'node:crypto'
import { ceremonialsPath } from '../lib/ceremonial-rules'
import { ceremonyEvents } from '../lib/ceremony-plans'
import { courtCustomDesk } from '../lib/court-customs'
import { clock, eventUrl, season, fieldDesk } from '../lib/encounter-formats'
import { pool, type Actor } from '../lib/db'
import { Area, Btn, Empty, Form, Input, LinkBtn, Panel, Select } from './shared'
export async function Ceremonials({a}:{a:Actor}){
 const db=pool(),[desk,events]=await Promise.all([courtCustomDesk(db,a),ceremonyEvents(db,a)])
 if(!desk)return <Panel><Empty>Un personnage actif est nécessaire.</Empty></Panel>
 const rules=desk.rules.filter(r=>r.state==='publiée')
 return <>
  <nav className="actions"><LinkBtn href={season} quiet>Calendrier et invitations</LinkBtn><LinkBtn href={fieldDesk+'?vue=nouvelle'} quiet>Préparer une rencontre</LinkBtn></nav>
  <Panel title="Registre des cérémonials">
   <p>Préparez les audiences, bals, réceptions, hommages et investitures avec leurs hôtes. Dans une rencontre, le préparateur rédige le déroulé, propose un ou deux ordres de passage et un carton d’invitation. L’hôte choisit et valide la feuille de cérémonie.</p>
   {events.length?<ul>{events.map(e=><li key={e.id}><a href={eventUrl(e.id,'programme')+'#ceremonials'}>{e.title}</a> · {clock(e.starts_at)} · {e.host?'Hôte':'Préparation confiée'}</li>)}</ul>:<Empty>Aucune préparation confiée ou rencontre ouverte à organiser. Demandez à l’hôte de vous inviter et de vous confier une séquence du programme.</Empty>}
  </Panel>
  <Panel title="Règles d’étiquette en vigueur">
   <p>Le registre officiel des règles d’étiquette est distinct des notices de l’Encyclopédie. Les règles ne deviennent applicables ici qu’après rédaction par un Gardien des Cérémonials et publication par un éditeur indépendant des Archives. Elles n’altèrent pas automatiquement les titres, le droit ou les places.</p>
   {rules.length?rules.map(r=><article className="article" id={'coutume-'+r.id} key={r.id}>
    <h3>{r.title}</h3><p style={{whiteSpace:'pre-wrap'}}>{r.body}</p>
    <p className="meta">Source : {r.source} · Gardien : {r.writer_name} · Relecture : {r.reviewer_name} · {clock(r.published_at)}</p>
   </article>):<Empty>Aucune règle n’a encore été publiée dans ce registre. Les règles du monde et les usages existants restent consultables à la Bibliothèque.</Empty>}
   <p><a href="/bibliotheque/wiki/protocole">Consulter les notices sur les usages de cour et préséances</a></p>
   {desk.rules.some(r=>r.state==='remplacée')&&<details><summary>Versions antérieures</summary>{desk.rules.filter(r=>r.state==='remplacée').map(r=><article className="article" key={r.id}><h3>{r.title} · remplacée</h3><p style={{whiteSpace:'pre-wrap'}}>{r.body}</p><p className="meta">{r.source} · {clock(r.published_at)}</p></article>)}</details>}
  </Panel>
  <Panel title="Proposer une coutume ou une modification">
   <p>Tout personnage actif peut transmettre une coutume ou une suggestion aux Gardiens. Votre proposition ne constitue pas encore une règle publiée.</p>
   <Form action="étiquette" back={ceremonialsPath} values={{operation:'proposer',id:randomUUID()}}>
    {rules.length>0&&<Select name="precedent" label="Règle existante à modifier (facultatif)" items={rules.map(r=>[r.id,r.title])} empty="Nouvelle coutume"/>}
    <Input name="titre" label="Objet de la coutume" max={140} required/>
    <Area name="suggestion" label="Votre proposition aux Gardiens" max={2500} required/>
    <Area name="source" label="Provenance ou témoignage (facultatif)" max={1200}/>
    <Btn>Déposer la proposition</Btn>
   </Form>
  </Panel>
  <Panel title={desk.guardian?'Dossiers des Gardiens':desk.reviewer?'Dossiers et relecture':'Mes propositions'}>
   {desk.records.length?desk.records.map(r=><details className="record" key={r.id} id={'dossier-'+r.id}>
    <summary>{r.topic} · {r.state}</summary>
    <p className="meta">Proposé par {r.proposer} · version {r.revision}{r.writer?' · Gardien : '+r.writer:''}</p>
    <p style={{whiteSpace:'pre-wrap'}}>{r.suggestion}</p>{r.basis&&<p>Provenance proposée : {r.basis}</p>}
    {r.note&&<p><strong>Décision de relecture :</strong> {r.note}</p>}
    {r.mayWrite?<Form action="étiquette" back={ceremonialsPath} values={{operation:'rédiger',id:r.id,version:r.revision}}>
     <Input name="titre" label="Titre de la règle officielle" value={r.title||r.topic} max={140} required/>
     <Area name="texte" label="Texte officiel proposé" value={r.body} max={5000} rows={6} required/>
     <Area name="source" label="Source vérifiable à publier" value={r.source} max={1200} required/>
     <Btn>Enregistrer la rédaction du Gardien</Btn>
    </Form>:r.body&&<div><h3>{r.title}</h3><p style={{whiteSpace:'pre-wrap'}}>{r.body}</p><p>Source : {r.source}</p></div>}
    {r.maySubmit&&<Form action="étiquette" back={ceremonialsPath} values={{operation:'soumettre',id:r.id,version:r.revision}}><Btn>Soumettre à la relecture</Btn></Form>}
    {r.mayReview&&<>
     <Form action="étiquette" back={ceremonialsPath} values={{operation:'publier',id:r.id,version:r.revision}}>
      <label><input type="checkbox" name="confirmer" value="oui" required/> Je valide la publication du texte rédigé par le Gardien.</label><Btn>Publier la règle d’étiquette</Btn>
     </Form>
     <Form action="étiquette" back={ceremonialsPath} values={{id:r.id,version:r.revision}}>
      <Select name="operation" label="Décision de relecture" items={[['corriger','Demander une correction'],['refuser','Refuser la publication']]} required/>
      <Area name="motif" label="Motif de la décision" max={1600} required/><Btn quiet>Enregistrer la décision</Btn>
     </Form>
    </>}
    {r.mayWithdraw&&<Form action="étiquette" back={ceremonialsPath} values={{operation:'retirer',id:r.id,version:r.revision}}><Btn quiet>Retirer la proposition</Btn></Form>}
   </details>):<Empty>Aucun dossier accessible.</Empty>}
  </Panel>
 </>
}
