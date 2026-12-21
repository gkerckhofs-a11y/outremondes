'use client'
import {useState} from 'react'
import type {Suggestion} from '../lib/player-guide'

const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ')
const terms=(s:string)=>fold(s).split(/\s+/).filter(w=>w.length>1&&!['je','veux','souhaite','mon','ma','mes','un','une','des','le','la','les','de','du','comment','puis','faire','pour','est','ce','que','me','au','aux','dans','avec','ou','peux','pouvoir'].includes(w))

export function IntentFinder({items,initial,startGroup,beginner=false}:{items:Suggestion[];initial:string;startGroup?:string;beginner?:boolean}){
 const [q,setQ]=useState(initial)
 const [group,setGroup]=useState(startGroup||'Tout')
 const [all,setAll]=useState(false)
 const words=terms(q)
 const visible=items.filter(i=>{
   if(group!=='Tout'&&group!==i.group)return false
   if(!words.length)return true
   const text=fold([i.title,i.detail,i.group,i.keywords,i.note,...i.steps].join(' '))
   return words.every(w=>text.includes(w))
 })
 const firstByGroup=visible.filter((item,index)=>visible.findIndex(other=>other.group===item.group)===index)
 const featured=beginner?['missive','bureau','atlas','parent'].flatMap(id=>visible.filter(item=>item.id===id)):firstByGroup
 const limited=!all&&!q.trim()&&group==='Tout'&&visible.length>4
 return <section id="activites" className="nexus-finder" aria-label="Trouver une activité">
   <label>Que souhaitez-vous faire ?
    <input type="search" maxLength={100} value={q} placeholder="Écrire, gagner de l’Aura, voyager…" onChange={e=>{setQ(e.target.value);setGroup('Tout')}}/>
   </label>
   <div className="nexus-filters" role="group" aria-label="Filtrer les activités">
    {['Tout',...new Set(items.map(i=>i.group))].map(k=><button type="button" key={k} aria-pressed={group===k} onClick={()=>{setGroup(k);setAll(false)}}>{k}</button>)}
   </div>
   <p role="status">{visible.length===0?'Aucune activité trouvée. Essayez un verbe ou le nom d’un métier.':visible.length+' piste'+(visible.length===1?'':'s')+' à explorer'}</p>
   <div className="nexus-options">{(limited?featured:visible).map(i=><article className="panel" key={i.id}>
    <small>{i.group}</small><h2><a href={i.href}>{i.title}</a></h2><p>{i.detail}</p>
    <details className="activity-lesson">
      <summary aria-label={'Tutoriel pas à pas · '+i.title}>Tutoriel pas à pas</summary>
      {i.note&&<p className="activity-note">{i.note}</p>}
      <ol>{i.steps.map(step=><li key={step}>{step}</li>)}</ol>
      <a href={i.href}>Ouvrir « {i.title} »</a>
    </details>
   </article>)}</div>
   {limited&&<button type="button" onClick={()=>setAll(true)}>Voir les {visible.length} pistes</button>}
   {q.trim()&&<p><a href={'/jeu/recherche?q='+encodeURIComponent(q.trim())}>Rechercher « {q.trim()} » dans les règles et les registres</a></p>}
   {(q||group!=='Tout')&&<button type="button" onClick={()=>{setQ('');setGroup('Tout')}}>Effacer les filtres</button>}
 </section>
}
