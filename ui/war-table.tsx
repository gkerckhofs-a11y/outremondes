'use client'
import { useRef, useState } from 'react'
import type { Territory, TerritoryState, warTable } from '../lib/war-table'
import { systems as catalogueSystems } from '../lib/gate-network'
import { OrderForm } from './war-order'
import { StrategicChart, SystemsMiniMap, stateLabels } from './strategic-chart'

type Board = Awaited<ReturnType<typeof warTable>>
type Filter = 'tous' | TerritoryState
const filters: {id:Filter;label:string}[] = [{id:'tous',label:'Tous'},{id:'libre',label:'Non attribuées'},{id:'possession',label:'Possessions'},{id:'disputée',label:'Disputées'},{id:'inexplorée',label:'Non révélées'}]
const normalise=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function address(region:string, world:string) {
  const url=new URL(window.location.href),system=catalogueSystems.find(s=>s.name===region)
  if(system) url.searchParams.set('systeme',system.id); else url.searchParams.delete('systeme')
  if(world) url.searchParams.set('monde',world); else url.searchParams.delete('monde')
  url.searchParams.delete('zoom');url.searchParams.delete('centre')
  window.history.replaceState(window.history.state,'',url)
}
function WorldDetail({w,publicView}:{w:Territory;publicView:boolean}) {
  if (w.state==='inexplorée') return <div className="world-facts"><small>Système de {w.system}</small><h2>{w.name}</h2>
    <p>Cette planète figure à l’inventaire du système. Son nom sera révélé lors de son ouverture par la régie.</p></div>
  return <>
    <div className={'world-cover'+(w.art?' illustrated':'')}>{w.art ? <img className="war-planet" src={'/planche/p/'+w.id} alt={'Planche de '+w.name}/> : <span className="world-emblem" aria-hidden="true"/>}
      <span className={'world-status '+w.state}><i aria-hidden="true"/>{stateLabels[w.state]}</span></div>
    <div className="world-facts"><small>Système de {w.system}</small><h2>{w.name}</h2>
      <dl><dt>Titulaire</dt><dd>{w.shield && <img className="war-crest" src={w.shield} alt="Blason du titulaire"/>}{w.holderName || (w.titled?'Maison non publiée':'Aucun titre attribué')}</dd>
        <dt>Contrôle</dt><dd>{w.occupierShield && <img className="war-crest" src={w.occupierShield} alt="Blason du contrôle"/>}{w.controller||'Aucune Maison publiée'}</dd>
        {w.liege && <><dt>Suzerain</dt><dd>{w.liege}</dd></>}
        {w.profile && <><dt>Profil</dt><dd>{w.profile}</dd></>}
      </dl>
      {w.occupied && w.titled && <p className="dispute-note">Le titre et le contrôle de ce fief relèvent de deux Maisons différentes.</p>}
      {w.stalemate!==null && <p className="dispute-note">Bataille indécise au cycle {w.stalemate}, dernier cycle publié.</p>}
      {(w.fort||w.blockaded) && <p>{[w.fort&&'Bastion actif',w.blockaded&&'Blocus orbital en cours'].filter(Boolean).join(' · ')}</p>}
      {w.counter && <section className="world-garrison"><small>Légion en station</small><h3>{w.counter.name}</h3><p>{w.counter.house}{w.counter.general && ' · '+w.counter.general}</p>
        {w.counter.strength!==undefined && <p>Force · {w.counter.strength}</p>}
        {!publicView && w.counter.sheet && <details><summary>Préparer et sceller un ordre</summary><OrderForm {...w.counter.sheet} back="/jeu/table-de-guerre"/></details>}
        {!publicView && w.counter.command && !w.counter.sheet && <a href={'/jeu/armees#'+encodeURIComponent(w.counter.id)}>Préparer un ordre</a>}
      </section>}
    </div>
  </>
}

