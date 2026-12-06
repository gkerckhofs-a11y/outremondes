import { publicWorlds } from './atlas'
import { allowed, one, requireThat, rows, type Actor, type Db } from './db'
import { latestCycle } from './economy-ledger'
import type { Order } from './war-resolver'
import { orbitalCycle, orbitId } from './war-orbit'
import { commandRight, warMap } from './war-command'
import { gates, gateId, systemById } from './gate-network'
import layout from '../data/table-de-guerre.json'
import candidateRoutes from '../data/etude-adjacences-v3.json'
import { catalogue } from './catalogue'

export type CommandSheet = {cycle:number;army:string;house:string;mode:string;origin:string;sites:{id:string;name:string;holder:string;controller:string;fort:boolean}[];initial:Order;depot:string;revision:number;priority:number;v2:boolean;units:string[];loan:boolean}
export type Counter = {id:string;name:string;house:string;general:string|null;strength?:number;command?:boolean;sheet?:CommandSheet}
export type Territory = {id:string;name:string;system:string;x:number;y:number;width:number;height:number;art:boolean;
  holder:string|null;holderName:string|null;shield:string|null;controller:string|null;occupierShield:string|null;occupied:boolean;
  liege:string|null;profile:string;status:string;fort:boolean;blockaded:boolean;counter?:Counter}
const positions:Record<string,number[]>=layout.cells
const tracks:Record<string,number[][]>=layout.tracks
const crest=(id:string|null,media:string|null)=>catalogue.houses.some(h=>h.id===id)?'/art/'+id+'.png':media?'/media/'+media:null

