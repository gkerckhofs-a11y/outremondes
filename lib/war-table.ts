import { orbitalOrderSheet, landingOrderSheet, type OrbitalOrderSheet } from './orbital-order'
import { publishedFormationImages } from './formation-commissions'
import type { FormationImage } from './formation-art'
import type { WorldSheet } from './world-sheet'
import { chartedWorlds } from './atlas'
import { allowed, one, requireThat, rows, type Actor, type Db } from './db'
import { activeMember, latestCycle } from './economy-ledger'
import type { Order } from './war-resolver'
import { orbitalCycle } from './war-orbit'
import { commandRight, isLord, warMap } from './war-command'
import { mayReadStrength, visibleStrength } from './war-visibility'
import { registeredSystems } from './stellar-register'
import { gateId, type Anchor } from './gate-network'
import { publishedNetwork } from './marches'
import layout from '../data/table-de-guerre.json'
import candidateRoutes from '../data/etude-adjacences-v3.json'
import { houseShield, publishedCampaigns } from './campaign-replay'

export type CommandSheet = {cycle:number;army:string;house:string;mode:string;origin:string;sites:{id:string;name:string;holder:string;controller:string;fort:boolean}[];initial:Order;depot:string;revision:number;priority:number;draft?:boolean;v2:boolean;units:string[];loan:boolean}
export type DatedIntelligence={cycle:number;strength:number;world:string}
export type Counter = {id:string;name:string;house:string;houseId:string;shield:string|null;general:string|null;description?:string;picture?:FormationImage;canCommission?:boolean;strength?:number;command?:boolean;sheet?:CommandSheet;intelligence?:DatedIntelligence}
export type TerritoryState = 'libre' | 'possession' | 'disputée' | 'inexplorée'
export type Territory = {position?:Anchor;id:string;name:string;system:string;x:number;y:number;width:number;height:number;art:boolean;
  holder:string|null;holderName:string|null;shield:string|null;controller:string|null;occupierShield:string|null;occupied:boolean;
  titled:boolean;controllerId:string|null;state:TerritoryState;stalemate:number|null;
  liege:string|null;profile:string;status:string;fort:boolean;blockaded:boolean;sheet?:WorldSheet;counter?:Counter}
export type WarSystem=(typeof layout.systems)[number]&{id?:string;traced?:boolean;anchor?:Anchor}
export type FleetCounter={id:string;name:string;house:string;houseId:string;system:string;strength?:number;admiral:string|null;shield:string|null;picture?:FormationImage;canCommission?:boolean;command?:boolean}
const positions:Record<string,number[]>=layout.cells
const tracks:Record<string,number[][]>=layout.tracks

