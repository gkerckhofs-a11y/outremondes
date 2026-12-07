import { catalogue } from './catalogue'
import { neighbours, systemById } from './gate-network'
import { resolveLand, type Army, type Site } from './war-resolver'
import type { Territory, warTable } from './war-table'

type Board = Awaited<ReturnType<typeof warTable>>
export type DrillPhase = 'deploiement' | 'bilan'
type HouseId = 'valdrenn' | 'ordan' | 'sereim'
type Kind = 'legion' | 'flotte'
export type DrillFormation = {
  id:string; kind:Kind; houseId:HouseId; house:string; shield:string; name:string;
  location:string; place:string; system:string; size:number; origin:string
}
export type FormationDrill = {phase:DrillPhase; units:DrillFormation[]}
const roster: {house:HouseId;kind:Kind;name:string;origin:string;size:number}[] = [
  {house:'valdrenn',kind:'legion',name:'Légion des Verrières',origin:'ilyne',size:3},
  {house:'valdrenn',kind:'flotte',name:'Flottille du Cerf couronné',origin:'meros',size:3},
  {house:'ordan',kind:'legion',name:'Veilleurs de Ronce',origin:'ronce',size:2},
  {house:'ordan',kind:'flotte',name:'Flottille de l’Horizon',origin:'orvane',size:2},
  {house:'sereim',kind:'legion',name:'Garde des Deux Clefs',origin:'nevane',size:2},
  {house:'sereim',kind:'flotte',name:'Flottille des Deux Clefs',origin:'halys',size:2},
]
const landTitles:Record<string,HouseId> = {ilyne:'valdrenn',ronce:'ordan',selas:'ordan',nevane:'sereim'}
const orbits:Record<string,HouseId> = {meros:'valdrenn',orvane:'ordan',halys:'sereim',solance:'sereim'}
const houses=new Map(catalogue.houses.map(h=>[h.id,h]))
const planets=new Map(catalogue.planets.map(w=>[w.id,w]))
const shield=(id:HouseId)=>'/art/'+id+'.png'

function initialForces(kind:Kind):Army[] {
  return roster.filter(f=>f.kind===kind).map(f=>({
    id:f.kind+'-'+f.house,house:f.house,origin:f.origin,
    units:Array.from({length:f.size},(_,i)=>({id:f.kind+'-'+f.house+'-'+i,paid:true})),
  }))
}
function sites(titles:Record<string,HouseId>,orbit=false):Site[] {
  return Object.entries(titles).map(([id,house])=>({
    id,system:orbit?'orbite':planets.get(id)!.system,holder:house,controller:house,ancestral:null,fort:false,
  }))
}

// Both positions are a read-only exercise. Only public map geography comes from the current campaign.
export function formationExercise(geography:Pick<Board,'worlds'|'systems'|'links'>,phase:DrillPhase) {
  const land=resolveLand(sites(landTitles),initialForces('legion'),phase==='bilan'?{
    'legion-valdrenn':{action:'attaquer',target:'ronce'},'legion-ordan':{action:'tenir',retreats:['selas']},
  }:{})
  // The exercise grants Sereïm both anchorages and a paid passage on the active Halys–Solance gate.
  // The orbital engine uses the same tactical resolver after validating a friendly navigation.
  const navigation=phase==='bilan' && neighbours.get('halys')?.includes('solance') && orbits.halys===orbits.solance
  const space=resolveLand(sites(orbits,true),initialForces('flotte'),navigation?{'flotte-sereim':{action:'marcher',target:'solance'}}:{})
  const positions=new Map([...land.positions,...space.positions].map(p=>[p.id,p]))
  const units:DrillFormation[]=roster.flatMap(f=>{
    const id=f.kind+'-'+f.house,p=positions.get(id)
    if (!p?.place) return []
    const planet=f.kind==='legion'?planets.get(p.place):undefined
    const system=planet?.system??systemById.get(p.place)!.name
    return [{id,kind:f.kind,houseId:f.house,house:houses.get(f.house)!.name,shield:shield(f.house),name:f.name,
      location:p.place,place:planet?.name??system,system,size:p.units.length,origin:f.origin}]
  })
  const worlds:Territory[]=geography.worlds.map(w=>{
    const owner=landTitles[w.id],control=land.captures[w.id] as HouseId|undefined,controller=control??owner
    const legion=units.find(u=>u.kind==='legion' && u.location===w.id)
    return {id:w.id,name:w.name,system:w.system,x:w.x,y:w.y,width:w.width,height:w.height,art:w.art,sheet:w.sheet,
      titled:!!owner,holder:owner??null,holderName:owner?houses.get(owner)!.name:null,shield:owner?shield(owner):null,
      controllerId:controller??null,controller:controller?houses.get(controller)!.name:null,occupierShield:controller?shield(controller):null,
      occupied:!!owner && controller!==owner,state:w.state==='inexplorée'?'inexplorée':controller!==owner?'disputée':owner?'possession':'libre',
      liege:null,profile:w.profile,status:'',fort:false,blockaded:false,stalemate:null,
      counter:legion?{id:legion.id,name:legion.name,house:legion.house,houseId:legion.houseId,shield:legion.shield,general:null,strength:legion.size}:undefined}
  })
  const orbitalZones=geography.systems.map(s=>{
    const f=units.find(u=>u.kind==='flotte'&&u.system===s.name)
    return {id:[...systemById.values()].find(x=>x.name===s.name)?.id??'',system:s.name,fleet:f?{id:f.id,name:f.name,house:f.house,houseId:f.houseId,shield:f.shield,system:f.location,strength:f.size,admiral:null,picture:undefined}:undefined}
  })
  const board:Board={worlds,systems:geography.systems,links:geography.links,orbital:true,orbitalZones,navalOrders:{},landings:{},cycles:[]}
  const drill:FormationDrill={phase,units}
  return {board,drill}
}
