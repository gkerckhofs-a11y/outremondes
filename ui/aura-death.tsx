import { auraEnabled } from '../lib/aura'
import { pendingDeathRequests } from '../lib/aura-death'
import { pool, type Actor } from '../lib/db'
import { notFound } from 'next/navigation'
import { Area, Btn, Empty, Form, Page, Panel } from './shared'

export async function DeathOffice({a}:{a:Actor}) {
  const db=pool()
  const requests=await pendingDeathRequests(db,a)
  if(!await auraEnabled(db))notFound()
  return <Page title="Décès et Nexus" kicker="Régie de l’Imperium">
    <p><a href="/regie">Retour à la Régie</a></p>
    <Panel title="Demandes de reconnaissance">
      {!requests.length && <Empty>Aucune demande en attente.</Empty>}
      {requests.map(r=><div className="article" key={r.id}>
        <h3>{r.name} · {r.house}</h3>
        <p>Demandé le {new Date(r.requested_at).toLocaleString('fr-BE')}. Aura au compte : {r.aura} I.</p>
        {r.note && <p>Contexte communiqué par le joueur : {r.note}</p>}
        <p>La reconnaissance clôt définitivement le Nexus et retourne son solde au Souffle. Les mises déjà déposées restent dans les scrutins. Vérifiez le dossier avant de décider.</p>
        <Form action="aura-deces" back="/regie/nexus" values={{demande:r.id}}>
          <Area label="Motif de la décision (10 à 1 000 caractères)" name="motif" max={1000} required/>
          <div className="actions"><Btn choice="reconnaitre">Reconnaître le décès</Btn><Btn quiet choice="refuser">Refuser</Btn></div>
        </Form>
      </div>)}
    </Panel>
  </Page>
}
