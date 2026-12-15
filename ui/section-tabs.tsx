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
      {entry.symbol && <span aria-hidden="true">{entry.symbol}</span>}{entry.label}
    </a>)}
  </nav>
}

export function SectionHeader({plan}:{plan:NavPlan}) {
  return <div className="wrap section-navigation">
    <div className="section-navigation-banner"><span>Les Complaintes d’Outreciel</span><strong>{plan.title}</strong></div>
    <SectionTabs items={plan.items} current={plan.current} label={plan.label}/>
    {plan.subItems && <SectionTabs items={plan.subItems} current={plan.subCurrent} label={plan.subLabel||'Sous-rubriques'} level={3}/>}
  </div>
}
