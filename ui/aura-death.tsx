import { MajorAchievementOffice } from './major-achievements'
import {businessEnabled,businessOfficePath} from '../lib/comptoirs-business-rules'
import { auraEnabled } from '../lib/aura'
import { pendingDeathRequests } from '../lib/aura-death'
import { auraOffice } from '../lib/aura-office'
import { pool, type Actor } from '../lib/db'
import { notFound } from 'next/navigation'
import { Area, Btn, Empty, Form, Page, Panel, type Search } from './shared'
import { RpAuraGrants } from './rp-aura'
import { economyTest } from '../lib/economy-ledger'

export async function DeathOffice({a,q={}}:{a:Actor;q?:Search}) {
  const db=pool()
  if(!await auraEnabled(db))notFound()
  const [requests,overview]=await Promise.all([pendingDeathRequests(db,a),auraOffice(db,a)])
  const grants = await economyTest(db)
  return <Page title="Décès et Nexus" kicker="Régie de l’Imperium">
    <p><a href="/regie">Retour à la Régie</a>{businessEnabled()&&<> · <a href={businessOfficePath}>Successions et testaments</a></>}</p>
    {grants && <p><a href="/regie/nexus?vue=attribution#attribution">Attribuer de l’Aura</a></p>}
    {grants && q.vue==='attribution' && <RpAuraGrants a={a} q={q}/>}
    <Panel title="Circulation de l’Aura · registre privé">
      <p>{overview.flows.created} points créés · {overview.flows.consumed} points retournés au Souffle ou engagés · {overview.holders.held} points détenus.</p>
      <p>{overview.holders.reserved} points réservés parmi {overview.holders.people} portefeuilles créditeurs. {overview.flows.transferred} points transmis entre personnages depuis l’ouverture du registre.</p>
      {overview.concentrations.length>0&&<details><summary>Concentrations · dix réserves les plus élevées</summary>
        <ol>{overview.concentrations.map(row=><li key={row.id}>{row.name} · {row.house} · {row.aura} points d’Aura</li>)}</ol>
      </details>}
      <p><small>Les transferts portent sur des points existants. Le total des points détenus inclut les réservations.</small></p>
    </Panel>
    {overview.duties.length>0&&<Panel title="Suivi des actes officiels">
      <ul>{overview.duties.map(row=><li key={[row.cycle,row.person,row.action,row.reference].join('/')}>
        Cycle {row.cycle} · {row.name} · {row.action} · {row.reference} · {row.awarded ? 'Prime du cycle versée' : row.cycle_state==='publié' ? 'Cycle clos sans versement' : 'Prime du cycle en attente'}
      </li>)}</ul>
    </Panel>}
    <MajorAchievementOffice a={a}/>
    <Panel title="Demandes de reconnaissance">
      {!requests.length && <Empty>Aucune demande en attente.</Empty>}
      {requests.map(r=><div className="article" key={r.id}>
        <h3>{r.name} · {r.house}</h3>
        <p>Demandé le {new Date(r.requested_at).toLocaleString('fr-BE')}. Aura au compte : {r.aura} points.</p>
        {r.note && <p>Contexte communiqué par le joueur : {r.note}</p>}
        <p>La reconnaissance clôt définitivement le Nexus et rend son solde au Souffle. Les mises déjà déposées restent dans les scrutins. Vérifiez le dossier avant de décider.</p>
        <Form action="aura-deces" back="/regie/nexus" values={{demande:r.id}}>
          <Area label="Motif de la décision (10 à 1 000 caractères)" name="motif" max={1000} required/>
          <div className="actions"><Btn choice="reconnaitre">Reconnaître le décès</Btn><Btn quiet choice="refuser">Refuser</Btn></div>
        </Form>
      </div>)}
    </Panel>
  </Page>
}
