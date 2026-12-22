import { archiveRooms,archiveRoom,archiveHref,administrationHref, administrationRoom, administrationRooms, councilHref, councilRoom, councilRooms, domainRoom, domainRooms, palaceHref, palaceTabs, stewardshipRoom, stewardshipRooms, warRoom, warRooms } from '../lib/palace-routes'
import type { PlayerContext } from './player-frame'
import { SectionTabs } from './section-tabs'
import type { NavItem } from '../lib/section-navigation'
import type { CSSProperties } from 'react'

function PalaceNavigation({items,current,label,level=2}:{items:readonly NavItem[];current:string;label:string;level?:2|3}){
  const selected=items.find(i=>i.id===current)?.label
  const tools=label==='Dans l’intendance'?items.filter(i=>['actes','fiscalite','comptoirs'].includes(i.id)):[]
  const primary=items.filter(i=>!tools.includes(i))
  const shortcuts=tools.length>0&&<SectionTabs className="im-tools" label="Outils de l’intendance" items={tools} current={current} level={3} activeKind="location"/>
  return <div className={'palace-navigation palace-navigation-'+level}>
    <div className="palace-desktop-nav"><SectionTabs className={level===2?'palace-tabs':'palace-rooms'} items={primary} current={current} label={label} level={level} activeKind="location"/>{shortcuts}</div>
    <details className="palace-mobile-nav" key={label+current}>
      <summary><span><small>{level===2?'ESPACES DU PALAIS':'DANS CET ESPACE'}</small><strong>{selected??'Choisir une rubrique'}</strong></span><span aria-hidden="true">⌄</span></summary>
      <SectionTabs className={level===2?'palace-tabs':'palace-rooms'} items={primary} current={current} label={label} level={level} activeKind="location"/>{shortcuts}
    </details>
  </div>
}
export function WarNavigation({current}:{current:string}){
  return <div className="palace-v63 war-navigation"><PalaceNavigation level={3} label="Salle de guerre" current={current} items={warRooms.map(([id,label,href])=>({id,label,href}))}/></div>
}

export function PalaceHeader({player,tab,path,query}:{player:PlayerContext;tab:string;path:string;query:{get:(key:string)=>string|null}}) {
  const inWarDeck = path === '/jeu/chroniques-militaires' || (path === '/jeu/ma-maison' &&
    query.get('onglet') === 'guerre' && (warRoom(path,query) !== 'table' || !query.get('cycle')))
  const room=councilRoom(path,query),theme={'--palace-field':player.palaceField??'#25394c','--palace-trim':player.palaceTrim??'#bd9b64'} as CSSProperties
  return <section className="palace-header palace-v63" aria-label="Palais de la Maison" style={theme}>
    <div className="palace-identity">{player.arms && <img src={player.arms} alt={'Blason de la Maison '+player.houseName} width="46" height="55"/>}
      <div><small>PALAIS SEIGNEURIAL</small><strong>{player.houseName}</strong>{player.motto && <span>{player.motto}</span>}</div>
      <a className="palace-home-link" href={palaceHref('accueil')} aria-current={tab==='accueil'?'page':undefined}>Accueil du palais</a>
    </div>
    <PalaceNavigation label="Dans ma Maison" current={tab} items={palaceTabs.map(([id,label])=>({id,label,href:palaceHref(id)}))}/>
    {tab==='archives' && <PalaceNavigation level={3} label="Dans les Archives" current={archiveRoom(query)} items={archiveRooms.map(([id,label])=>({id,label,href:archiveHref(id)}))}/>}
    {tab==='guerre' && !inWarDeck && <WarNavigation current={warRoom(path,query)}/>}
    {tab==='conseil' && <PalaceNavigation level={3} label="Salles du Conseil" current={room} items={councilRooms.map(([id,label])=>({id,label,href:councilHref(id)}))}/>}
    {tab==='intendance' && <PalaceNavigation level={3} label="Dans l’intendance" current={stewardshipRoom(path,query)} items={stewardshipRooms.filter(([id])=>player.pilot||['synthese','tresorerie','journal'].includes(id)).map(([id,label,href])=>({id,label,href}))}/>}
    {tab==='domaines' && <PalaceNavigation level={3} label="Domaines de la Maison" current={domainRoom(query)} items={domainRooms.map(([id,label,href])=>({id,label,href}))}/>}
    {tab==='compagnons' && <PalaceNavigation level={3} label="Administration de la Maison" current={administrationRoom(path,query)} items={administrationRooms.map(([id,label])=>({id,label,href:administrationHref(id)}))}/>}
  </section>
}
