import { localFreight, projectCosts } from './economy-rules'

export const houseActKinds=['construction','convoi'] as const
export type HouseActKind=typeof houseActKinds[number]
export const houseActSkills:Record<HouseActKind,readonly string[]>={
 construction:['GESTION','INGENIERIE'],
 convoi:['LOGISTIQUE'],
}
export const canPrepareHouseAct=(skills:readonly string[],kind:HouseActKind)=>houseActSkills[kind].some(s=>skills.includes(s))
export const houseActModels=[
 ['entrepôt/entrepôt','Construire un entrepôt'],
 ['fortification/fortification','Construire une fortification'],
 ['chantier naval/chantier naval','Construire un chantier naval'],
 ['réparer/entrepôt','Réparer un entrepôt'],
 ['réparer/fortification','Réparer une fortification'],
 ['réparer/exploitation','Réparer une exploitation'],
 ['réparer/chantier naval','Réparer un chantier naval'],
] as const
export function houseActModel(model:string){
 const entry=houseActModels.find(([id])=>id===model)
 if(!entry)return null
 const [task]=entry[0].split('/')
 const cost=projectCosts[task as keyof typeof projectCosts]
 return {id:entry[0],label:entry[1],cost}
}
export const houseActFreight=localFreight
export type ConstructionDraft={fief:string;modèle:string}
export type FreightDraft={origine:string;destination:string;v:string;a:string;n:string}
export type HouseActPayload=ConstructionDraft|FreightDraft
export const houseActStates=['brouillon','transmis','à corriger','refusé','signé','retiré'] as const
export type HouseActState=typeof houseActStates[number]
export function houseActCost(payload:HouseActPayload){
 if('modèle' in payload){
  const m=houseActModel(payload.modèle)
  return m?m.cost.C+' C et '+m.cost.A+' A à la clôture':'Modèle indisponible'
 }
 return houseActFreight.cost+' C réservé à la signature ; '+[payload.v+' V',payload.a+' A',payload.n+' N'].join(' · ')
}
