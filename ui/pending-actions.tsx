import {actionPath,type PendingAction} from '../lib/nexus-action-summary'
import {Panel,Empty} from './shared'
const labels={mail:'Missives',house:'Maison et Conseil',person:'Métier et guildes',court:'Vie impériale'}
const date=new Intl.DateTimeFormat('fr-BE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Brussels'})
export function PendingActions({items,compact=false}:{items:PendingAction[];compact?:boolean}){
 const shown=compact?items.slice(0,5):items
 return <Panel id="today-priorities" title={'Actions en attente'+(items.length?' · '+items.length:'')}>
  {!items.length?<Empty>Aucune action en attente.</Empty>:<ul className="player-tasks pending-actions">{shown.map(x=>
    <li key={x.key}><small>{labels[x.section]}</small><a href={x.href}>{x.label}</a>
      {x.when&&<time dateTime={x.when.toISOString()}>{x.when.getTime()-Date.now()<86400000?'Échéance proche · ':''}{date.format(x.when)}</time>}</li>)}</ul>}
  {compact&&items.length>shown.length&&<a className="button" href={actionPath}>Voir les {items.length} actions</a>}
  {!compact&&<p>Les décisions disparaissent après traitement, les missives après leur marquage comme lues. Les nouveautés restent dans les autres rubriques.</p>}
 </Panel>
}
