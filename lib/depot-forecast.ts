import { materials, resources, projectCosts, fiefIncome, warehouseExtra, standardCapacity, type Resource } from './economy-rules'
import type { TitledWorld } from './economy-ledger'

export type Position = { resource:string; available:number|string; reserved:number|string; fief?:string|null }
export type Work = { task:string; building:string; state:string; fief:string }
export function balances(rows: readonly Position[]) {
  return Object.fromEntries(resources.map(k=>[k,rows.reduce((s,r)=>r.resource===k
    ? {available:s.available+Number(r.available),reserved:s.reserved+Number(r.reserved)}:s,
    {available:0,reserved:0})])) as Record<Resource,{available:number;reserved:number}>
}

type Storage = { used:Record<'V'|'A'|'N',number>; cap:Record<'V'|'A'|'N',number> }
export function depotForecast(world:TitledWorld,home:string,positions:readonly Position[],storage:Storage|undefined,works:readonly Work[]) {
  const local=balances(positions.filter(p=>p.fief===world.id))
  const controlled=world.holder===home && world.controller===home
  const income=controlled?fiefIncome(world):null
  const upgrade=works.some(p=>p.fief===world.id && p.state==='exécuté' && p.building==='entrepôt')
  return materials.map(key=>{
    const {available,reserved}=local[key]
    const stock={key,available,reserved}
    if(!controlled || !storage)return {...stock,space:null}
    const used=storage.used[key],cap=storage.cap[key]
    const free=Math.max(0,cap-used),other=Math.max(0,used-available-reserved)
    const nextCap=upgrade?standardCapacity[key]+warehouseExtra:cap
    const production=income?.base[key]??null
    const loss=production===null?null:Math.max(0,production-Math.max(0,nextCap-used))
    return {...stock,space:{used,cap,other,free,nextCap,production,loss}}
  })
}

// Les crédits sont communs, les alliages doivent être présents sur le fief.
// Les établissements professionnels ont un payeur distinct.
export function projectGaps(positions:readonly Position[],projects:readonly Work[]) {
  let credits=0
  const alloy=new Map<string,number>()
  for(const p of projects) {
    if(p.state!=='préparé'||p.task==='établissement'||!Object.hasOwn(projectCosts,p.task))continue
    const cost=projectCosts[p.task as keyof typeof projectCosts]
    credits+=cost.C
    alloy.set(p.fief,(alloy.get(p.fief)??0)+cost.A)
  }
  for(const [id,n] of alloy)alloy.set(id,Math.max(0,n-balances(positions.filter(p=>p.fief===id)).A.available))
  return {credits:Math.max(0,credits-balances(positions).C.available),alloy}
}
