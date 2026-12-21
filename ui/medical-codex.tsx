import {BookInstitutionHeading} from './book-institution'
import {BookMediaFrame} from './book-media'
import {RemedyArt} from './remedy-art'
import {codex,publicCodex} from '../lib/medical-codex'
import {Page} from './shared'
import { ReturnReadings } from './world-supplements'
import { notices,observations } from '../lib/medical-readings'
function Art({name,alt}:{name:string;alt:string}){
  const src='/art/medecine/'+name+'.webp'
  return <BookMediaFrame kind="fresco" href={src} label={'Voir l’illustration en grand · '+alt} action="Agrandir" width={1439}>
    <img src={src} alt={alt} width={1439} height={810} loading="lazy" decoding="async"/>
  </BookMediaFrame>
}
export function Codex({query,doctor,signedIn=false}:{query:string;doctor:boolean;signedIn?:boolean}){
  const list=notices(query.slice(0,80))
  return <Page title="Codex médical" kicker="Guilde des Sciences · Collège impérial de médecine">
    <ReturnReadings medical/>
    <article className="panel">
      <p><strong>{doctor?'Édition des médecins':'Édition publique'}</strong> · {publicCodex().length} affections de fiction. Chaque notice propose un signe, une scène facultative et une question de consultation.</p>
      <p>Le Collège rassemble les récits des escales et vérifie les relevés des médecins. En cas d’épidémie, consultez le bulletin du monde avant de voyager. Les convois de secours peuvent réunir des médecins volontaires et une escorte.</p>
      <p>{doctor?'Votre métier vous donne accès aux durées de jeu, aux remèdes et à leurs composants dans chaque notice.':'Les durées de jeu, les remèdes et leurs composants sont réservés aux personnages exerçant le métier de médecin. L’inscription au Collège ne suffit pas.'}</p>
      <Art name="college" alt="Les médecins réunis sous la verrière du Collège"/>
      <BookInstitutionHeading institution="medecine" heading="Le serment du Collège" anchor="serment" signedIn={signedIn}/>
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
      {list.map(c=>{
        const [scene,question]=observations[c.label]
        const file=doctor?codex.find(x=>x.label===c.label):undefined
        return <details className="record" key={c.label} open={list.length===1}>
          <summary>{c.label} · {c.climate} · {c.category}</summary>
          <p><strong>Signe rapporté</strong> · {c.symptom}</p>
          <p><strong>Scène proposée</strong> · {scene}</p>
          <blockquote>{question}</blockquote>
          {file&&<div><h3>Note du médecin</h3><p>Intensité {file.severity} · {file.duration} h de jeu</p>
            <p>{file.remedy}</p><p>{file.adjustment}</p></div>}
        </details>
      })}
    </section>
    <section className="panel" id="officine">
      <Art name="officine" alt="Les flacons et les spécimens de la pharmacie impériale"/>
      <h2>Pharmacopée</h2>
      <p>Les apothicaires distinguent la fleur d’argent, le lichen opalin et la perle des marais à la lumière du jour. Le registre des correspondances est réservé aux médecins.</p>
      {doctor&&<><h3>Registre professionnel</h3>{codex.filter(c=>c.cure).map(c=><details key={c.label}><summary>{c.label}</summary><RemedyArt name={c.cure}/><p>{c.remedy}</p></details>)}</>}
    </section>
  </Page>
}