export function WarTable({worlds,systems,links,orbitalZones,orbital,study,initialRegion='',initialWorld='',publicView=false}:Board & {initialRegion?:string;initialWorld?:string;publicView?:boolean}) {
  const [selected,select]=useState(initialWorld),[region,setRegion]=useState(initialRegion)
  const [term,search]=useState(''),[forces,setForces]=useState(false),[list,showList]=useState(false),[filter,setFilter]=useState<Filter>('tous')
  const [orbitalSelection,setOrbital]=useState(''),[showStudy,setStudy]=useState(false)
  const frame=useRef<HTMLDivElement>(null),detail=useRef<HTMLElement>(null)
  const world=worlds.find(x=>x.id===selected),fleet=orbitalZones.find(z=>z.system===orbitalSelection)?.fleet
  const scope=worlds.filter(p=>!region||p.system===region)
  const visible=scope.filter(p=>(filter==='tous'||p.state===filter)&&(!forces||p.counter)&&normalise(p.name).includes(normalise(term.trim())))
  const matching=new Set(visible.map(w=>w.id))
  function openSystem(name:string) { setRegion(name);select('');setOrbital('');search('');showList(false);address(name,'') }
  function revealDetails() {
    if (window.matchMedia('(max-width: 750px)').matches) requestAnimationFrame(()=>detail.current?.scrollIntoView({
      block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',
    }))
  }
  function pick(w:Territory) { setRegion(w.system);select(w.id);setOrbital('');search('');showList(false);address(w.system,w.id);revealDetails() }
  function deselect(){ select('');setOrbital('');address(region,'') }
  function reset() {openSystem('');setFilter('tous');setForces(false);setStudy(false)}
  function showOrbit(name:string){setRegion(name);select('');setOrbital(name);search('');showList(false);address(name,'');revealDetails()}
  const listMode=list||!!term.trim()
  const counts={tous:scope.length,libre:0,possession:0,disputée:0,inexplorée:0}; for(const w of scope) counts[w.state]++
  return <div className="war-table official-chart" ref={frame}>
    <div className="war-tools">
      <label>Système<select aria-label="Système" value={region} onChange={e=>openSystem(e.target.value)}><option value="">Tous les systèmes</option>{systems.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
      <label>Rechercher un monde<input type="search" value={term} placeholder="Nom de la planète" onChange={e=>{search(e.target.value);if(selected||orbitalSelection)deselect()}}/></label>
      <button className="view-switch" onClick={()=>{if(listMode){search('');showList(false)}else showList(true)}}>{listMode?'Voir la carte':'Vue liste'}</button>
      <button onClick={reset}>Vue générale</button><button onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void frame.current?.requestFullscreen?.()?.catch(()=>{})}}>Plein écran</button>
    </div>
    <div className="territory-filters" role="group" aria-label="Statut des territoires">{filters.map(f=><button key={f.id} type="button" aria-pressed={filter===f.id} onClick={()=>{setFilter(f.id);if(world && f.id!=='tous' && f.id!==world.state)deselect()}}>
      {f.id!=='tous' && <i className={'legend-symbol '+f.id} aria-hidden="true"/>}{f.label} <span>{counts[f.id]}</span></button>)}
      <label><input type="checkbox" checked={forces} onChange={e=>{setForces(e.target.checked);if(e.target.checked&&!world?.counter)deselect()}}/> Légions présentes</label>
      {study && <label><input type="checkbox" checked={showStudy} onChange={e=>setStudy(e.target.checked)}/> Étudier les routes proposées</label>}
    </div>
    <div className="war-layout"><section className="war-stage" aria-label="Carte des territoires">
      <div className="chart-caption"><span>{region?<><button onClick={()=>openSystem('')}>Imperium</button> <b aria-hidden="true">/</b> {region}</>:'Vue de l’Imperium'}</span><small>{region?scope.length+' planètes':systems.length+' systèmes · '+links.length+' liaisons'}</small></div>
      {listMode ? <ul className="war-list" aria-label="Planètes de la carte">{visible.map(p=><li key={p.id}><button onClick={()=>pick(p)}><i className={'legend-symbol '+p.state} aria-hidden="true"/><span>{p.name} <small>{p.system}</small></span><span>{stateLabels[p.state]}</span></button></li>)}</ul> :
        <StrategicChart {...{worlds,systems,links,region,selected,matching,showStudy,study,orbital,orbitalZones}} onSystem={openSystem} onWorld={pick} onOrbit={showOrbit}/>}
      {!visible.length && <p className="map-empty">Aucune planète ne correspond à cette sélection.</p>}
      {!listMode && <p className="map-key">{region?'Touchez une planète pour consulter son territoire.':'Touchez un système pour explorer ses planètes.'} <span>◇ Porte du Ciel</span> <span>⚑ Légion</span></p>}
      {region && !listMode && <nav className="war-minimap" aria-label="Minicarte des systèmes"><SystemsMiniMap {...{systems,links,region}} onSystem={openSystem}/><button onClick={()=>openSystem('')}>← Toute la carte</button></nav>}
      {showStudy && study && <p role="status">Étude du greffe · {region?study.local.filter(e=>e.system===region).length+' frontières proposées dans '+region:study.gates.length+' correspondances proposées'}. Les pointillés indiquent des trajets à l’étude.</p>}
      {orbital && <details><summary>Zones orbitales</summary>{orbitalZones.filter(z=>!region||z.system===region).map(z=><button key={z.system} onClick={()=>showOrbit(z.system)}>{z.system} · {z.fleet?z.fleet.name:'Zone libre de flottille'}</button>)}</details>}
    </section><aside ref={detail} className="war-detail" aria-live="polite">{orbitalSelection?<div className="world-facts"><small>Zone orbitale territoriale</small><h2>{orbitalSelection}</h2>{fleet?<><h3>{fleet.name}</h3><p>{fleet.house} · {fleet.strength} escadre(s)</p>{fleet.admiral && <p>Amiral · {fleet.admiral}</p>}</>:<p>Aucune flottille en station.</p>}{!publicView && <a href="/jeu/flottilles">Ouvrir le commandement orbital</a>}<button onClick={deselect}>Retour aux planètes</button></div>
      :world?<><WorldDetail w={world} publicView={publicView}/><button className="chart-back" onClick={deselect}>← Planètes du système</button></>
      :<div className="territory-index"><h2>{region?'Planètes de '+region:'Systèmes de l’Imperium'}</h2>
        {region?visible.map(w=><button key={w.id} onClick={()=>pick(w)}><i className={'legend-symbol '+w.state} aria-hidden="true"/><span>{w.name}</span><small>{stateLabels[w.state]}</small></button>)
          :systems.map(s=>{const hits=visible.filter(w=>w.system===s.name).length;return <button key={s.name} onClick={()=>openSystem(s.name)}><i className="system-swatch" style={{background:s.color}}/><span>{s.name}</span><small>{hits} planètes</small></button>})}
      </div>}</aside></div>
  </div>
}
