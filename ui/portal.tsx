import { catalogue } from '../lib/catalogue'
import copy from '../data/portail-public.json'
import { Emblem, Area, Btn, Form, Input, LinkBtn, Page, Panel } from './shared'
import type { Actor } from '../lib/db'

const art = '/art/portail/v510/'
const portraits = [
  { src: '/art/chevalier.webp', alt: 'Une chevalière en uniforme de parade.', width: 751, height: 1000 },
  { src: '/art/metiers/diplomate.webp', alt: 'Une diplomate, une missive à la main.', width: 660, height: 825 },
  { src: '/art/metiers/explorateur.webp', alt: 'Une exploratrice déplie une carte au-dessus d’une vallée.', width: 660, height: 825 },
]

function Fresco({ name, width, sizes, alt }: { name: string; width: 960 | 1280; sizes: string; alt: string }) {
  const path = art + name
  return <img src={path + '-' + width + '.webp'} srcSet={path + '-640.webp 640w, ' + path + '-' + width + '.webp ' + width + 'w'}
    sizes={sizes} width={width} height={Math.round(width * 941 / 1672)} alt={alt} loading="lazy" decoding="async"/>
}

function Paragraphs({ lines }: { lines: string[] }) {
  return lines.map(line => <p key={line}>{line}</p>)
}

export function PortalHome({ actor, strategyReady }: { actor: Actor | null; strategyReady: boolean }) {
  const { hero, play, empire, destinies, houses, start } = copy
  const destination = actor ? '/accueil' : '/inscription'
  const invitation = actor ? 'Ouvrir mon espace' : 'Rejoindre l’aventure'
  return <main id="contenu" className="portal-home">
    <section className="portal-hero" aria-labelledby="titre-portail">
      <img className="portal-panorama" src={hero.image}
        srcSet={art + 'galerie-imperiale-640.webp 640w, ' + art + 'galerie-imperiale-960.webp 960w, ' + hero.image + ' 1600w'}
        sizes="(max-width: 760px) 100vw, 72vw" width={1600} height={900}
        alt="La cour impériale sur une terrasse ouverte sur les planètes et les Portes du Ciel." fetchPriority="high"/>
      <div className="portal-frame portal-hero-content">
        <div className="portal-hero-copy">
          <h1 id="titre-portail">{hero.title}</h1>
          <p className="portal-tagline">{hero.tagline}</p>
          <Paragraphs lines={hero.text}/>
          <div className="actions">
            <LinkBtn href={destination}>{invitation}</LinkBtn>
            <LinkBtn quiet href="/decouvrir">Découvrir le jeu</LinkBtn>
          </div>
          <p className="portal-access">{hero.access}</p>
        </div>
      </div>
    </section>

    <section className="portal-light portal-chapter" aria-labelledby="titre-jeu">
      <div className="portal-frame">
        <h2 id="titre-jeu">{play.title}</h2>
        <div className="portal-diptych">
          <article>
            <figure>
              <Fresco name="banquet-diplomatique" width={960} sizes="(max-width: 760px) 94vw, 48vw"
                alt="Des convives échangent autour d’une table dans un salon impérial."/>
              <figcaption>Illustration de l’univers</figcaption>
            </figure>
            <h3>{play.meeting.title}</h3>
            <Paragraphs lines={play.meeting.text}/>
          </article>
          <article>
            <figure>
              <img src="/art/portail/terminal.webp" width={1000} height={680} loading="lazy" decoding="async"
                alt="Aperçu du Nexus : activités et agenda d’un personnage de démonstration."/>
              <figcaption>Nexus · Personnage de démonstration</figcaption>
            </figure>
            <h3>{play.nexus.title}</h3>
            <Paragraphs lines={play.nexus.text}/>
          </article>
        </div>
        <div className="portal-transition">
          <p>{play.transition}</p>
          {!strategyReady && <p className="portal-demo">{play.demo}</p>}
        </div>
      </div>
    </section>

    <section className="portal-dark portal-empire" aria-labelledby="titre-empire">
      <div className="portal-frame portal-empire-layout">
        <Fresco name="crepuscule-concorde" width={960} sizes="(max-width: 760px) 94vw, 53vw"
          alt="Des dignitaires observent la cité impériale de Solance depuis les balcons du palais."/>
        <div>
          <p className="portal-date">{empire.date}</p>
          <h2 id="titre-empire">{empire.title}</h2>
          <Paragraphs lines={empire.text}/>
          <p><strong>{empire.question}</strong></p>
          <LinkBtn quiet href="/atlas">Explorer les mondes d’Outreciel</LinkBtn>
        </div>
      </div>
    </section>

    <section className="portal-light portal-chapter" aria-labelledby="titre-destinees">
      <div className="portal-frame">
        <h2 id="titre-destinees">{destinies.title}</h2>
        <div className="portal-intro"><Paragraphs lines={destinies.text}/></div>
        <div className="portal-portraits">
          {destinies.roles.map(({ title, text }, index) => <figure key={title}>
            <img {...portraits[index]} loading="lazy" decoding="async"/>
            <figcaption><h3>{title}</h3><p>{text}</p></figcaption>
          </figure>)}
        </div>
      </div>
    </section>

    <section className="portal-dark portal-chapter portal-houses" aria-labelledby="titre-maisons">
      <div className="portal-frame">
        <h2 id="titre-maisons">{houses.title}</h2>
        <div className="portal-intro"><Paragraphs lines={houses.text}/></div>
        <Fresco name="assemblee-imperiale" width={1280} sizes="(max-width: 1360px) 94vw, 1280px"
          alt="Des délégations en grand costume se réunissent sous leurs bannières."/>
        <div className="house-row">{catalogue.houses.map(h => <a className="house-cell" key={h.id} href={'/maisons/' + h.id}>
          <Emblem id={h.id} name={h.name} loading="lazy"/><b>{h.name}</b><small>{h.home}</small>
        </a>)}</div>
        <div className="actions"><LinkBtn quiet href="/maisons">Découvrir les Maisons de l’Imperium</LinkBtn></div>
      </div>
    </section>

    <section className="portal-light portal-chapter portal-start" aria-labelledby="titre-premiers-pas">
      <div className="portal-frame">
        <h2 id="titre-premiers-pas">{start.title}</h2>
        <p className="portal-intro">{start.text}</p>
        <ol className="portal-steps">
          {start.steps.map(({ title, text }, index) => <li key={title}>
            <span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{text}</p>
          </li>)}
        </ol>
        <div className="actions"><LinkBtn href={destination}>{invitation}</LinkBtn></div>
        <p className="portal-access">{start.access}</p>
        <p>Une question ? <a href="/contact">Contactez l’organisation.</a></p>
      </div>
    </section>
  </main>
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
    <figure className="portal-discovery-fresco">
      <Fresco name="salle-de-guerre" width={1280} sizes="(max-width: 1360px) 94vw, 1280px"
        alt="Des officiers et des diplomates réunis autour d’une carte des étoiles holographique."/>
      <figcaption>Un conseil de guerre dans l’Imperium · Illustration de l’univers</figcaption>
    </figure>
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
