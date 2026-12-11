import { councilHref, councilRoom, councilRooms, palaceHref, palaceTabs, warRoom, warRooms } from '../lib/palace-routes'
import type { PlayerContext } from './player-frame'
import { SectionTabs } from './section-tabs'
import { item } from '../lib/section-navigation'
export function PalaceHeader({player,tab,path,query}:{player:PlayerContext;tab:string;path:string;query:{get:(key:string)=>string|null}}) {
  const room=councilRoom(path,query)
  return <section className="palace-header" aria-label="Palais de la Maison">
    <div className="palace-identity">{player.arms && <img src={player.arms} alt={'Blason de la Maison '+player.houseName} width="46" height="55"/>}
      <div><small>Ma Maison</small><strong>{player.houseName}</strong>{player.motto && <span>{player.motto}</span>}</div>
    </div>
    <SectionTabs className="palace-tabs" label="Dans ma Maison" current={tab} activeKind="location"
      items={palaceTabs.map(([id,label])=>({id,label,href:palaceHref(id)}))}/>
    {tab==='guerre' && <SectionTabs className="palace-rooms" level={3} label="Salle de guerre" current={warRoom(path,query)} activeKind="location" items={warRooms.map(([id,label,href])=>({id,label,href}))}/>}
    {tab==='conseil' && <SectionTabs className="palace-rooms" level={3} label="Salles du Conseil" current={room} activeKind="location" items={councilRooms.map(([id,label])=>({id,label,href:councilHref(id)}))}/>}
    {tab==='intendance' && player.pilot && <SectionTabs level={3} label="Dans l’intendance" current={path==='/jeu/intendance'?'budget':path==='/jeu/fiscalite'?'fiscalite':path==='/jeu/comptoirs'?'comptoirs':path==='/jeu/convois'?'convois':'synthese'} items={[item('synthese','Synthèse',palaceHref('intendance')),item('budget','Comptes','/jeu/intendance'),item('fiscalite','Fiscalité','/jeu/fiscalite'),item('comptoirs','Comptoirs','/jeu/comptoirs'),item('convois','Convois','/jeu/convois')]}/>}
  </section>
}
