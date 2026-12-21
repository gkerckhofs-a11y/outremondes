import { administrationHref, archiveHref, councilHref, palaceHref, palaceRoot } from '../lib/palace-routes'
import type { DailyItem } from '../lib/daily-agenda'
import { target } from '../lib/nexus-inbox'
import type { R } from './shared'

const spaces = [
  ['Conseil',councilHref('salle'),'M3 5h18v13H9l-5 4v-4H3z M7 10h10 M7 14h7'],
  ['Registre',palaceRoot+'#registre-maison','M4 3h16v18H4z M8 3v18 M11 8h6 M11 12h6'],
  ['Membres',administrationHref('membres'),'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M5 21a7 7 0 0 1 14 0 M3 12a3 3 0 0 1 2-6 M21 12a3 3 0 0 0-2-6'],
  ['Intendance',palaceHref('intendance'),'M4 6h16v15H4z M8 6V3h8v3 M4 11h16 M10 15h4'],
  ['Salle de guerre',palaceHref('guerre'),'M3 3l18 18 M21 3 3 21 M3 3l2 7 5-5z M21 3l-2 7-5-5z'],
  ['Diplomatie',councilHref('diplomatie'),'M2 8l5-4 5 4 5-4 5 4-6 9-4 3-4-3z M7 12l5-4 5 5'],
  ['Domaines',palaceHref('domaines'),'M3 20V4l6 3 6-3 6 3v13l-6-3-6 3z M9 7v13 M15 4v13'],
  ['Archives',archiveHref('catalogue'),'M3 3h18v5H3z M5 8v13h14V8 M9 12h6'],
  ['Vassalité',palaceHref('vassalite'),'M12 3 21 7v6c0 4-5 7-9 9-4-2-9-5-9-9V7z M12 7v10 M8 12h8'],
] as const

export function MobileHouse({actions,threads}:{actions:DailyItem[];threads:R[]}) {
  const count=threads.length
  return <section className="mobile-house" data-recruitment={actions.some(item=>item.key==='applications')?'true':undefined}>
    {actions.length>0&&<section aria-label="Mes responsabilités">
      <h2>Mes responsabilités</h2>
      <ul className="house-action-list">{actions.slice(0,4).map(item=><li key={item.key}><a href={item.href}>{item.label}</a></li>)}</ul>
      {actions.length>4&&<details><summary>Autres responsabilités ({actions.length-4})</summary><ul className="house-action-list">{actions.slice(4).map(item=><li key={item.key}><a href={item.href}>{item.label}</a></li>)}</ul></details>}
    </section>}
    <h2>Espaces de la Maison</h2>
    <nav aria-label="Espaces de la Maison" className="house-mobile-spaces">
      {spaces.map(([label,href,icon])=><a key={label} href={href}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={icon}/></svg>{label}</a>)}
    </nav>
    <section aria-label="Au Conseil">
      <h2>Au Conseil {count>0&&<span className="house-unread" aria-label={count+' messages non lus'}>{count}</span>}</h2>
      {count?<ul className="house-action-list">{threads.slice(0,3).map(t=><li key={t.item}><a href={target(t.topic,t.id)}>{t.headline}</a></li>)}</ul>:<p>Aucun nouveau message suivi.</p>}
      <a className="house-thread-link" href={councilHref('salle')}>Ouvrir le Conseil</a>
      {count>3&&<a className="house-thread-link" href="/jeu/notifications">Toutes les notifications</a>}
    </section>
  </section>
}
