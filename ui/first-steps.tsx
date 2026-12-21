import type { ReactNode } from 'react'
import { EditorialImage } from './editorial-art'
import { extraArt, type EditorialArt } from '../lib/editorial-art'
import { meetingAttendanceAura } from '../lib/encounter-formats'
import { LinkBtn } from './shared'

const tagline = 'Incarnez un personnage. Fondez une Maison. Bâtissez une dynastie. Écrivez l’Histoire.'
const banquet: EditorialArt = {
  src: '/art/portail/v510/banquet-diplomatique-960.webp',
  alt: 'Des convives en costume d’apparat négocient autour d’une table.',
}
const adventure: EditorialArt = {
  src: '/art/rencontres/aventure-premier-contact.webp',
  alt: 'Une expédition rencontre une population locale près de vestiges, sous la protection de soldats en casque colonial.',
}
const war: EditorialArt = {
  src: '/art/portail/v510/salle-de-guerre-1280.webp',
  alt: 'Des officiers et des diplomates réunis autour d’une carte des étoiles.',
}

function Chapter({ id, number, title, art, children }: {
  id: string; number: string; title: string; art?: EditorialArt; children: ReactNode
}) {
  return <section id={id} className={'first-steps-chapter'+(art?' first-steps-illustrated':'')} aria-labelledby={id+'-titre'}>
    <div className="first-steps-copy">
      <p className="first-steps-number" aria-hidden="true">{number}</p>
      <h2 id={id+'-titre'}>{title}</h2>
      {children}
    </div>
    {art && <figure><EditorialImage art={art} kind="cover" alt={art.alt}/></figure>}
  </section>
}

