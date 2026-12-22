import {guidePath, welcomeMark} from '../lib/player-guide'
import {Form} from './shared'

/** Accueil éditorial : une lecture facultative, sans effet sur la progression en jeu. */
export function TodayWelcome({person,expanded=false,onGuide=false,read=false}:{
  person:string;expanded?:boolean;onGuide?:boolean;read?:boolean
}){
  return <details className="today-welcome" id="bienvenue" open={expanded||undefined}>
    <summary>
      <span>{expanded?'Bienvenue dans Outreciel, votre aventure commence ici':'Bienvenue dans Outreciel · le guide d’accueil'}</span>
      <span className="welcome-summary-hint" aria-hidden="true">À découvrir à votre rythme</span>
    </summary>
    <div className="welcome-cover">
      <img src="/art/bienvenue-nexus.webp" width="1440" height="960" alt="Des voyageurs découvrent une cité impériale et ses vaisseaux sous un ciel étoilé." decoding="async" loading={expanded?'eager':'lazy'}/>
      <div className="welcome-cover-text">Outreciel est un monde qui se découvre,<br/> plutôt qu’un monde qui s’apprend.</div>
    </div>
    <div className="welcome-reading">
      <p>Vous venez de donner vie à votre personnage. Un univers immense s’ouvre désormais à vous.</p>
      <p>Outreciel est un monde riche, peuplé de Maisons, d’institutions, de traditions, de métiers, de croyances et de mystères. Mais rassurez-vous : <strong>vous n’avez pas besoin de tout connaître pour commencer à jouer.</strong></p>
      <p>Laissez-vous guider par votre personnage, son métier, ses ambitions et ses rencontres. Intéressez-vous d’abord à ce qui le concerne directement. Le reste viendra naturellement, au fil de vos aventures.</p>
      {expanded&&!read&&!onGuide&&<div className="welcome-skip">
        <Form action="precepteur" back="/jeu#mon-nexus" values={{personnage:person,repere:welcomeMark,operation:'cocher'}}>
          <button type="submit" className="button secondary">Aller directement à mon Nexus</button>
        </Form><span>Vous pourrez lire la suite plus tard.</span>
      </div>}
      <div className="welcome-reading-columns">
        <section>
          <h2>Le Nexus, votre compagnon de voyage</h2>
          <p>Le Nexus est votre interface avec l’univers d’Outreciel. Il vous permet de consulter les connaissances du monde, de communiquer avec les autres personnages, de suivre les événements et d’entreprendre vos actions en jeu.</p>
          <p>Accessible depuis votre smartphone — vous pouvez l’ajouter à votre écran d’accueil —, il vous accompagne partout, y compris lors des rencontres physiques. Vous pourrez donc toujours retrouver une information lorsque vous en aurez besoin. Sur mobile, ouvrez le menu puis « Installer Outreciel ».</p>
        </section>
        <section>
          <h2>Le Précepteur impérial, votre guide</h2>
          <p>Vous ne savez pas par où commencer ou ce que votre personnage peut faire ? Le Précepteur est votre tutoriel. Retrouvez-le depuis « Que puis-je faire ? » : il vous oriente vers les écrans utiles et vous propose des étapes à suivre ou des activités à découvrir en fonction de votre situation.</p>
          <p>Ce parcours est facultatif. Vous pouvez l’interrompre, reprendre là où vous en étiez ou consulter une étape quand vous en avez besoin. Vous n’avez pas à tout faire dès le premier jour.</p>
          {!onGuide&&<a href={guidePath+'#precepteur'}>Découvrir le tutoriel du Précepteur</a>}
        </section>
      </div>
      <h2>Deux façons de vivre Outreciel</h2>
      <div className="welcome-reading-columns welcome-formats">
        <section><h3>Le jeu en ligne</h3><p>Le jeu en ligne vous permet de faire vivre votre personnage à distance, d’entretenir des relations, d’exercer votre métier, de participer aux affaires de votre Maison ou encore d’explorer l’Imperium.</p></section>
        <section><h3>Les rencontres physiques</h3><p>Les rencontres physiques vous permettent d’incarner votre personnage, de rencontrer les autres joueurs et de vivre des moments de jeu de rôle grandeur nature.</p></section>
      </div>
      <p>Ces deux dimensions se complètent et s’enrichissent mutuellement, mais aucune n’est obligatoire. Vous pouvez privilégier le jeu en ligne, les rencontres physiques ou combiner les deux selon vos envies et vos disponibilités.</p>
      <p>Il n’y a pas de bonne ou de mauvaise manière de vivre Outreciel.</p>
      <p><strong>Prenez votre temps. Soyez curieux. Faites des rencontres. Écrivez votre propre histoire.</strong></p>
      <p>Bienvenue dans l’Imperium.</p>
      {!read&&!onGuide&&<div className="welcome-start">
        <Form action="precepteur" back="/jeu#mon-nexus" values={{personnage:person,repere:welcomeMark,operation:'cocher'}}>
          <button type="submit" className="button">Commencer mon aventure</button>
        </Form>
        <span>Vous pourrez relire cet accueil à tout moment depuis le tutoriel.</span>
      </div>}
      {onGuide&&<a href="/jeu#mon-nexus" className="button secondary">Retour à Aujourd’hui</a>}
    </div>
  </details>
}
