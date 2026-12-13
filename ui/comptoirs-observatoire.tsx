import {pool,type Actor} from '../lib/db'
import {observatoryDesk} from '../lib/comptoirs-observatoire'
import {comptoirOfficePath} from '../lib/comptoirs-rules'
import {Btn,Empty,Panel,Select} from './shared'
const fmt=(n:unknown)=>Number(n||0).toLocaleString('fr-BE',{maximumFractionDigits:2})
export async function Observatory({a,cycle}:{a:Actor;cycle:string}){
 const n=/^[1-9]\d{0,8}$/.test(cycle||'')?Number(cycle):null,d=await observatoryDesk(pool(),a,n)
 return <>
 <Panel title="Observatoire des échanges par cycle">
  <form className="form" action={comptoirOfficePath} method="get"><input name="vue" type="hidden" value="observatoire"/><Select name="cycle" label="Période" items={d.cycles.map(c=>[String(c.number),'Cycle '+c.number+' · '+c.state])} empty="Tous les cycles" value={n?String(n):''}/><Btn>Afficher</Btn></form>
  <p>Transactions de biens réalisées, hors dons, apports, réservations, prêts et remboursements. Les achats et reventes constituent des ventes distinctes. Les opérations sans cycle identifiable restent dans la période globale.</p>
  {!d.totals.length?<Empty>Aucune vente dans la période.</Empty>:<div style={{overflowX:'auto'}}><table><thead><tr><th>Cycle</th><th>Canal</th><th>Transactions</th><th>Unités</th><th>Crédits</th></tr></thead><tbody>{d.totals.map(t=><tr key={String(t.cycle)+t.channel}><td>{t.cycle??'Hors cycle'}</td><td>{t.channel}</td><td>{fmt(t.transactions)}</td><td>{fmt(t.units)}</td><td>{fmt(t.credits)} C</td></tr>)}</tbody></table></div>}
 </Panel>
 <Panel title="Prix unitaires réellement observés">
  <p>Prix moyen pondéré = crédits échangés / unités échangées. Minima et maxima des prix par lot rapportés à l’unité. Aucun tarif imposé au marché.</p>
  {!d.prices.length?<Empty>Aucun prix constaté.</Empty>:<div style={{overflowX:'auto'}}><table><thead><tr><th>Référence</th><th>Ventes</th><th>Unités</th><th>Min.</th><th>Moy.</th><th>Max.</th></tr></thead><tbody>{d.prices.map(t=><tr key={t.number}><td>{t.name}</td><td>{fmt(t.sales)}</td><td>{fmt(t.units)}</td><td>{fmt(t.minimum)} C</td><td>{fmt(t.average)} C</td><td>{fmt(t.maximum)} C</td></tr>)}</tbody></table></div>}
 </Panel>
 <Panel title="Production réellement achevée">{!d.production.length?<Empty>Aucune fabrication V6.0 achevée.</Empty>:<div style={{overflowX:'auto'}}><table><thead><tr><th>Cycle</th><th>Recette</th><th>Travaux</th><th>Unités</th><th>Aura</th></tr></thead><tbody>{d.production.map(t=><tr key={t.cycle+'-'+t.name}><td>{t.cycle}</td><td>{t.name}</td><td>{fmt(t.jobs)}</td><td>{fmt(t.units)}</td><td>{fmt(t.aura)}</td></tr>)}</tbody></table></div>}</Panel>
 <Panel title="Engagements en cours · toutes périodes"><p>{fmt(d.exposures?.contracts)} commande(s) ou contrat(s) non clos · {fmt(d.exposures?.committed)} C de prestations non livrées · {fmt(d.exposures?.deposits)} dépôt(s)-vente · {fmt(d.exposures?.collective_lots)} lot(s) collectifs.</p><p>{fmt(d.exposures?.loans)} prêt(s) à rembourser · {fmt(d.exposures?.outstanding)} C restant dus · {fmt(d.exposures?.defaults)} défaut(s) enregistrés · {fmt(d.exposures?.transmissions)} transmission(s) de savoir réalisées.</p></Panel>
 <Panel title="Signaux d’approvisionnement · toutes périodes"><p>Les stocks impériaux épuisés et les demandes non satisfaites sont des signaux à examiner, pas une preuve automatique de pénurie sur tout le marché.</p><p>{d.emptyStocks.length} référence(s) ouvertes à la vente dont le stock est nul.</p>{d.emptyStocks.length>0&&<ul>{d.emptyStocks.map(x=><li key={x.number}>{x.name}</li>)}</ul>}{d.demand.length>0&&<div style={{overflowX:'auto'}}><table><thead><tr><th>Référence recherchée</th><th>Demande non livrée</th><th>Stock impérial</th></tr></thead><tbody>{d.demand.map(x=><tr key={x.number}><td>{x.name}</td><td>{fmt(x.requested)}</td><td>{x.selling?fmt(x.stock):'Hors vente'}</td></tr>)}</tbody></table></div>}</Panel>
 <Panel title="Récoltes sous concession">{!d.harvests.length?<Empty>Aucune récolte enregistrée sous concession.</Empty>:<ul>{d.harvests.map(x=><li key={x.cycle}>Cycle {x.cycle} · {fmt(x.finds)} collecte(s) · {fmt(x.gross)} unité(s) brutes · {fmt(x.levy)} de quote-part · {fmt(x.net)} nettes</li>)}</ul>}</Panel>
 </>
}
