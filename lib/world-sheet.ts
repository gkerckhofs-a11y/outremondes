import { ofPlace } from './gate-network'
import { materials, names, profiles, resources, type Profile } from './economy-rules'

export type WorldSheet = {href:string; landscape:string; alt:string; resources:string; production:string}
export const atlasHref=(id:string)=>'/atlas/'+encodeURIComponent(id)
export const landscapeHref=(id:string)=>'/planche/paysage/'+encodeURIComponent(id)
export const warWorldHref=(system:string,id:string)=>'/carte?'+new URLSearchParams(system?{systeme:system,monde:id}:{monde:id})
export function worldSheet(id:string,name:string,profile:string,local:string,description:string,specialty?:string):WorldSheet {
  const base=Object.hasOwn(profiles,profile)?profiles[profile as Profile]:undefined
  const goods=base?materials.filter(r=>base[r]>0).map(r=>names[r]).join(' · '):''
  const receipt=base?resources.filter(r=>base[r]>0).map(r=>{
    const n=base[r]
    if(r==='N') return n+' unité'+(n>1?'s':'')+' de Nacre noire'
    if(r==='A' && n===1) return '1 alliage'
    return n+' '+names[r].toLocaleLowerCase('fr')
  }).join(' · '):''
  return {href:atlasHref(id),landscape:landscapeHref(id),alt:'Paysage '+ofPlace(name)+(description?' · '+description:''),
    resources:base?([goods,specialty].filter(Boolean).join(' — ')||'Aucune ressource matérielle produite.'):(local||'Aucune ressource matérielle répertoriée.'),
    production:base?(receipt || 'Aucune production'):'Rendement non consigné'}
}
