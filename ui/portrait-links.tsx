import {cache} from 'react'
import {publicPeople} from '../lib/community'
import {pool,rows} from '../lib/db'
import {portraits612} from '../lib/portraits-612'

type Person={id:string;nom:string;dyn_ref:string}
export function makeDirectory(people:Person[]){
 const refs=new Map(people.map(p=>[p.dyn_ref,p]))
 const names=new Map<string,Person|null>()
 for(const p of people){
   const parts=p.nom.trim().split(/\s+/)
   for(const name of new Set([p.nom,parts[0],...(parts[1]==='III'?[parts.slice(0,2).join(' ')]:[])])){
     if(name.length<3)continue
     names.set(name,names.has(name)?null:p)
   }
 }
 const keys=[...names.keys()].sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
 const pattern=keys.length?new RegExp('(?<![\\p{L}\\p{M}\\d-])('+keys.join('|')+')(?![\\p{L}\\p{M}\\d-])','gu'):null
 function link(line:string,self?:string){
   if(!pattern)return line
   return line.split(pattern).map((part,i)=>{
     const p=i%2?names.get(part):null
     return !p||p.id===self?part:<a key={i} href={'/personnages/'+p.id} title={p.nom}>{part}</a>
   })
 }
 return {refs,link}
}
// The directory is deliberately limited to the public projection for this request.
export const portraitDirectory=cache(async()=>makeDirectory(await rows<Person>(pool(),`SELECT id,nom,dyn_ref FROM (${publicPeople}) p WHERE dyn_ref IS NOT NULL AND nom IS NOT NULL`)))
export async function CourtPortrait({code}:{code:string}){
 const entry=portraits612[code]
 if(!entry)return null
 const {refs,link}=await portraitDirectory()
 const [title,scene,peer,story,other]=entry,person=refs.get(code),friend=refs.get(peer),next=refs.get(other)
 if(!person)return null
 return <section className="panel court-portrait">
   <h2>{title}</h2><p>{link(scene,person.id)}</p>
   {friend&&<div className="court-tie"><h3><a href={'/personnages/'+friend.id}>{friend.nom}</a></h3><p>{link(story,person.id)}</p></div>}
   {next&&<p className="court-next">Autre portrait à découvrir · <a href={'/personnages/'+next.id}>{next.nom}</a></p>}
 </section>
}
