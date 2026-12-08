import { catalogue } from '../lib/catalogue'
import copy from '../data/portail-public.json'
import { Emblem, Area, Btn, Form, Input, LinkBtn, Page, Panel } from './shared'
import type { Actor } from '../lib/db'

const art='/art/fresques/'

export function PortalHome({ actor, strategyReady }: { actor: Actor|null; strategyReady:boolean }) {
  const [intro,...opening]=copy.intro,[meeting,...meet]=copy.meet,[online,...during]=copy.online
  const [place,...roles]=copy.place,[begin,...welcome]=copy.begin
  const activities=meet.filter(line=>line.startsWith('•')).map(line=>line.replace(/^•\s+/,''))
  return <main id="contenu" className="portal-home">
    <section className="portal-hero">
      <picture>
        <source media="(max-width: 720px)" srcSet={art+'galerie-de-solance-lecture.webp'}/>
        <img src={art+'galerie-de-solance.webp'} alt="La cour impériale dans une galerie de Solance." fetchPriority="high"/>
      </picture>
      <div className="wrap portal-hero-content">
        <h1>Les Complaintes d’Outreciel</h1>
        <p className="portal-tagline">Votre histoire ne s’arrête pas à la fin d’une rencontre.</p>
        <h2>{intro}</h2>
        {opening.map(line=><p key={line}>{line}</p>)}
        <div className="actions">
          <LinkBtn href="/decouvrir">Découvrir l’aventure</LinkBtn>
          <LinkBtn quiet href={actor?'/accueil':'/inscription'}>{actor?'Ouvrir mon espace':'Rejoindre l’aventure'}</LinkBtn>
        </div>
      </div>
    </section>
    <section className="wrap section portal-section">
      <h2>{meeting}</h2>
      <div className="portal-split">
        <div>
          {meet.filter(line=>!line.startsWith('•')).slice(0,3).map(line=><p key={line}>{line}</p>)}
          <ul>{activities.map(line=><li key={line}>{line}</li>)}</ul>
          {meet.filter(line=>!line.startsWith('•')).slice(3).map(line=><p key={line}>{line}</p>)}
        </div>
        <div className="portal-pictures">
          <Scene name="banquet-des-delegations" alt="Un banquet dans une salle éclairée aux bougies."/>
          <Scene name="accord-sous-les-sceaux" alt="Des délégations concluent un accord autour d’une table."/>
        </div>
      </div>
    </section>
    <section className="portal-online">
      <div className="wrap section portal-section">
        <h2>{online}</h2>
        <div className="portal-split">
          <div>
            {during.map(line=><p key={line}>{line}</p>)}
            {!strategyReady&&<p className="notice">Les campagnes de la Table de guerre sont à venir. Les aperçus montrent une partie de démonstration.</p>}
          </div>
          <div className="portal-pictures">
            <figure><img width={1000} height={680} src="/art/portail/table-de-guerre.webp" loading="lazy" decoding="async" alt="Table de guerre de démonstration avec les systèmes et leurs liaisons."/><figcaption>Table de guerre · Campagne de démonstration</figcaption></figure>
            <figure><img width={1000} height={680} src="/art/portail/terminal.webp" loading="lazy" decoding="async" alt="Terminal de démonstration avec le résumé des activités d’un personnage."/><figcaption>Terminal · Personnage de démonstration</figcaption></figure>
          </div>
        </div>
      </div>
    </section>
    <section className="wrap section portal-section">
      <h2>{place}</h2>
      <div className="portal-split"><div>{roles.map(line=><p key={line}>{line}</p>)}</div>
        <div className="portal-pictures"><Scene name="chemins-de-la-chevalerie" alt="Les chevaliers de l’Imperium en grand costume."/><Scene name="bal-sous-les-etoiles" alt="Un bal de la noblesse impériale sous les étoiles."/></div>
      </div>
      <div className="house-row">{catalogue.houses.map(h=><a className="house-cell" key={h.id} href={'/maisons/'+h.id}>
        <Emblem id={h.id} name={h.name}/><b>{h.name}</b><small>{h.home}</small></a>)}</div>
      <div className="actions"><LinkBtn href="/maisons">Explorez les Maisons</LinkBtn><LinkBtn quiet href="/atlas">Parcourez les mondes d’Outreciel</LinkBtn></div>
    </section>
    <section className="wrap section portal-welcome">
      <h2>{begin}</h2>
      {welcome.map(line=><p key={line}>{line}</p>)}
      <div className="actions">
        <LinkBtn quiet href="/atlas">Découvrir l’univers</LinkBtn><LinkBtn quiet href="/decouvrir">Découvrir le jeu</LinkBtn>
        <LinkBtn href={actor?'/accueil':'/inscription'}>Commencer mon histoire</LinkBtn>
      </div>
    </section>
  </main>
}

