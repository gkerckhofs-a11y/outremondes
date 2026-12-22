import { firstSteps } from '../lib/office-guides'
import { professionOffices } from '../lib/profession-office'
import { entryUrl } from '../lib/profession-guide'
import { professionHref, type CareerAction } from '../lib/career-actions'
import examples from '../data/jeu-metiers.json'
import { RememberedGuide } from './remembered-guide'

export function OfficeGuide({account,job,actions,specialist:action,shortcuts}:{account:string;job:string;actions?:CareerAction[];specialist?:CareerAction;shortcuts?:CareerAction[]}) {
  if(!Object.hasOwn(firstSteps,job))return null
  const id=job as keyof typeof firstSteps
  const [,...steps]=firstSteps[id]
  const example=examples[id]
  const training=actions?.find(a=>a.id==='preuves-metier')
  const service=actions?.find(a=>a.id==='service-metier')
  const explanations=shortcuts?.slice(1).filter(a=>a!==training)??[]
  const key='outreciel:guide:'+account+':'+id+(actions?':maison':':libre')
  return <RememberedGuide key={key} storageKey={key} title="Le Guide de votre métier">
    {actions?<><h3>Vos premiers pas</h3>
      {action?<p><strong>{action.title}</strong> · {action.reason}. {action.detail}</p>
        :<p>Votre dossier spécialisé n’est pas disponible ici. {service?'Proposez vos services dans l’annuaire':
          <a href="#competences-metier">Consultez vos compétences acquises</a>} avant de préparer cette mission.</p>}
      <ol>{steps.map(step=><li key={step}>{step}</li>)}</ol>
      <p><strong>Vos prérogatives. </strong>{professionOffices[id].limit}</p>
      {explanations.length>0&&<details className="record"><summary>Quand utiliser les raccourcis ?</summary>
        {explanations.map(a=><p key={a.id}><strong>{a.title}</strong> · {a.reason}. {a.detail}</p>)}
      </details>}
      {training&&<p><a href={training.href}>{training.title}</a> · {training.detail}</p>}
    </>:<>
      <h3>Vos premiers pas sans Maison</h3>
      <ol>
        <li><a href="/jeu/politique?vue=sans-maison">Trouvez un partenaire au salon</a> et présentez votre savoir-faire.</li>
        <li><a href={professionHref('annuaire')}>Proposez vos services</a> en précisant le résultat et les conditions.</li>
        <li><a href={professionHref('commandes')}>Suivez vos commandes</a> et convenez de la remise du travail.</li>
      </ol>
      <p>Les mandats de Maison et le parcours de formation des Comptoirs demandent une affiliation. Voici une idée de mission à préparer avec vos partenaires.</p>
      <p>{steps.join(' ')}</p>
    </>}
    <a href={entryUrl('metiers',job)+'?origine=personnage'}>Lire la fiche métier</a>
    <details className="record"><summary>Exemples de jeu en rencontre et à distance</summary>
      <p><strong>En rencontre. </strong>{example.rencontre}</p>
      <p><strong>Entre les rencontres. </strong>{example.entreRencontres}</p>
      {'qr' in example&&typeof example.qr==='string'&&<p><strong>Supports de jeu. </strong>{example.qr}</p>}
      <p><strong>À la Bibliothèque. </strong>{example.bibliotheque}</p>
    </details>
  </RememberedGuide>
}
