import { systems, type ChartSystem } from './gate-network'

// Only pass names from the visibility-filtered Atlas register. This registry is
// informational: it never authorizes a gate, voyage, orbit or military order.
export type RegisteredSystem={id:string;name:string;traced:boolean}
export function registeredSystemId(name:string):string{
 return systems.find(s=>s.name===name)?.id??(['Arven','Cyane','Isambre'].includes(name)?name.toLowerCase():undefined)??'registre-'+Array.from(new TextEncoder().encode(name),b=>b.toString(16).padStart(2,'0')).join('')
}
export function registeredSystems(worlds:readonly {system:string}[], chart:ChartSystem[]=systems):RegisteredSystem[]{
 const canonical=chart.map(s=>({id:s.id,name:s.name,traced:true}))
 const known=new Set(canonical.map(s=>s.name))
 const discoveries=[...new Set(worlds.map(w=>w.system).filter(n=>n.trim()&&!known.has(n)))].sort((a,b)=>a.localeCompare(b,'fr'))
 return [...canonical,...discoveries.map(name=>({id:registeredSystemId(name),name,traced:false}))]
}
export function registeredSystemHref(name:string){return '/atlas/systemes/'+registeredSystemId(name)}
