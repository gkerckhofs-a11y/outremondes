'use client'
import { useState } from 'react'

type World = {id:string;name:string;system:string;unserved:boolean}
const normalize=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('fr')
export function TravelDestination({worlds,initial,label}:{worlds:World[];initial:string;label:string}){
  const [query,setQuery]=useState('')
  const [selected,setSelected]=useState(initial)
  const filtered=worlds.filter(w=>normalize(w.name+' '+w.system).includes(normalize(query.trim())))
  const groups=new Map<string,World[]>()
  for(const w of filtered){const group=groups.get(w.system)??[];group.push(w);groups.set(w.system,group)}
  return <>
    <label>Rechercher un monde<input type="search" value={query} placeholder="Nom ou système" onChange={e=>{
      const value=e.target.value
      setQuery(value)
      if(!worlds.some(w=>w.id===selected&&normalize(w.name+' '+w.system).includes(normalize(value.trim()))))setSelected('')
    }}/></label>
    <label>{label}<select name="monde" value={selected} onChange={e=>setSelected(e.target.value)} required>
      <option value="">{filtered.length?'Choisir un monde':'Aucun monde trouvé'}</option>
      {Array.from(groups,([system,options])=><optgroup key={system} label={system}>{options.map(w=><option key={w.id} value={w.id}>{w.name}{w.unserved?' · non desservi':''}</option>)}</optgroup>)}
    </select></label>
  </>
}
