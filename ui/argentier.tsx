import type {cabinet} from '../lib/argentier'
import {materials,names,type Material} from '../lib/economy-rules'
import {Quotes} from './galactic-market'
import './argentier.css'

const money=(n:number)=>n.toLocaleString('fr-BE')+' C'
const home='/jeu/ma-maison?onglet=intendance'
export function Cabinet({data}:{data:Awaited<ReturnType<typeof cabinet>>}){
  if(!data)return null
  const {forecast:f,read,contracts,tasks,orders,offers,manage,stock}=data
  return <section className="gx cabinet" aria-label="Cabinet de l’Argentier">
    <div className="panel">
      <h2>Cabinet de l’Argentier</h2>
      <nav className="actions" aria-label="Accès rapide du Cabinet">
        {contracts&&<a href="#engagements">Engagements ({tasks.length})</a>}
        <a href="#cours-publics">Cours</a>
        <a href="#dossiers-financiers">Autres dossiers</a>
      </nav>
      <details className="record"><summary>Comment préparer le prochain cycle ?</summary>
        <p>Comparez les crédits disponibles aux charges à venir. Vérifiez le stock au dépôt convenu avant de promettre une livraison. Une vente conclue au dépôt ne déplace aucune marchandise.</p>
        <p>Les soldes prévus partent du solde comptable et intègrent les mouvements fermes restant à régler. Les réservations réduisent le disponible. Les séquestres déjà versés ne sont pas déduits une seconde fois.</p>
        <p>Les montants conditionnels chiffrés, dont les prochains lots d’approvisionnement accessibles à l’intendance, restent séparés. Les cours utilisent les ventes publiques uniquement.</p>
      </details>
      {!read&&<p>Les comptes collectifs nécessitent un mandat du Conseil ou de l’intendance. Le métier seul permet de suivre les cours publics.</p>}
      {read&&!f&&<p>La prévision sera disponible dès le premier cycle économique.</p>}
      {f&&<>
        <div className="cab-balance">
          <div>Disponible maintenant<strong>{money(f.available)}</strong></div>
          <div>Réservé<strong>{money(f.reserved)}</strong></div>
          <div>Solde comptable<strong>{money(f.start)}</strong></div>
        </div>
        <div className="cab-cycles">{[f.current,f.next].map((c,i)=>{
          const end=i?f.following:f.closing
          const {ferme,conditionnel}=c.groups
          return <article key={c.cycle}>
            <h3>Clôture du cycle {c.cycle}</h3>
            <strong>{money(end)}</strong>
            <p>Recettes fermes {money(ferme.recette)} · Charges fermes {money(ferme.charge)}</p>
            <small>Hors solde · Recettes possibles {money(conditionnel.recette)} · Charges possibles {money(conditionnel.charge)}</small>
            {end<0?<p className="notice">Déficit prévu de {money(-end)}.</p>:end<conditionnel.charge&&<p className="notice">Sans recettes supplémentaires, les charges possibles dépasseraient ce solde de {money(conditionnel.charge-end)}.</p>}
          </article>
        })}</div>
        <details><summary>Stocks disponibles par dépôt</summary>
          {materials.map(k=>{
            const depots=stock.filter(s=>s.resource===k)
            return <p key={k}><b>{names[k]}</b> · {depots.map(s=>(s.name??'Dépôt')+' · '+s.available+' u. libres sur '+s.total).join(' / ')||'Aucun stock'}</p>
          })}
        </details>
        <p><a href={home}>Budget détaillé et limites de la prévision</a> · <a href={home+'&salon=journal'}>Journal des opérations</a></p>
      </>}
    </div>
    {contracts&&<div className="panel">
      <h2 id="engagements">Engagements commerciaux</h2>
      {data.shortages.map(x=><p className="notice" key={x.resource+x.fief}>
        <b>Cycle {x.cycle} · {x.place} · {names[x.resource]}</b><br/>
        Il manque {x.missing} u. avant production. Les ventes prévues demandent {x.units} u. pour {x.free} disponibles à ce dépôt.
      </p>)}
      {!manage&&<p>Consultation et négociation selon vos droits. Seul un mandataire peut engager la Maison.</p>}
      {tasks.map(t=><a key={t.id} className="cab-task" href={t.href} data-urgent={t.priority===0}>
        <b>{t.label}</b><span>{t.detail}</span></a>)}
      {!tasks.length&&<p>Aucun contrat privé à suivre pour ce cycle ou le suivant.</p>}
      {manage&&<details><summary>Ordres d’achat ({orders.length}) et offres de vente ({offers.length}) en cours</summary>
        {orders.map(o=><p key={o.id}><a href="/jeu/comptoirs#ordres">Achat · {names[o.resource as Material]} · {o.quantity} u. · {o.depot??'Dépôt indisponible'} · {o.price} C réservés</a></p>)}
        {offers.map(o=><p key={o.id}><a href="/jeu/comptoirs#offres">Vente · {names[o.resource as Material]} · {o.quantity} u. · {o.name} · {o.price} C demandés</a></p>)}
        {!orders.length&&!offers.length&&<p>Aucun ordre ni offre en cours.</p>}
      </details>}
      <p><a href="/jeu/comptoirs#contrats">Négocier un contrat privé</a></p>
    </div>}
    <h2 id="cours-publics">Cours publics des matières</h2>
    <Quotes history={data.quotes}/>
    <a className="button" href="/jeu/comptoirs">Ouvrir la Bourse galactique</a>
  </section>
}
