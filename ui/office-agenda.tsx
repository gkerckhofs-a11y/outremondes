import type {FollowUp} from '../lib/office-agenda'

const local=new Intl.DateTimeFormat('fr-BE',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'})
const dayOnly=new Intl.DateTimeFormat('fr-BE',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
function Entry({item}:{item:FollowUp}){
  return <li><a href={item.href}>
    <span><b data-status={item.status}>{item.status}</b>
      {item.when?<time dateTime={item.when.toISOString()}>{local.format(item.when)}</time>:
        item.day&&<time dateTime={item.day}>{dayOnly.format(new Date(item.day))}</time>}
    </span>
    <strong>{item.label}</strong>
  </a></li>
}

export function OfficeAgenda({items}:{items:FollowUp[]|null}){
  if(!items)return null
  const count=items.filter(x=>x.status!=='À suivre').length
  return <section className="office-agenda" aria-label="Suivi de mes dossiers">
    <div><h3>Mes dossiers en cours</h3>
      {!!count&&<b>{count} à traiter</b>}
    </div>
    {!items.length?<p>Aucun dossier en attente dans ce bureau.</p>:<>
      <ul>{items.slice(0,3).map(item=><Entry item={item} key={item.key}/>)}</ul>
      {items.length>3&&<details>
        <summary>Voir les autres dossiers ({items.length-3})</summary>
        <ul>{items.slice(3).map(item=><Entry item={item} key={item.key}/>)}</ul>
      </details>}
      {items.some(x=>x.when)&&<small>Heures de Bruxelles</small>}
    </>}
  </section>
}
