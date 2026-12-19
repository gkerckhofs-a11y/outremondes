import {RemedyArt} from './remedy-art'
import {codex,publicCodex} from '../lib/medical-codex'
import {Page} from './shared'
export function CodexLink(){
  return <a className="panel" style={{display:'block'}} href="/bibliotheque/medecine">Collège impérial de médecine · Consulter le Codex médical</a>
}
function Art({name,alt}:{name:string;alt:string}){
  return <img src={'/art/medecine/'+name+'.webp'} alt={alt} style={{width:'100%',display:'block',borderRadius:10,marginBlock:16}}/>
}
export function Codex({query,doctor}:{query:string;doctor:boolean}){
  const needle=query.trim().toLocaleLowerCase('fr').slice(0,80)
  const list=publicCodex().filter(c=>Object.values(c).join(' ').toLocaleLowerCase('fr').includes(needle))
  return <Page title="Codex médical" kicker="Guilde des Sciences · Collège impérial de médecine">
    <article className="panel">
      <Art name="college" alt="Les médecins réunis sous la verrière du Collège"/>
      <h2>Le serment du Collège</h2>
      <blockquote>Au seuil de mon cabinet, je laisserai les querelles des Maisons. Je garderai le secret des confidences et partagerai le savoir qui peut sauver un monde.</blockquote>
      <p>Les médecins de toutes les Maisons sont invités à consigner ici les récits des voyageurs. Un signe isolé ne suffit jamais à établir un diagnostic. Les consultations sont des scènes de fiction facultatives.</p>
      <nav className="actions"><a href="#registre">Feuilleter le registre</a><a href="#officine">Pharmacopée</a><a href="/atlas?vue=mondes">Atlas</a></nav>
    </article>
    <section className="panel" id="registre">
      <Art name="codex" alt="Le Codex ouvert sur les planches de botanique et de minéralogie"/>
      <h2>Les affections rapportées</h2>
      <form method="get" action="/bibliotheque/medecine#registre" className="actions">
        <label>Milieu, nom ou signe <input name="q" defaultValue={query.slice(0,80)} maxLength={80} style={{maxWidth:'100%'}}/></label>
        <button type="submit">Rechercher</button><a href="/bibliotheque/medecine#registre">Tout afficher</a>
      </form>
      <p>{list.length} / {publicCodex().length} notices</p>
      {!list.length&&<p>Aucune notice. Essayez « Glaces » ou « reflet ».</p>}
      {list.map(c=><details className="record" key={c.label}><summary>{c.label} · {c.climate}</summary><p>{c.category} · {c.symptom}</p></details>)}
    </section>
    <section className="panel" id="officine">
      <Art name="officine" alt="Les flacons et les spécimens de la pharmacie impériale"/>
      <h2>Pharmacopée</h2>
      <p>Les apothicaires distinguent la fleur d’argent, le lichen opalin et la perle des marais à la lumière du jour. Le registre des correspondances est réservé aux médecins.</p>
      {doctor&&<><h3>Registre professionnel</h3>{codex.filter(c=>c.cure).map(c=><details key={c.label}><summary>{c.label}</summary><RemedyArt name={c.cure}/><p>{c.remedy}</p></details>)}</>}
    </section>
  </Page>
}