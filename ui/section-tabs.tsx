import { AtlasResume } from './atlas-resume'
import type { NavItem, NavPlan } from '../lib/section-navigation'

/** Liens de navigation, pas de faux onglets ARIA: chaque entrée possède une URL. */
export function SectionTabs({items,current,label,level=2,className='',activeKind='page'}:{
  items: readonly NavItem[]; current?: string; label: string; level?: 2 | 3;
  className?: string; activeKind?: 'page' | 'location'
}) {
  if(!items.length)return null
  return <nav className={['section-tabs','section-tabs-'+level,className].filter(Boolean).join(' ')} aria-label={label}>
    {items.map(entry=>entry.id==='carte' && entry.href==='/atlas'
      ? <AtlasResume key={entry.id} current={current===entry.id?activeKind:undefined}>{entry.label}</AtlasResume>
      : <a key={entry.id} data-guide-label={entry.label} href={entry.href} aria-current={current===entry.id?activeKind:undefined}>
      {className==='oracle-navigation' && <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round">
        <path d={oracleIcons[entry.id]}/>
      </svg>}
      {entry.symbol && <span aria-hidden="true">{entry.symbol}</span>}{entry.label}
    </a>)}
  </nav>
}

export function SectionHeader({plan}:{plan:NavPlan}) {
  return <div className="wrap section-navigation">
    <div className="section-navigation-banner"><span>Les Complaintes d’Outreciel</span><strong>{plan.title}</strong></div>
    <SectionTabs items={plan.items} current={plan.current} label={plan.label}/>
    {plan.subItems && <SectionTabs items={plan.subItems} current={plan.subCurrent} className={plan.current==='oracle'?'oracle-navigation':''} label={plan.subLabel||'Sous-rubriques'} level={3}/>}
  </div>
}

const oracleIcons:Record<string,string>={
  interroger:'M1 12Q12 -2 23 12Q12 26 1 12Z M12 8L14 12L12 16L10 12Z M12 1V4M12 20V23',
  recueil:'M5 3H20V21H5Q2 19 5 17H20M4 4V19M11 3V12L14 9L17 12V3',
  ecritures:'M12 8Q7 5 2 6V19Q7 18 12 21Q17 18 22 19V6Q17 5 12 8V21M12 1V5M10 3H14',
  revelations:'M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1ZM4 4L7 7M17 17L20 20M4 20L7 17M17 7L20 4',
  dossiers:'M2 6H9L11 8H22V20H2ZM5 6V3H19V8M9 13H15',
}
