import { EditorialImage } from './editorial-art'
import { extraArt } from '../lib/editorial-art'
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

export function PortalHome({ actor }: { actor: Actor | null }) {
  const { hero, play, empire, destinies, houses, start, intent } = copy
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
            <LinkBtn quiet={!!actor} href="/premiers-pas">Découvrir Outreciel</LinkBtn>
            <LinkBtn quiet={!actor} href={destination}>{invitation}</LinkBtn>
          </div>
          <p className="portal-access">{hero.access}</p>
        </div>
      </div>
    </section>

    <section id="note-intention" className="portal-light portal-chapter portal-intent" aria-labelledby="titre-intention">
      <div className="portal-frame">
        <h2 id="titre-intention">{intent.title}</h2>
        <div className="portal-diptych">
          <div>
            <h3>{intent.meeting.title}</h3>
            <Paragraphs lines={intent.meeting.intro}/>
            <ul>{intent.meeting.examples.map(example => <li key={example}>{example}</li>)}</ul>
            <p>{intent.meeting.conclusion}</p>
          </div>
          <div>
            <h3>{intent.online.title}</h3>
            <Paragraphs lines={intent.online.text}/>
          </div>
        </div>
        <p className="portal-transition">{intent.online.conclusion}</p>
        <div className="actions portal-intent-more"><LinkBtn quiet href="/lettre-intention">En savoir plus</LinkBtn></div>
      </div>
    </section>

    <section className="portal-light portal-chapter" aria-labelledby="titre-jeu">
      <div className="portal-frame">
        <h2 id="titre-jeu">{play.title}</h2>
        <div className="portal-diptych">
          <Fresco name="banquet-diplomatique" width={960} sizes="(max-width: 760px) 94vw, 48vw"
            alt="Des convives échangent autour d’une table dans un salon impérial."/>
          <div>
            <h3>{play.meeting.title}</h3>
            <Paragraphs lines={play.meeting.text}/>
            <h3>{play.nexus.title}</h3>
            <Paragraphs lines={play.nexus.text}/>
          </div>
        </div>
        <div className="portal-transition">
          <p>{play.transition}</p>
        </div>
      </div>
    </section>

    <section className="portal-dark portal-empire" aria-labelledby="titre-empire">
      <div className="portal-frame portal-empire-layout">
        <div>
          <p className="portal-date">{empire.date}</p>
          <h2 id="titre-empire">{empire.title}</h2>
          <figure className="portal-empire-fresco"><EditorialImage art={extraArt.crepuscule} kind="cover" alt={extraArt.crepuscule.alt}/></figure>
        </div>
        <div>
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
        <figure className="portal-feature-fresco"><EditorialImage art={extraArt.destinees} kind="cover" alt={extraArt.destinees.alt}/></figure>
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
        <figure className="portal-feature-fresco"><EditorialImage art={extraArt.maisons} kind="cover" alt={extraArt.maisons.alt}/></figure>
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
        <figure className="portal-feature-fresco"><EditorialImage art={extraArt.appel} kind="cover" alt={extraArt.appel.alt}/></figure>
        <ol className="portal-steps">
          {start.steps.map(({ title, text }, index) => <li key={title}>
            <span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{text}</p>
          </li>)}
        </ol>
        <div className="actions"><LinkBtn href="/premiers-pas">Lire le guide des premiers pas</LinkBtn><LinkBtn quiet href={destination}>{invitation}</LinkBtn></div>
        <p className="portal-access">{start.access}</p>
        <p><a href="/contact">Écrire à l’organisation</a></p>
      </div>
    </section>
  </main>
}

export function IntentLetter() {
  const { letter } = copy
  return <main id="contenu" className="portal-letter">
    <article aria-labelledby="titre-lettre">
      <header className="portal-letter-header">
        <h1 id="titre-lettre">{letter.title}</h1>
        <p>{letter.subtitle}</p>
      </header>
      <div className="portal-letter-body">
        <figure className="portal-feature-fresco"><EditorialImage art={extraArt.terrasse} kind="cover" alt={extraArt.terrasse.alt}/></figure>
        <Paragraphs lines={letter.opening}/>
        {letter.sections.map(section => <section key={section.title}>
          <h2>{section.title}</h2>
          <Paragraphs lines={section.text}/>
          {section.emphasis && <p className="portal-letter-emphasis"><strong>{section.emphasis}</strong></p>}
        </section>)}
        <footer className="portal-letter-signature">
          <p><strong>{letter.signature.name}</strong></p>
          <p><em>{letter.signature.role}</em></p>
        </footer>
        <section className="portal-letter-postscript" id="postscriptum-ia" aria-labelledby="titre-postscriptum-ia">
          <h2 id="titre-postscriptum-ia">{letter.postscript.title}</h2>
          <Paragraphs lines={letter.postscript.text}/>
          <p className="portal-letter-emphasis"><strong>{letter.postscript.emphasis}</strong></p>
        </section>
        <div className="actions"><LinkBtn quiet href="/#note-intention">Retour à l’accueil</LinkBtn></div>
      </div>
    </article>
  </main>
}