export async function warTable(db:Db,a:Actor|null,staff=false,publicOnly=false) {
  if(staff) requireThat(a && await allowed(db,a,'régie'),'mandat','Vue du greffe réservée à la régie.')
  const projection = !a || publicOnly
  const registry = staff && !projection
  const [net, visible,cycle,member]=await Promise.all([publishedNetwork(db),chartedWorlds(db),latestCycle(db),a && !projection && !staff?activeMember(db,a.id):null])
  const byId=new Map(visible.map(w=>[w.id,w])), ids=visible.map(w=>w.id), n=cycle?.number??0
  const {gates, systemById, systemByName, orbitId}=net
  const pins=new Map((await rows<{world:string;x:number;y:number}>(db,
    'SELECT world,x,y FROM marches_places WHERE world=ANY($1)',[ids])).map(p=>[p.world,{x:p.x,y:p.y}]))
  const ownLord=!!member&&await isLord(db,member)
  const militarySites=projection || staff || !cycle?.trading ? [] : await warMap(db,n)
  const orbital=await orbitalCycle(db,n)
  const blockCycle=cycle?.state==='publié'?n:n-1
  const blocks=new Set((await rows(db,'SELECT fief FROM war_blockades WHERE cycle=$1',[blockCycle])).map(b=>b.fief))
  const draws=await rows<{site:string;cycle:number}>(db,`SELECT DISTINCT result->'bataille'->>'lieu' AS site,cycle
    FROM war_reports WHERE cycle=(SELECT max(number) FROM eco_cycles WHERE state='publié')
    AND result->'bataille'->>'verdict'='statu quo' AND result->'bataille'->>'lieu' IS NOT NULL`)
  const stalemates = new Map(draws.map(r=>[r.site,r.cycle]))
  const facts=await rows(db,`SELECT f.id,f.name,f.system_name,w.profile,w.opening,f.holder IS NOT NULL AS titled,h.id AS holder,h.name AS holder_name,h.image AS shield,
    l.name AS liege,c.id AS controller,c.name AS controller_name,c.image AS occupier_shield,
    f.holder IS DISTINCT FROM f.controller AND f.controller IS NOT NULL AS occupied,
    EXISTS(SELECT FROM eco_buildings b WHERE b.fief=f.id AND b.kind='fortification' AND b.active_from<=$2 AND NOT b.damaged) fort,
    g.id AS army,g.display_name,g.description,owner.name AS army_house,owner.id AS army_house_id,owner.image AS army_shield,
    CASE WHEN $4 OR (NOT $3 AND g.house IS DISTINCT FROM $5::text) THEN CASE WHEN p.published AND p.state='actif' AND p.house=g.house THEN nullif(p.sheet->>'nom','') END
         ELSE coalesce(nullif(p.sheet->>'nom',''),officer.alias) END general
    FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id
    LEFT JOIN houses h ON h.id=f.holder AND ((h.listed AND h.state IN ('reconnu','historique')) OR $3) LEFT JOIN houses l ON l.id=h.overlord AND ((l.listed AND l.state IN ('reconnu','historique')) OR $3)
    LEFT JOIN houses c ON c.id=f.controller AND ((c.listed AND c.state IN ('reconnu','historique')) OR $3)
    LEFT JOIN war_groups g ON g.place=f.id LEFT JOIN houses owner ON owner.id=g.house AND ((owner.listed AND owner.state IN ('reconnu','historique')) OR $3)
    LEFT JOIN war_commands cmd ON cmd.army=g.id AND cmd.cycle=$2 LEFT JOIN accounts officer ON officer.id=cmd.officer
    LEFT JOIN people p ON p.account=officer.id
    WHERE f.id=ANY($1::text[]) OR ($3 AND w.fief IS NOT NULL) ORDER BY f.system_name,f.id`,[ids,n,registry,projection,member?.house??null])
  // Reports remain personal: the agent or an explicitly addressed recipient.
  // Never publish the observed count as the current strength.
  const reports=member&&!projection&&!staff?await rows<{army:string;cycle:number;strength:number;location:string}>(db,`SELECT DISTINCT ON (i.army) i.army,i.cycle,i.strength,i.location
    FROM war_intelligence i WHERE i.task='observer' AND i.strength IS NOT NULL AND i.location=ANY($2::text[])
    AND (i.agent=$1 OR EXISTS(SELECT 1 FROM war_dispatches d WHERE d.mission=i.id AND d.recipient=$1))
    ORDER BY i.army,i.cycle DESC,i.id DESC`,[member.id,ids]):[]
  const intelligence=new Map(reports.map(i=>[i.army,{cycle:i.cycle,strength:i.strength,world:byId.get(i.location)!.name}]))
  const legionArt=await publishedFormationImages(db,facts.filter(f=>f.army && f.army_house).map(f=>f.army))
  const chartedNames=new Map<string,string>(facts.map(r=>[r.id,byId.get(r.id)?.name||r.name]))
  const worlds:Territory[]=[]
  for(const f of facts) {
    const sys=layout.systems.find(s=>s.name===f.system_name), cell=positions[f.id], w=byId.get(f.id)
    const width=sys?.big?116:160,height=sys?.big?76:79
    let counter:Counter|undefined
    if(f.army && f.army_house) {
      counter={id:f.army,name:f.display_name||'Légion de '+(w?.name||f.name),house:f.army_house,houseId:f.army_house_id,shield:houseShield(f.army_house_id,f.army_shield),general:f.general,description:f.description,picture:legionArt.get(f.army)}
      if(member?.house===f.army_house_id) counter.canCommission=true
      const report=intelligence.get(f.army)
      if(report)counter.intelligence=report
      const right=!a || projection || staff ? undefined : await commandRight(db,a.id,f.army,n)
      if(mayReadStrength({projection,registry,command:!!right,ownLord:ownLord&&member?.house===f.army_house_id})) {
        counter.strength=(await one(db,'SELECT count(*)::int AS n FROM war_units WHERE army=$1 AND retired IS NULL',[f.army]))!.n
        counter.command=Boolean(right && cycle?.trading)
        if(a && right && cycle?.trading){
          const own=await one(db,'SELECT instructions,revision,priority FROM war_orders WHERE cycle=$1 AND army=$2',[n,f.army])
          const draft=await one(db,'SELECT instructions,priority FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3',[n,f.army,a.id])
          const localDraft=draft?.instructions.carrier?undefined:draft
          const briefing=localDraft??own
          const sites=militarySites.filter(s=>chartedNames.has(s.id) && !s.protected && s.system===f.system_name).map(s=>({id:s.id,name:chartedNames.get(s.id)!,holder:s.holder,controller:s.controller,fort:s.fort}))
          // The orbital desk owns a coupled order. Never turn it silently into a local replacement.
          if(sites.some(s=>s.id===f.id) && !own?.instructions.carrier) counter.sheet={cycle:n,army:f.army,house:right.house,mode:right.mode,
            origin:f.id,sites,loan:!!right.loan,initial:briefing?.instructions??{action:'tenir'},depot:briefing?.instructions.depot??right.depot,
            revision:own?.revision??0,priority:briefing?.priority??100,draft:!!localDraft,units:(await rows(db,'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL ORDER BY born,id',[f.army])).map(u=>String(u.id)),v2:!!await one(db,"SELECT 1 FROM individual_cycle_modules WHERE module='cohortes' AND cycle=$1",[n])}
        }
      }
    }
    worlds.push({position:pins.get(f.id),id:f.id,name:w?.name||f.name,system:f.system_name,x:sys&&cell?sys.x+20+cell[1]*width:-1,
      y:sys&&cell?sys.y+48+cell[0]*height:-1,width,height,art:w?.art??false,sheet:w?.sheet,holder:f.holder,holderName:f.holder_name,
      shield:houseShield(f.holder,f.shield),controller:f.controller_name,occupierShield:houseShield(f.controller,f.occupier_shield),occupied:f.occupied,
      titled:f.titled,controllerId:f.controller,stalemate:stalemates.get(f.id)??null,
      state:(f.titled && f.occupied) || stalemates.has(f.id) ? 'disputée' : f.titled ? 'possession' : 'libre',
      liege:f.liege,profile:w?.profile||(registry?f.profile:'')||'',status:projection?'':w?.status||(registry?f.opening:'')||'',fort:f.fort,blockaded:blocks.has(f.id),counter})
  }
  // Counts describe the size of each system without exposing reserved world IDs, names or positions.
  if (!registry && !(await one(db,'SELECT enabled FROM atlas_visibility_settings_v51 WHERE singleton'))?.enabled) {
    const reserves=await rows<{system:string;total:number}>(db,`SELECT f.system_name AS system, count(*)::int AS total
      FROM welcome_worlds w JOIN fiefs f ON f.id=w.fief WHERE w.opening='réserve' AND NOT (f.id=ANY($1::text[]))
      GROUP BY f.system_name ORDER BY f.system_name`,[ids])
    for (const {system,total} of reserves) {
      const sector=Array.from(systemById.values()).find(s=>s.name===system)
      if (!sector) continue
      for (let i=1;i<=total;i++) worlds.push({
        id:'signal-'+sector.id+'-'+i,name:'Signal '+i,system,x:-1,y:-1,width:0,height:0,
        art:false,holder:null,holderName:null,shield:null,controller:null,occupierShield:null,occupied:false,
        titled:false,controllerId:null,state:'inexplorée',stalemate:null,liege:null,profile:'',status:'',fort:false,blockaded:false,
      })
    }
  }
  const register=registeredSystems(visible, net.systems)
  const systems:WarSystem[]=register.map(entry=>{
    const s=layout.systems.find(x=>x.name===entry.name)
    const anchor=systemByName.get(entry.name)?.anchor
    if(anchor)return {...(s??{x:0,y:0,w:0,h:0,big:false,color:'#64b6b0'}),...entry,anchor,hub:[anchor.x*2490,anchor.y*1650]}
    // Untraced systems have no chart position or orbital permissions. They are
    // selectable in the directory and have a schematic local chart only.
    return s?{...s,id:entry.id,traced:true,h:Math.max(s.h,...worlds.filter(w=>w.system===s.name).map(w=>w.y+w.height-s.y+12))}:{id:entry.id,name:entry.name,traced:false,x:0,y:0,w:0,h:0,big:false,hub:[0,0],color:'#8196a6'}
  })
  const links=gates.map(g=>{const a=systemById.get(g.a)!.name,b=systemById.get(g.b)!.name;return {a,b,points:tracks[gateId(a,b)]||[systems.find(s=>s.name===a)!.hub,systems.find(s=>s.name===b)!.hub]}})
  const flotillas=orbital?await rows<{id:string;name:string;house:string;houseId:string;system:string;strength:number;admiral:string|null;shield:string|null}>(db,`
    SELECT g.id,coalesce(g.display_name,'Flottille de '||h.name) name,h.name AS house,h.id AS "houseId",g.orbit AS system,count(u.id)::int strength,
      max(CASE WHEN $2 OR NOT $3 AND g.house=$4 OR public_person.published AND public_person.state='actif' THEN p.name END) AS admiral,max(h.image::text) AS shield FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
      JOIN houses h ON h.id=g.house AND ((h.listed AND h.state IN ('historique','reconnu')) OR $2) LEFT JOIN war_commands c ON c.cycle=$1 AND c.army=g.id
      LEFT JOIN pro_players p ON p.account=c.officer AND p.house=g.house LEFT JOIN people public_person ON public_person.account=c.officer WHERE g.orbit IS NOT NULL GROUP BY g.id,h.id,h.name ORDER BY g.orbit`,[n,registry,projection,member?.house??null]):[]
  const fleetArt=await publishedFormationImages(db,flotillas.map(f=>f.id))
  const fleetRights=new Map<string,boolean>()
  if(a&&!projection&&!staff)for(const f of flotillas)fleetRights.set(f.id,!!await commandRight(db,a.id,f.id,n))
  const publicFleets=new Map<string,FleetCounter>(flotillas.map((f):[string,FleetCounter]=>{
    const {strength,...publicFields}=f,command=!!fleetRights.get(f.id)
    const known=visibleStrength(strength,{projection,registry,command,ownLord:ownLord&&member?.house===f.houseId})
    return [f.system,{...publicFields,...(known!==undefined?{strength:known}:{}),...(member?.house===f.houseId?{canCommission:true}:{}),...(command&&cycle?.trading?{command:true}:{}),picture:fleetArt.get(f.id),shield:houseShield(f.houseId,f.shield)}]
  }))
  const orbitalZones=systems.filter(s=>s.traced!==false&&orbitId(s.name)&&net.shortestRoutes('solance',s.id!).length).map(s=>({id:orbitId(s.name)!,system:s.name,fleet:publicFleets.get(orbitId(s.name)!)}))
  const navalOrders:Record<string,OrbitalOrderSheet>={},landings:Record<string,OrbitalOrderSheet>={}
  if(a && member && cycle?.trading && !projection && !staff){
    for(const f of flotillas){
      const sheet=await orbitalOrderSheet(db,a.id,f.id,n)
      if(sheet)navalOrders[f.id]=sheet
    }
    if(orbital)for(const w of worlds){
      if(!w.counter?.command)continue
      const sheet=await landingOrderSheet(db,a.id,w.counter.id,n)
      if(sheet)landings[w.counter.id]=sheet
    }
  }
  const cycles = await publishedCampaigns(db)
  const study = staff && !projection ? { gates:candidateRoutes.gates,local:Object.entries(candidateRoutes.systems).flatMap(([system,links])=>links.map(([a,b])=>({system,a,b}))) } : undefined
  return {worlds,systems,links,orbitalZones,navalOrders,landings,cycles,orbital,...(study && {study})}
}