export function FirstSteps({ signedIn = false }: { signedIn?: boolean }) {
  const destination = signedIn ? '/accueil' : '/inscription'
  const invitation = signedIn ? 'Ouvrir mon espace' : 'Rejoindre l’aventure'
  return <main id="contenu" className="first-steps">
    <article className="first-steps-frame">
      <header className="first-steps-hero">
        <p className="eyebrow">Le guide pour commencer · An 612 de la Concorde</p>
        <h1>Premiers pas dans Outreciel</h1>
        <p className="first-steps-tagline">{tagline}</p>
        <p>Vous découvrez Outreciel ? Voici l’essentiel pour comprendre le jeu en quelques minutes, même si vous n’avez jamais participé à un jeu de rôle grandeur nature.</p>
        <div className="actions"><LinkBtn href="#commencer">Comment commencer ?</LinkBtn><LinkBtn quiet href={destination}>{invitation}</LinkBtn></div>
        <p className="first-steps-access">Inscription gratuite · 18 ans et plus</p>
      </header>

      <Chapter id="univers" number="01" title="Un empire parmi les étoiles" art={extraArt.crepuscule}>
        <p>Nous sommes en l’an 612 de la Concorde. L’humanité s’est dispersée parmi les étoiles grâce à de mystérieuses portes permettant de voyager entre les mondes.</p>
        <p>Six grandes Maisons ducales se partagent le pouvoir au sein de l’Imperium. Les équilibres se fragilisent, les ambitions s’éveillent et de nouvelles dynasties sont appelées à voir le jour.</p>
        <p>Outreciel mêle space opera, aristocratie, intrigues politiques, chevalerie et exploration. Vous y incarnez un personnage dont vous écrivez la destinée.</p>
        <p><a href="/decouvrir">Vivre une première scène dans l’Imperium</a></p>
        <a href="/bibliotheque/mondes">Explorer les Livres du Monde</a> · <a href="/atlas">Découvrir l’Atlas</a>
      </Chapter>

      <Chapter id="jeu-hybride" number="02" title="Une autre manière de vivre le jeu de rôle grandeur nature">
        <p>Outreciel est un jeu de rôle grandeur nature (GN) persistant et hybride. Votre personnage existe et évolue dans deux dimensions complémentaires :</p>
        <div className="first-steps-pair">
          <div><h3>Les rencontres physiques</h3><p>Retrouvez d’autres joueurs en costume pour incarner votre personnage, négocier, célébrer, conspirer ou partir à l’aventure.</p></div>
          <div><h3>Le Nexus (l’application de jeu)</h3><p>Poursuivez votre aventure en ligne entre les rencontres : envoyez des missives, exercez votre métier, développez des projets et participez à la vie de l’Imperium.</p></div>
        </div>
        <p>Vous jouez à votre rythme, selon vos envies et vos disponibilités.</p>
        <p className="first-steps-maxim">Le jeu en ligne nourrit les rencontres. Les rencontres donnent vie au jeu en ligne.</p>
      </Chapter>

      <Chapter id="personnage" number="03" title="Devenez qui vous souhaitez être" art={extraArt.destinees}>
        <p>Diplomate, chevalier, marchand, scientifique, explorateur, artiste, religieux, espion, médecin ou pirate de l’espace… Choisissez une voie de jeu, développez vos compétences, nouez des relations et poursuivez vos propres ambitions.</p>
        <p>Il n’est pas nécessaire d’être un guerrier ou un grand seigneur pour marquer l’Histoire. Chaque personnage peut contribuer au destin de l’Imperium.</p>
        <a href="/regles/metiers">Découvrir les métiers et leurs compétences</a>
      </Chapter>

      <Chapter id="aura" number="04" title="L’Aura, le moteur de vos actions">
        <p>L’Aura est une ressource personnelle qui représente votre capacité à agir et à exercer votre influence. Vous en gagnez en participant à des rencontres et en accomplissant certaines réalisations reconnues.</p>
        <div className="first-steps-aura">
          <strong>+{meetingAttendanceAura}</strong><div><h3>points d’Aura</h3><p>Pour une présence éligible à une rencontre reconnue, de salon ou d’aventure. La Régie valide la rencontre et fournit le QR de présence : au moins trois présences distinctes, un gain par personnage et par cycle.</p></div>
        </div>
        <p>L’Aura permet notamment d’engager certaines actions et compétences, de mener des projets et de peser sur des décisions politiques. Elle est distincte des crédits, la monnaie économique de l’Imperium.</p>
        <p>Les conversations, les négociations ordinaires et les échanges de missives restent libres.</p>
      </Chapter>

      <Chapter id="rencontres" number="05" title="Les rencontres, le cœur de l’aventure">
        <p>N’attendez pas un grand rassemblement pour jouer ! Outreciel encourage les joueurs à prendre l’initiative et à organiser leurs propres rencontres.</p>
        <div className="first-steps-pair first-steps-meetings">
          <div><EditorialImage art={banquet} kind="cover" alt={banquet.alt}/><h3>Les rencontres de salon</h3><p>Un conseil de Maison dans votre salon, un banquet dans une auberge, une réception diplomatique, une cérémonie, un mariage, un bal ou une réunion secrète entre amis.</p></div>
          <div><EditorialImage art={adventure} kind="cover" alt={adventure.alt}/><h3>Les rencontres d’aventure</h3><p>Explorez une planète, négociez avec des populations locales, découvrez des vestiges et leurs secrets, ou vivez une intrigue avec des pirates ou des rebelles.</p><p>En concertation avec la Régie, demandez un <strong>Kit Orga</strong> : il fournit la matière scénaristique de l’expédition, à vous de lui donner vie.</p></div>
        </div>
        <p>Les deux formes de rencontre donnent droit aux mêmes {meetingAttendanceAura} points d’Aura par présence éligible. <a href="/contact">Contacter l’organisation pour proposer une rencontre.</a></p>
      </Chapter>

      <Chapter id="maisons" number="06" title="Fondez votre Maison et bâtissez votre dynastie" art={extraArt.maisons}>
        <p>Les six Maisons ducales historiques ne sont que le point de départ. Les joueurs sont appelés à fonder leurs propres Maisons et à les faire grandir dans l’univers.</p>
        <p>Pour fonder une Maison, réunissez au moins six joueurs, vous compris, choisissez un nom, un blason, une devise et un lignage, puis fondez votre Maison sous la bannière d’un duché. Développez vos terres, rassemblez des alliés et accueillez des vassaux.</p>
        <ol className="first-steps-ranks" aria-label="Ascension de la Maison">
          <li><strong>Baron / Baronne</strong><span>Dès la reconnaissance de votre Maison.</span></li>
          <li><strong>Comte électeur / Comtesse électrice</strong><span>Deux Maisons vassales directes reconnues.</span></li>
          <li><strong>Duc / Duchesse</strong><span>Indépendance et trois Comtes électeurs vassaux directs.</span></li>
        </ol>
        <p>Les rangs dépendent des allégeances effectives : perdre des vassaux peut aussi entraîner une rétrogradation.</p>
        <p className="first-steps-maxim">Les grandes dynasties de demain n’ont peut-être pas encore été fondées.</p>
        <a href="/maisons">Découvrir les Maisons</a>
      </Chapter>

      <Chapter id="wargame" number="07" title="Le Wargame : le destin des mondes" art={war}>
        <p>Inspiré notamment de Fief et de Diplomacy, Outreciel intègre également un jeu de stratégie dans le Nexus.</p>
        <p>Votre Maison pourra administrer ses planètes, exploiter ses ressources, développer son économie, lever des légions, constituer des flottes spatiales, coloniser et conquérir de nouveaux mondes. Le commerce, la diplomatie, l’espionnage et les alliances y jouent un rôle essentiel.</p>
        <p>Facultative pour les joueurs, cette dimension stratégique est avant tout une source d’intrigues et de nouvelles rencontres : conseils de guerre, traités de paix, alliances ou célébrations.</p>
        <p className="first-steps-maxim">Sur la carte stratégique se joue le destin des mondes. Autour d’une table se décide celui de l’Imperium.</p>
      </Chapter>

      <Chapter id="commencer" number="08" title="Comment commencer ?" art={extraArt.appel}>
        <ol className="first-steps-start">
          <li>Inscrivez-vous gratuitement.</li>
          <li>Créez votre personnage et choisissez son métier. Si vous avez été recruté pour incarner un personnage existant, contactez d’abord son responsable de casting pour faire attribuer sa fiche à votre compte.</li>
          <li>Validez votre personnage pour jouer Sans Maison, ou rejoignez une Maison dès le départ. Préparez une fondation avec vos amis avant l’activation si vous souhaitez créer votre propre Maison.</li>
          <li>Ouvrez Mon Nexus et envoyez votre première missive. Pour prendre la route, consultez « Ma position ». Vous pouvez parcourir l’Atlas sans quitter votre monde. Seule la confirmation du billet vous fait partir.</li>
          <li>Participez à votre première rencontre ou proposez d’en organiser une.</li>
        </ol>
        <p>Il n’est pas nécessaire de connaître toutes les règles, de posséder un costume coûteux, de combattre ou d’avoir déjà participé à un GN. Vous découvrirez progressivement l’univers en le vivant.</p>
        <p><a href="/regles">Consulter les règles à votre rythme</a> · <a href="/contact">Poser une question à l’organisation</a></p>
      </Chapter>

      <footer className="first-steps-invitation">
        <p className="first-steps-tagline">L’Histoire n’est pas encore écrite.</p>
        <h2>À vous d’en devenir les auteurs.</h2>
        <div className="actions"><LinkBtn href={destination}>{invitation}</LinkBtn><LinkBtn quiet href="/maisons">Découvrir les Maisons</LinkBtn></div>
        <p className="first-steps-access">Inscription gratuite · 18 ans et plus</p>
      </footer>
    </article>
  </main>
}