const discovery = [
  ['La lettre scellée', 'Votre Maison brigue cette place pour sa cartographe. On vous confie une lettre à remettre au capitaine avant le départ. Lorsque vous arrivez dans la salle du Conseil, son fauteuil est vide.'],
  ['Le prix d’une faveur', 'Une émissaire vous prend à part. Elle sait où trouver le capitaine. En échange, elle voudrait être la première à consulter les cartes au retour de l’expédition. Jusqu’où pouvez-vous engager la parole de votre Maison ?'],
  ['Une missive dans le Nexus', 'À l’aube, un message vous attend dans votre Nexus. « Le capitaine me reçoit dans une heure. Que dois-je lui dire ? » Vous avez encore le temps de consulter votre Conseil. Ou d’écrire directement à la cartographe.'],
] as const

export function Discover({ signedIn = false }: { signedIn?: boolean }) {
  return <Page title="Découvrir Outreciel" kicker="Aux confins de l’Imperium"
    intro="Demain, un équipage franchira une Porte du Ciel. Il reste une place à bord.">
    <div className="portal-discovery">
      <figure className="portal-discovery-fresco">
        <Fresco name="salle-de-guerre" width={1280} sizes="(max-width: 860px) 94vw, 48vw"
          alt="Des officiers et des diplomates réunis autour d’une carte des étoiles."/>
        <figcaption>Le Conseil se réunit autour de la carte des Portes.</figcaption>
      </figure>
      <div className="portal-scenes">
        {discovery.map(([title,text],i)=><section className="portal-scene-illustrated" key={title}>
          <EditorialImage art={[extraArt.lettre,extraArt.faveur,extraArt.missive][i]} kind="thumb"/>
          <div><h2>{title}</h2><p>{text}</p></div>
        </section>)}
      </div>
    </div>
    <section className="portal-invitation">
      <h2>Et vous, qui serez-vous ?</h2>
      <p>Porterez-vous la lettre, tracerez-vous les cartes ou prendrez-vous le commandement du vaisseau ? Choisissez une Maison et un métier. Le reste se décidera au fil des rencontres.</p>
      <div className="actions">
        <LinkBtn href="/premiers-pas">Premiers pas</LinkBtn>
        <LinkBtn quiet href="/maisons">Explorer les Maisons</LinkBtn>
        <LinkBtn quiet href="/atlas">Parcourir l’Atlas</LinkBtn>
        {signedIn ? <LinkBtn href="/accueil">Ouvrir mon espace</LinkBtn> : <LinkBtn href="/inscription">Rejoindre l’aventure</LinkBtn>}
      </div>
    </section>
  </Page>
}

export function Contact({ signedIn = false }: { signedIn?: boolean }) {
  return <Page title="Contacter l’organisation" intro="Écrivez au Ludificateur pour toute question sur Outreciel ou pour préparer une rencontre.">
    <div className="portal-contact">
      <Panel title="Votre message">
        <Form action="contact" back="/contact">
          <Input label="Nom ou pseudonyme" name="nom" max={80} required/>
          <Input label="Adresse de réponse" name="email" type="email" max={254} required/>
          <Input label="Objet" name="objet" max={120} required/>
          <Area label="Message" name="message" max={4000} required/>
          <div hidden><label>Site internet<input type="text" name="site" tabIndex={-1} autoComplete="off"/></label></div>
          <p>L’organisation utilise ces informations pour vous répondre. <a href="/confidentialite">Politique de confidentialité</a></p>
          <Btn>Envoyer mon message</Btn>
        </Form>
      </Panel>
      <Panel title="Organiser une rencontre">
        <EditorialImage art={extraArt.contact}/>
        <p>Un conseil de Maison, un bal, un banquet… Soumettez votre invitation à la Régie pour la faire inscrire au calendrier.</p>
        {signedIn ? <LinkBtn href="/rencontres?vue=proposer">Proposer une rencontre</LinkBtn> :
          <LinkBtn href="/connexion?suite=%2Frencontres%3Fvue%3Dproposer">Se connecter pour proposer une rencontre</LinkBtn>}
      </Panel>
    </div>
  </Page>
}
