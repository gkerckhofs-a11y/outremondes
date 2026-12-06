import { publicWorlds } from './atlas'
import { catalogue } from './catalogue'
import { one, rows, type Db } from './db'
import { systemById, systems } from './gate-network'
import { orbitalCycle } from './war-orbit'

export type Verdict = 'victoire' | 'statu quo' | 'défaite'
export type Banner = { id: string; name: string; shield: string | null }
export type PublicForce = { id: string; name: string; house: Banner; commander: string | null; squadrons?: number }
export type PublicPlace = {
  id: string; name: string; system: string; orbital: boolean; art: boolean
  holder: Banner | null; controller: Banner | null; fort: boolean | null; blockade: boolean | null
  force: PublicForce | null
}
export type Dispatch = {
  army: string; origin: string; destination: string | null; site: string | null; retreat: boolean; verdict: Verdict | null
}
export type CampaignChapter = {
  cycle: number; partial: boolean; start: PublicPlace[]; end: PublicPlace[]; dispatches: Dispatch[]
}

export function houseShield(id: string | null, media: string | null) {
  return catalogue.houses.some(h => h.id === id) ? '/art/' + id + '.png' : media ? '/media/' + media : null
}

async function banners(db: Db) {
  const houses = await rows<{id:string; name:string; image:string|null}>(db,
    "SELECT id,name,image FROM houses WHERE listed AND state IN ('historique','reconnu')")
  return new Map(houses.map(h => [h.id, {id:h.id, name:h.name, shield:houseShield(h.id,h.image)}]))
}

// This is the publication boundary. Only public, RP-facing fields can enter a frame.
export async function captureCampaignFrame(db: Db, cycle: number, arrival: boolean): Promise<PublicPlace[]> {
  const atlas = await publicWorlds(db)
  const visible = new Map(atlas.map(w => [w.id,w]))
  const houses = await banners(db)
  const orbital = await orbitalCycle(db,cycle)
  const stations = await rows<{id:string; name:string|null; house:string; place:string|null; orbit:string|null; commander:string|null; squadrons:number|null}>(db,
    `SELECT g.id,g.display_name name,g.house,g.place,g.orbit,NULLIF(p.sheet->>'nom','') commander,
       CASE WHEN g.orbit IS NOT NULL THEN (SELECT count(*)::int FROM war_units u WHERE u.army=g.id AND u.retired IS NULL) END squadrons
     FROM war_groups g LEFT JOIN war_commands c ON c.cycle=$1 AND c.army=g.id
     LEFT JOIN pro_players p ON p.account=c.officer AND p.house=g.house
     WHERE g.house=ANY($2) AND (g.place=ANY($3) OR ($4 AND g.orbit IS NOT NULL)) ORDER BY g.id`,
    [cycle,[...houses.keys()],[...visible.keys()],orbital])
  const forces = new Map<string,PublicForce>()
  for (const g of stations) {
    const house = houses.get(g.house)!
    const force:PublicForce = {id:g.id, name:g.name || (g.orbit ? 'Flottille de ' : 'Légion de ') + house.name, house, commander:g.commander}
    if (g.orbit && g.squadrons !== null) force.squadrons = g.squadrons
    forces.set(g.orbit ? 'orbite/' + g.orbit : g.place!, force)
  }
  const sites = await rows<{id:string; holder:string|null; controller:string|null; fort:boolean; blockade:boolean}>(db,
    `SELECT f.id,f.holder,f.controller,
       EXISTS(SELECT FROM eco_buildings b WHERE b.fief=f.id AND b.kind='fortification' AND b.active_from<=$1 AND NOT b.damaged) fort,
       EXISTS(SELECT FROM war_blockades b WHERE b.fief=f.id AND b.cycle=$2) blockade
     FROM war_sites s JOIN fiefs f ON f.id=s.fief WHERE f.id=ANY($3) ORDER BY f.id`,
    [cycle, arrival ? cycle : cycle-1,[...visible.keys()]])
  const frame:PublicPlace[] = sites.map(s => {
    const w=visible.get(s.id)!
    return {id:w.id,name:w.name,system:w.system,orbital:false,art:w.art,
      holder:houses.get(s.holder || '') ?? null,controller:houses.get(s.controller || '') ?? null,
      fort:s.fort,blockade:s.blockade,force:forces.get(s.id) ?? null}
  })
  if (orbital) {
    const owners = new Map((await rows<{system:string;holder:string}>(db,'SELECT system,holder FROM war_orbit_control')).map(o => [o.system,o.holder]))
    for (const s of systems) frame.push({id:'orbite/'+s.id,name:'Orbite de '+s.name,system:s.name,orbital:true,art:false,
      holder:null,controller:houses.get(owners.get(s.id) || '') ?? null,fort:null,blockade:null,force:forces.get('orbite/'+s.id) ?? null})
  }
  return frame
}

