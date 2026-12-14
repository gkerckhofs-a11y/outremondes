import { chartedWorlds } from './atlas'
import { rows, type Db } from './db'
import type { MapSite } from './war-command'

// An operationally registered site outside the welcome catalogue, or a chartered
// frontier, must remain usable by the existing order engine. The atlas alone
// is not a complete list of authorised campaign destinations.
export async function visibleWarSites(db:Db, sites:MapSite[], house:string):Promise<MapSite[]>{
  const [chart,registered]=await Promise.all([chartedWorlds(db),rows<{id:string}>(db,'SELECT s.fief AS id FROM war_sites s LEFT JOIN welcome_worlds w ON w.fief=s.fief WHERE w.fief IS NULL')])
  const visible=new Set([...chart.map(w=>w.id),...registered.map(w=>w.id)])
  return sites.filter(s=>visible.has(s.id)||s.holder===house||s.controller===house||s.frontier&&!s.protected)
}
