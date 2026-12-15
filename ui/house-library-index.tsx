'use client'
import {useState} from 'react'
export type Shelf={title:string;description:string;href:string;entries:{label:string;href:string}[]}
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,' ')
export function LibraryIndex({shelves}:{shelves:Shelf[]}){
 const [query,setQuery]=useState('')
 const words=fold(query).trim().split(/\s+/)
 const matches=(s:string)=>words.every(w=>fold(s).includes(w))
 const results=shelves.map(s=>matches(s.title+' '+s.description)?s:{...s,entries:s.entries.filter(e=>matches(e.label))})
   .filter(s=>s.entries.length||matches(s.title+' '+s.description))
 return <>
   <label className="house-catalog-search">Rechercher dans le catalogue
     <input type="search" placeholder="Une rubrique, un titre, un nom…" value={query} onChange={e=>setQuery(e.target.value)}/>
   </label>
   <div role="status">{query.trim()&&(results.length?results.length+' rubrique'+(results.length>1?'s':''):'Aucun document trouvé.')}</div>
   <div className="house-catalog">{results.map(s=><section className="panel" key={s.href}>
     <h2><a href={s.href}>{s.title}</a></h2><p>{s.description}</p>
     {s.entries.length>0&&<ul>{s.entries.slice(0,query.trim()?s.entries.length:3).map(e=><li key={e.href}><a href={e.href}>{e.label}</a></li>)}</ul>}
     {!query.trim()&&s.entries.length>3&&<a href={s.href}>Tout consulter ({s.entries.length})</a>}
   </section>)}</div>
 </>
}
