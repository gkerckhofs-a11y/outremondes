import {campaignHealth} from '../lib/campaign-health'
import {pool,type Actor} from '../lib/db'
import {Panel} from './shared'

export async function CampaignHealth({a}:{a:Actor}){
 const s=await campaignHealth(pool(),a)
 return <Panel title="Santé de la campagne" id="sante-campagne">
  <h3>Accueil et présence</h3>
  <p>{s.active} personnages actifs sur des comptes joueurs non suspendus. Pour {s.quiet}, le dernier passage enregistré sur l’accueil du Nexus remonte à plus de 15 jours. Pour {s.unknown}, aucun passage n’est encore enregistré.</p>
  <p>En attente depuis plus de 72 heures · {s.totals.candidatures} candidatures en Maison et {s.totals.requests} demandes en institution.</p>
  <details className="record"><summary>Maisons sans titulaire actif ({s.houses.length})</summary><p>{s.houses.join(' · ')||'Aucune'}</p><a href="/regie/casting">Ouvrir le casting</a></details>
  <details className="record"><summary>Institutions sans administrateur actif ({s.institutions.length})</summary><p>{s.institutions.join(' · ')||'Aucune'}</p><a href="/institutions">Voir les institutions</a></details>
  <details className="record"><summary>Métiers sans joueur actif ({s.jobs.filter(j=>!j.count).length}) et répartition</summary>
    <ul>{s.jobs.sort((x,y)=>x.count-y.count).map(j=><li key={j.name}>{j.name} · {j.count}</li>)}</ul>
  </details>
  <h3>Vie de la campagne</h3>
  <p>Sur les 15 derniers jours · {s.totals.diplomacy} dossiers d’alliance ou de serment créés et {s.totals.orders} ordres militaires déposés encore au registre.</p>
  <details className="record"><summary>Répartition des crédits et de l’Aura</summary>
    <p>Part du plus grand solde personnel dans le total des soldes positifs des joueurs actifs, réservations comprises.</p>
    {['C','I'].map(r=><p key={r}>{r==='C'?'Crédits':'Aura'} · {!s.balances.some(b=>b.resource===r)?'Aucun solde positif':String(s.balances.find(b=>b.resource===r)?.share).replace('.',',')+' %'}</p>)}
  </details>
 </Panel>
}