export async function publishedCampaigns(db: Db) {
  return (await rows<{cycle:number}>(db,`SELECT f.cycle FROM war_freezes f JOIN eco_cycles c ON c.number=f.cycle
    WHERE c.state='publié' ORDER BY f.cycle DESC`)).map(r => r.cycle)
}

type Envelope = { house:string; orbital:boolean } & Dispatch
async function publishedDispatches(db: Db, cycle: number) {
  return rows<Envelope>(db,`SELECT r.army,r.house,coalesce((r.result->>'orbital')::boolean,false) orbital,
    r.result->>'origine' origin,r.result->>'position' destination,r.result->'bataille'->>'lieu' site,
    (r.result->>'repli') IS NOT NULL retreat,r.result->'bataille'->>'verdict' verdict
    FROM war_reports r JOIN eco_cycles c ON c.number=r.cycle AND c.state='publié' WHERE r.cycle=$1 ORDER BY r.army`,[cycle])
}

export async function readCampaignChapter(db: Db, cycle: number): Promise<CampaignChapter | null> {
  const saved = await one<{public_departure:PublicPlace[]|null; public_arrival:PublicPlace[]|null}>(db,
    `SELECT f.public_departure,f.public_arrival FROM war_freezes f JOIN eco_cycles c ON c.number=f.cycle AND c.state='publié' WHERE f.cycle=$1`,[cycle])
  if (!saved) return null
  const atlas = new Map((await publicWorlds(db)).map(w => [w.id,w]))
  const houses = await banners(db)
  const reports = await publishedDispatches(db,cycle)
  const partial = !saved.public_departure || !saved.public_arrival
  // A legacy report proves a position, not a contemporaneous title, fort, or troop count.
  // Historical planet and orbital names come from the always-public catalogue.
  function legacyPlace(id:string, orbital:boolean): PublicPlace | null {
    const system = orbital ? systemById.get(id) : null
    const world = !orbital && atlas.has(id) ? catalogue.planets.find(w => w.id === id) : null
    const location = system ? {id:'orbite/'+id, name:'Orbite de '+system.name,system:system.name}
      : world ? {id:world.id,name:world.name,system:world.system} : null
    if (!location) return null
    return {...location,orbital,art:false,holder:null,controller:null,fort:null,blockade:null,force:null}
  }
  function legacyFrame(arrival: boolean): PublicPlace[] {
    const frame = new Map<string,PublicPlace>()
    for (const r of reports) {
      const house=houses.get(r.house)
      if (!house) continue
      const places=[r.origin,r.site,r.destination].filter((id):id is string => id!==null).map(id => legacyPlace(id,r.orbital))
      if (places.some(p=>!p)) continue
      for (const p of places) if (p && !frame.has(p.id)) frame.set(p.id,p)
      const at = arrival ? r.destination : r.origin
      if (at) frame.get(r.orbital?'orbite/'+at:at)!.force={
        id:r.army,name:r.orbital?'Flottille':'Légion',house:{id:house.id,name:house.id,shield:null},commander:null}
    }
    return [...frame.values()]
  }
  function filterFrame(frame:PublicPlace[]) {
    const badge = (h:Banner|null):Banner|null => h && houses.has(h.id)
      ? {...h,shield:h.shield===houses.get(h.id)!.shield ? h.shield : null} : null
    return frame.filter(p => p.orbital || atlas.has(p.id)).map(p => {
      const house=badge(p.force?.house ?? null)
      return {...p,art:p.art && !!atlas.get(p.id)?.art,holder:badge(p.holder),controller:badge(p.controller),
        force:p.force && house ? {...p.force,house} : null}
    })
  }
  const start = filterFrame(saved.public_departure ?? legacyFrame(false))
  const end = filterFrame(saved.public_arrival ?? legacyFrame(true))
  const before = new Map(start.map(p => [p.id,p])), after = new Map(end.map(p => [p.id,p]))
  const dispatches:Dispatch[] = []
  for (const r of reports) {
    const key=(id:string) => r.orbital ? 'orbite/'+id : id
    const origin=key(r.origin), destination=r.destination ? key(r.destination) : null, site=r.site ? key(r.site) : null
    if (!houses.has(r.house) || before.get(origin)?.force?.id !== r.army || (destination && !after.has(destination)) ||
        (site && (!before.has(site) || !after.has(site)))) continue
    dispatches.push({army:r.army,origin,destination,site,retreat:r.retreat,verdict:r.verdict})
  }
  return {cycle,partial,start,end,dispatches}
}
