'use client'
import {useState} from 'react'
import type {Suggestion} from '../lib/player-guide'

const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[’']/g,' ')
const terms=(s:string)=>fold(s).split(/\s+/).filter(w=>w.length>1&&!['je','veux','souhaite','mon','ma','mes','un','une','des','le','la','les','de','du','comment','puis','faire','pour'].includes(w))

export function IntentFinder({items,initial,startGroup}:{items:Suggestion[];initial:string;startGroup?:string}){
 const [q,setQ]=useState(initial)
 const [group,setGroup]=useState(startGroup||'Tout')
 const [all,setAll]=useState(false)
 const words=terms(q)
 const visible=items.filter(i=>(group==='Tout'||group===i.group)&&
   words.every(w=>fold([i.title,i.detail,i.group,i.keywords].join(' ')).includes(w)))
 const limited=!all&&!q.trim()&&group==='Tout'&&visible.length>4
 return <section className="nexus-finder" aria-label="Trouver une activité">
   <label>Que souhaitez-vous faire ?
    <input type="search" maxLength={100} value={q} placeholder="Écrire, gagner de l’Aura, voyager…" onChange={e=>{setQ(e.target.value);setGroup('Tout')}}/>
   </label>
   <div className="nexus-filters" role="group" aria-label="Filtrer les activités">
    {['Tout',...new Set(items.map(i=>i.group))].map(k=><button type="button" key={k} aria-pressed={group===k} onClick={()=>{setGroup(k);setAll(false)}}>{k}</button>)}
   </div>
   <p role="status">{visible.length===0?'Aucune activité trouvée. Essayez un verbe ou le nom d’un métier.':visible.length+' piste'+(visible.length===1?'':'s')+' à explorer'}</p>
   <div className="nexus-options">{(limited?visible.slice(0,4):visible).map((i,n)=><article className="panel" key={i.href+n}>
    <small>{i.group}</small><h2><a href={i.href}>{i.title}</a></h2><p>{i.detail}</p>
   </article>)}</div>
   {limited&&<button type="button" onClick={()=>setAll(true)}>Voir les {visible.length} pistes</button>}
   {q.trim()&&<p><a href={'/jeu/recherche?q='+encodeURIComponent(q.trim())}>Rechercher « {q.trim()} » dans les règles et les registres</a></p>}
   {(q||group!=='Tout')&&<button type="button" onClick={()=>{setQ('');setGroup('Tout')}}>Effacer les filtres</button>}
 </section>
}