export async function warTable(db:Db,a:Actor,staff=false,publicOnly=false) {
  if(staff) requireThat(await allowed(db,a,'régie'),'mandat','Vue du greffe réservée à la régie.')
  const [visible,cycle]=await Promise.all([publicWorlds(db),latestCycle(db)])
  const byId=new Map(visible.map(w=>[w.id,w])), ids=visible.map(w=>w.id), n=cycle?.number??0
  const militarySites=publicOnly || staff || !cycle?.trading ? [] : await warMap(db,n)
  const orbital=await orbitalCycle(db,n)
  const blockCycle=cycle?.state==='publié'?n:n-1
  const blocks=new Set((await rows(db,'SELECT fief FROM war_blockades WHERE cycle=$1',[blockCycle])).map(b=>b.fief))
  const facts=await rows(db,`SELECT f.id,f.name,f.system_name,w.profile,w.opening,h.id AS holder,h.name AS holder_name,h.image AS shield,
    l.name AS liege,c.id AS controller,c.name AS controller_name,c.image AS occupier_shield,
    f.holder IS DISTINCT FROM f.controller AND f.controller IS NOT NULL AS occupied,
    EXISTS(SELECT FROM eco_buildings b WHERE b.fief=f.id AND b.kind='fortification' AND b.active_from<=$2 AND NOT b.damaged) fort,
    g.id AS army,g.display_name,owner.name AS army_house,coalesce(nullif(p.sheet->>'nom',''),officer.alias) general
    FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id
    LEFT JOIN houses h ON h.id=f.holder AND (h.listed OR $3) LEFT JOIN houses l ON l.id=h.overlord AND (l.listed OR $3)
    LEFT JOIN houses c ON c.id=f.controller AND (c.listed OR $3)
    LEFT JOIN war_groups g ON g.place=f.id LEFT JOIN houses owner ON owner.id=g.house AND (owner.listed OR $3)
    LEFT JOIN war_commands cmd ON cmd.army=g.id AND cmd.cycle=$2 LEFT JOIN accounts officer ON officer.id=cmd.officer
    LEFT JOIN people p ON p.account=officer.id
    WHERE f.id=ANY($1::text[]) OR ($3 AND w.fief IS NOT NULL) ORDER BY f.system_name,f.id`,[ids,n,staff])
  const worlds:Territory[]=[]
  for(const f of facts) {
    const sys=layout.systems.find(s=>s.name===f.system_name), cell=positions[f.id], w=byId.get(f.id)
    const width=sys?.big?116:160,height=sys?.big?76:79
    let counter:Counter|undefined
    if(f.army && f.army_house) {
      counter={id:f.army,name:f.display_name||'Légion de '+(w?.name||f.name),house:f.army_house,general:f.general}
      const right=publicOnly || staff ? undefined : await commandRight(db,a.id,f.army,n)
      if(!publicOnly && (staff || right)) {
        counter.strength=(await one(db,'SELECT count(*)::int AS n FROM war_units WHERE army=$1 AND retired IS NULL',[f.army]))!.n
        counter.command=Boolean(right && cycle?.trading)
        if(right && cycle?.trading){
          const own=await one(db,'SELECT instructions,revision,priority FROM war_orders WHERE cycle=$1 AND army=$2',[n,f.army])
          const sites=militarySites.filter(s=>byId.has(s.id) && !s.protected && s.system===f.system_name).map(s=>({id:s.id,name:byId.get(s.id)!.name,holder:s.holder,controller:s.controller,fort:s.fort}))
          // The orbital desk owns a coupled order. Never turn it silently into a local replacement.
          if(sites.some(s=>s.id===f.id) && !own?.instructions.carrier) counter.sheet={cycle:n,army:f.army,house:right.house,mode:right.mode,
            origin:f.id,sites,loan:!!right.loan,initial:own?.instructions??{action:'tenir'},depot:own?.instructions.depot??right.depot,
            revision:own?.revision??0,priority:own?.priority??100,units:(await rows(db,'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL ORDER BY born,id',[f.army])).map(u=>String(u.id)),v2:!!await one(db,"SELECT 1 FROM individual_cycle_modules WHERE module='cohortes' AND cycle=$1",[n])}
        }
      }
    }
    worlds.push({id:f.id,name:w?.name||f.name,system:f.system_name,x:sys&&cell?sys.x+20+cell[1]*width:-1,
      y:sys&&cell?sys.y+48+cell[0]*height:-1,width,height,art:w?.art??false,holder:f.holder,holderName:f.holder_name,
      shield:crest(f.holder,f.shield),controller:f.controller_name,occupierShield:crest(f.controller,f.occupier_shield),occupied:f.occupied,
      liege:f.liege,profile:w?.profile||f.profile||'',status:w?.status||f.opening||'',fort:f.fort,blockaded:blocks.has(f.id),counter})
  }
  const systems=layout.systems.map(s=>({...s,h:Math.max(s.h,...worlds.filter(w=>w.system===s.name).map(w=>w.y+w.height-s.y+12))}))
  const links=gates.map(g=>{const a=systemById.get(g.a)!.name,b=systemById.get(g.b)!.name;return {a,b,points:tracks[gateId(a,b)]||[systems.find(s=>s.name===a)!.hub,systems.find(s=>s.name===b)!.hub]}})
  const flotillas=orbital?await rows<{id:string;name:string;house:string;system:string;strength:number;admiral:string|null;shield:string|null}>(db,`
    SELECT g.id,coalesce(g.display_name,'Flottille de '||h.name) name,h.name AS house,g.orbit AS system,count(u.id)::int strength,
      max(p.name) AS admiral,max(h.image::text) AS shield FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
      JOIN houses h ON h.id=g.house AND (h.listed OR $2) LEFT JOIN war_commands c ON c.cycle=$1 AND c.army=g.id
      LEFT JOIN pro_players p ON p.account=c.officer AND p.house=g.house WHERE g.orbit IS NOT NULL GROUP BY g.id,h.name ORDER BY g.orbit`,[n,staff]):[]
  const orbitalZones=systems.map(s=>({system:s.name,fleet:flotillas.find(f=>f.system===orbitId(s.name))}))
  const history=await rows<{cycle:number;army:string;house:string;origin:string;destination:string|null;site:string|null;verdict:'victoire'|'statu quo'|'défaite'|null}>(db,`
    SELECT r.cycle,coalesce(g.display_name,'Légion de '||h.name) army,h.name house,r.result->>'origine' origin,
      r.result->>'position' destination,r.result->'bataille'->>'lieu' site,r.result->'bataille'->>'verdict' verdict
    FROM war_reports r JOIN war_groups g ON g.id=r.army JOIN houses h ON h.id=r.house AND h.listed
      JOIN eco_cycles c ON c.number=r.cycle AND c.state='publié'
    WHERE NOT g.orbital AND r.result->>'origine'=ANY($1) AND (r.result->>'position' IS NULL OR r.result->>'position'=ANY($1))
      AND (r.result->'bataille'->>'lieu' IS NULL OR r.result->'bataille'->>'lieu'=ANY($1))
      AND (r.result->'bataille'->>'verdict' IS NOT NULL OR r.result->>'position' IS DISTINCT FROM r.result->>'origine')
    ORDER BY r.cycle DESC,r.army`,[ids])
  const study = staff && !publicOnly ? { gates:candidateRoutes.gates,local:Object.entries(candidateRoutes.systems).flatMap(([system,links])=>links.map(([a,b])=>({system,a,b}))) } : undefined
  return {worlds,systems,links,orbitalZones,history,orbital,...(study && {study})}
}