function Scene({name,alt}:{name:string;alt:string}) {
  return <img className="portal-scene" src={art+name+'-lecture.webp'} alt={alt} loading="lazy" decoding="async"/>
}

const discovery = [
  ['Qu’est-ce qu’un GN ?', 'Dans un jeu de rôle grandeur nature, vous incarnez un personnage et jouez vos scènes avec les autres participants. Vous pouvez commencer par une conversation, une invitation à dîner ou une rencontre diplomatique.'],
  ['Comment l’histoire continue-t-elle en ligne ?', 'Entre les rencontres, échangez des missives, discutez des choix de votre Maison et développez votre personnage. Les décisions et les alliances prises en ligne donnent matière à de nouvelles rencontres.'],
  ['Pourquoi rejoindre une Maison ?', 'Votre personnage appartient à une Maison. Elle vous donne des compagnons, des responsabilités et des raisons de rencontrer les autres. Vous pouvez rejoindre une Maison qui recrute ou rassembler vos proches pour en fonder une.'],
  ['Que puis-je vivre ?', 'Imaginez une négociation dans un jardin, un banquet dans une auberge, un conseil de guerre dans un salon ou un bal dans un château. Diplomates, chevaliers, artistes, marchands et savants façonnent l’Imperium à leur manière.'],
  ['Comment m’inscrire ?', 'Créez un compte gratuit et confirmez votre adresse électronique. Vous pourrez explorer les Maisons et choisir comment faire vos premiers pas.'],
] as const

export function Discover() {
  return <Page title="Découvrir Outreciel" intro="Un jeu de rôle grandeur nature qui continue entre les rencontres.">
    {discovery.map(([title,text])=><Panel key={title} title={title}><p>{text}</p></Panel>)}
    <div className="actions"><LinkBtn quiet href="/maisons">Explorer les Maisons</LinkBtn><LinkBtn quiet href="/atlas">Parcourir l’Atlas</LinkBtn><LinkBtn href="/inscription">Rejoindre l’aventure</LinkBtn></div>
  </Page>
}

export function Contact({ signedIn = false }: { signedIn?: boolean }) {
  return <Page title="Contacter l’organisation" intro="Une question sur Outreciel ou ses rencontres ? Écrivez au Ludificateur.">
    <Panel title="Proposer un événement">
      <p>Les joueurs peuvent soumettre une rencontre à la Régie pour les Rendez-vous RP.</p>
      {signedIn ? <LinkBtn href="/contact?vue=proposer">Proposer un événement</LinkBtn> :
        <LinkBtn href="/connexion?suite=%2Fcontact%3Fvue%3Dproposer">Se connecter pour proposer un événement</LinkBtn>}
    </Panel>
    <Panel title="Votre message">
      <Form action="contact" back="/contact">
        <Input label="Nom ou pseudonyme" name="nom" max={80} required/>
        <Input label="Adresse de réponse" name="email" type="email" max={254} required/>
        <Input label="Objet" name="objet" max={120} required/>
        <Area label="Message" name="message" max={4000} required/>
        <div hidden><label>Site internet<input type="text" name="site" tabIndex={-1} autoComplete="off"/></label></div>
        <p>L’organisation utilise ces informations pour traiter votre message et vous répondre. <a href="/confidentialite">Politique de confidentialité</a></p>
        <Btn>Envoyer mon message</Btn>
      </Form>
    </Panel>
  </Page>
}
