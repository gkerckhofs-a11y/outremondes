import { materials,names,type Resource } from '../lib/economy-rules'
const art={C:'credits',V:'vivres',A:'alliages',N:'nacre'}
export function Medal({kind,size=26}:{kind:Resource;size?:number}){
  return <img className="resource-medal" alt="" aria-hidden="true" width={size} height={size} src={'/art/intendance/'+art[kind]+'.webp'}/>
}
export function WorldResources({text}:{text:string}){
  const goods=text.split(' — ')[0].split(' · ')
  return <p>{materials.filter(k=>goods.includes(names[k])).map(k=><Medal key={k} kind={k}/>)}{text}</p>
}
