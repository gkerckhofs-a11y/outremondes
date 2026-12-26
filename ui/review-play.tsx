import { pool, type Actor } from '../lib/db'
import { reviewPersonas, reviewRecipient } from '../lib/review-personas'
import { reviewMailbox, reviewPath, reviewRegistrationMailbox } from '../lib/review-mail'
import { notFound } from 'next/navigation'
import { Btn, Form, LinkBtn, Page, Panel } from './shared'
export async function ReviewPlay({a}:{a:Actor}){
  const db=pool()
  if(!await reviewRecipient(db,a))notFound()
  const messages=await reviewMailbox(db,a)
  const disposable=await reviewRegistrationMailbox(db,a)
  return <Page title="Démonstration Google Play" kicker="Campagne fictive">
    <Panel title="Explorer les fonctions">
      <p>Cette campagne ne contient que des personnages fictifs. L’Oracle et le courrier sont simulés localement. Les crédits et les offres du jeu ne représentent pas d’argent réel.</p>
      <div className="actions"><LinkBtn href="/jeu">Nexus</LinkBtn><LinkBtn href="/jeu/oracle">Oracle</LinkBtn><LinkBtn href="/jeu/professions">Comptoirs professionnels</LinkBtn><LinkBtn href="/compte">Mon compte</LinkBtn></div>
    </Panel>
    <Panel title="Personnages de revue">
      <p>Pour essayer un autre métier ou un mandat, déconnectez-vous puis connectez-vous avec une adresse de la liste et le même mot de passe de démonstration fourni à Google Play. Les conditions doivent être acceptées par chaque personnage. Aucun rôle de Régie n’est accordé.</p>
      <details><summary>Choisir parmi les {reviewPersonas.length} personnages fictifs</summary>
        <ul>{reviewPersonas.map(p=><li key={p.key}><strong>{p.name}</strong>{p.roles.length>0?' · '+p.roles.join(', '):''}{p.guild?' · guilde '+p.guild:''}<p><code>{p.email}</code></p></li>)}</ul>
      </details>
      <Form action="déconnexion" back={reviewPath}><Btn quiet>Se déconnecter pour changer de personnage</Btn></Form>
    </Panel>
    <Panel title="Courrier de démonstration">
      <p>Voici les messages générés localement pour ce compte uniquement. Aucun courriel réel n’est envoyé ; les liens confidentiels sont masqués.</p>
      <Form action="revue-courrier" back={reviewPath}><Btn>Générer un courriel de démonstration</Btn></Form>
      {!messages.length&&<p>Aucun message dans le courrier simulé.</p>}
      {messages.map((m,i)=><section className="record" key={m.date+i}><h3>{m.subject}</h3><p style={{whiteSpace:'pre-wrap'}}>{m.body}</p></section>)}
    </Panel>
    {disposable&&<Panel title="Essayer l’inscription et la récupération">
      <p>Ne testez pas la réinitialisation sur un compte partagé. Utilisez exclusivement cette adresse fictive réservée : <code>{disposable.address}</code>. Après l’inscription ou la demande de récupération, revenez ici avec le compte principal de revue pour ouvrir le lien simulé.</p>
      <div className="actions"><LinkBtn href={'/inscription?revue='+encodeURIComponent(disposable.address)}>Essayer une inscription</LinkBtn><LinkBtn quiet href="/mot-de-passe-oublie">Essayer un mot de passe oublié</LinkBtn></div>
      {disposable.messages.map((m,i)=><section className="record" key={m.date+i}><h3>{m.subject}</h3><p style={{whiteSpace:'pre-wrap'}}>{m.body}</p>{m.link&&<a href={m.link}>Ouvrir le lien local de test</a>}</section>)}
    </Panel>}
  </Page>
}
