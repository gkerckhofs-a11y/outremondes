import { councilHref, councilRoom, councilRooms, palaceHref, palaceTabs, warRoom, warRooms } from '../lib/palace-routes'
import type { PlayerContext } from './player-frame'
export function PalaceHeader({player,tab,path,query}:{player:PlayerContext;tab:string;path:string;query:{get:(key:string)=>string|null}}) {
  const room=councilRoom(path,query)
  return <section className="palace-header" aria-label="Palais de la Maison">
    <div className="palace-identity">{player.arms && <img src={player.arms} alt={'Blason de la Maison '+player.houseName} width="46" height="55"/>}
      <div><small>Ma Maison</small><strong>{player.houseName}</strong>{player.motto && <span>{player.motto}</span>}</div>
    </div>
    <nav className="palace-tabs" aria-label="Dans ma Maison">{palaceTabs.map(([key,label])=><a key={key} href={palaceHref(key)} aria-current={key===tab?'location':undefined}>{label}</a>)}</nav>
    {tab==='guerre' && <nav className="palace-rooms" aria-label="Salle de guerre">{warRooms.map(([id,label,href])=><a key={id} href={href} aria-current={warRoom(path,query)===id?'location':undefined}>{label}</a>)}</nav>}
    {tab==='conseil'  && <nav className="palace-rooms" aria-label="Salles du Conseil">{councilRooms.map(([key,label])=><a key={key} href={councilHref(key)} aria-current={key===room?'location':undefined}>{label}</a>)}</nav>}
  </section>
}
