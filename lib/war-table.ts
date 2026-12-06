import { publicWorlds } from './atlas'
import { allowed, one, requireThat, rows, type Actor, type Db } from './db'
import { latestCycle } from './economy-ledger'
import { commandRight } from './war-command'
import { gates, gateId, systemById } from './gate-network'
import layout from '../data/table-de-guerre.json'
import { catalogue } from './catalogue'

export type Counter = {id:string;name:string;house:string;general:string|null;strength?:number;command?:boolean}
export type Territory = {id:string;name:string;system:string;x:number;y:number;width:number;height:number;art:boolean;
  holder:string|null;holderName:string|null;shield:string|null;controller:string|null;occupierShield:string|null;occupied:boolean;
  liege:string|null;profile:string;status:string;fort:boolean;counter?:Counter}
const positions:Record<string,number[]>=layout.cells
const tracks:Record<string,number[][]>=layout.tracks
const crest=(id:string|null,media:string|null)=>catalogue.houses.some(h=>h.id===id)?'/art/'+id+'.png':media?'/media/'+media:null

export async function warTable(db:Db,a:Actor,staff=false,publicOnly=false) {
  if(staff) requireThat(await allowed(db,a,'régie'),'mandat','Vue du greffe réservée à la régie.')
  const [visible,cycle]=await Promise.all([publicWorlds(db),latestCycle(db)])
  const byId=new Map(visible.map(w=>[w.id,w])), ids=visible.map(w=>w.id), n=cycle?.number??0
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
      if(!publicOnly && (staff || await commandRight(db,a.id,f.army,n))) {
        counter.strength=(await one(db,'SELECT count(*)::int AS n FROM war_units WHERE army=$1 AND retired IS NULL',[f.army]))!.n
        counter.command=!staff
      }
    }
    worlds.push({id:f.id,name:w?.name||f.name,system:f.system_name,x:sys&&cell?sys.x+20+cell[1]*width:-1,
      y:sys&&cell?sys.y+48+cell[0]*height:-1,width,height,art:w?.art??false,holder:f.holder,holderName:f.holder_name,
      shield:crest(f.holder,f.shield),controller:f.controller_name,occupierShield:crest(f.controller,f.occupier_shield),occupied:f.occupied,
      liege:f.liege,profile:w?.profile||f.profile||'',status:w?.status||f.opening||'',fort:f.fort,counter})
  }
  const systems=layout.systems.map(s=>({...s,h:Math.max(s.h,...worlds.filter(w=>w.system===s.name).map(w=>w.y+w.height-s.y+12))}))
  const links=gates.map(g=>{const a=systemById.get(g.a)!.name,b=systemById.get(g.b)!.name;return {a,b,points:tracks[gateId(a,b)]||[systems.find(s=>s.name===a)!.hub,systems.find(s=>s.name===b)!.hub]}})
  return {worlds,systems,links}
}
