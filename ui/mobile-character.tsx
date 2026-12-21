import { characterHref } from '../lib/character-routes'
import { NEXUS } from '../lib/nexus-rules'

const sections = [
  ['Ma fiche', 'Identité, portrait et histoire', characterHref('identite'), 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M5 21a7 7 0 0 1 14 0'],
  ['Mon métier', 'Compétences et bureau', characterHref('carriere'), 'M3 7h18v13H3z M9 7V4h6v3 M7 7v13 M17 7v13'],
  ['Mes possessions', 'Objets, équipement et échanges', '/jeu/possessions', 'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10 M8 5l9 5'],
  ['Mes finances', 'Crédits et patrimoine', characterHref('patrimoine'), 'M20 8H4V5l14-2v5 M4 8v12h16V8 M20 12h-6v4h6'],
  ['Ma santé', 'Consultations et soins', '/jeu/sante?origine=personnage', 'M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5z M5 12h4l2-3 2 6 2-3h4'],
  ['Ma légende', 'Titres, distinctions et lignage', characterHref('dignites'), 'M19 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M8 15l-1 7 5-3 5 3-1-7'],
  ['Mes activités', 'Rencontres et missions', '/jeu/rencontres', 'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M8 15h2 M14 15h2'],
] as const

export function MobileCharacter({hp,credits,aura}:{hp:number;credits:number;aura?:number}) {
  return <div className="character-menu">
    <div className="character-balances">
      {aura!=null&&<a href={characterHref('nexus')+'#detail-aura'}>{aura} Aura</a>}
      <a href={characterHref('patrimoine')}>{credits} crédit{credits===1?'':'s'}</a>
      <a href={characterHref('nexus')+'#detail-vitalite'}>{hp} / {NEXUS.hp} PV</a>
    </div>
    <nav aria-label="Rubriques du personnage">
      {sections.map(([title,subtitle,href,icon])=><a key={title} href={href}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"><path d={icon}/></svg>
        <span><strong>{title}</strong><small>{subtitle}</small></span>
      </a>)}
    </nav>
    <div className="character-modes">
      <a href={characterHref('nexus','rencontre')}>Mode Rencontre GN</a>
      <a href={characterHref('nexus')}>Mon Nexus complet</a>
      <a href="/jeu/correspondances">Correspondances</a>
    </div>
  </div>
}
