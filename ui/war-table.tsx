'use client'
import { WorldResources } from './resource-medal'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { WarGlobe } from './war-globe'
import type { Territory, TerritoryState, warTable } from '../lib/war-table'
import { systems as catalogueSystems } from '../lib/gate-network'
import { registeredSystemHref, registeredSystemId } from '../lib/stellar-register'
import type { DrillFormation, DrillPhase, FormationDrill } from '../lib/formation-exercise'
import { FormationGallery } from './formation-gallery'
import { FormationPortrait, FormationPiece, forceSize } from './formation-piece'
import { OrbitalOrder, type OrbitalPick, type OrbitalSelection } from './orbital-order'
import { OrderForm } from './war-order'
import { StrategicChart, SystemsMiniMap, stateLabels } from './strategic-chart'

const WarRonce = dynamic(()=>import('./war-ronce').then(m=>m.WarRonce),{
  loading:()=><p role="status">Les légions gagnent le plateau de Ronce…</p>
})

type Board = Awaited<ReturnType<typeof warTable>>
type Filter = 'tous' | TerritoryState
const filters: {id:Filter;label:string}[] = [{id:'tous',label:'Tous'},{id:'libre',label:'Non attribuées'},{id:'possession',label:'Possessions'},{id:'disputée',label:'Disputées'},{id:'inexplorée',label:'Non révélées'}]
const normalise=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function address(region:string, world:string, orbit=false, formation?:DrillFormation) {
  const url=new URL(window.location.href)
  if(region) url.searchParams.set('systeme',registeredSystemId(region)); else url.searchParams.delete('systeme')
  if(world) url.searchParams.set('monde',world); else url.searchParams.delete('monde')
  if(orbit) url.searchParams.set('orbite','1'); else url.searchParams.delete('orbite')
  if(formation) {url.searchParams.set('formation',formation.id);url.searchParams.set('maison',formation.houseId)}
  else url.searchParams.delete('formation')
  url.searchParams.delete('zoom');url.searchParams.delete('centre')
  window.history.replaceState(window.history.state,'',url)
}
function WorldDetail({w,publicView,exercise,back,mapTarget,onTargets}:{w:Territory;publicView:boolean;exercise:boolean;back?:string;mapTarget?:string;onTargets?:(ids:string[])=>void}) {
  if (w.state==='inexplorée') return <div className="world-facts"><small>Système de {w.system}</small><h2>{w.name}</h2>
    <p>Les cartes signalent la présence de ce monde. Son nom n’a pas encore été rendu public.</p></div>
  return <>
    <div className={'world-cover'+(w.sheet?' illustrated':'')}>{w.sheet ? <a href={w.sheet.href} aria-label={'Voir '+w.name+' dans l’Atlas'}><img className="war-planet" src={w.sheet.landscape} alt={w.sheet.alt}/></a> : <span className="world-emblem" aria-hidden="true"/>}
      <span className={'world-status '+w.state}><i aria-hidden="true"/>{stateLabels[w.state]}</span></div>
    <div className="world-facts"><small>Système de {w.system}</small><h2>{w.name}</h2>
      {w.sheet && <><a className="world-atlas-link" href={w.sheet.href}>Ouvrir la fiche de {w.name} dans l’Atlas</a>
        <section className="planet-resources"><h3>Ressources répertoriées</h3><WorldResources text={w.sheet.resources}/>
          <h4>Production brute par cycle</h4><p>{w.sheet.production}</p></section></>}
      <dl><dt>Titulaire</dt><dd>{w.shield && <img className="war-crest" src={w.shield} alt="Blason du titulaire"/>}{w.holderName || (w.titled?'Maison non publiée':'Aucun titre attribué')}</dd>
        <dt>Contrôle</dt><dd>{w.occupierShield && w.occupierShield !== w.shield && <img className="war-crest" src={w.occupierShield} alt="Blason de la Maison qui contrôle ce fief"/>}{w.controller||'Aucune Maison publiée'}</dd>
        {w.liege && <><dt>Suzerain</dt><dd>{w.liege}</dd></>}
        {w.profile && <><dt>Profil</dt><dd>{w.profile}</dd></>}
      </dl>
      {w.occupied && w.titled && <p className="dispute-note">Le titre et le contrôle de ce fief relèvent de deux Maisons différentes.</p>}
      {w.stalemate!==null && <p className="dispute-note">Bataille indécise au cycle {w.stalemate}, dernier cycle publié.</p>}
      {(w.fort||w.blockaded) && <p>{[w.fort&&'Bastion actif',w.blockaded&&'Blocus orbital en cours'].filter(Boolean).join(' · ')}</p>}
      {w.counter && <section className="world-garrison"><FormationPortrait kind="legion" unit={w.counter} manage={!publicView}/><small>Légion en station</small><h3>{w.counter.name}</h3><p>{w.counter.house}{w.counter.general && ' · '+w.counter.general}</p>
        {w.counter.description&&<p>{w.counter.description}</p>}
        {w.counter.strength!==undefined?<p>{exercise?'Effectif simulé':'Effectif'} · {forceSize(w.counter.strength,'legion')}</p>:<p className="war-intel-label">Effectif non communiqué</p>}
        {w.counter.intelligence&&<div className="war-intel-report"><strong>Renseignement confidentiel · cycle {w.counter.intelligence.cycle}</strong><p>{forceSize(w.counter.intelligence.strength,'legion')} relevée(s) à {w.counter.intelligence.world} au moment du relevé. L’effectif actuel peut différer.</p><a href="/jeu/chroniques-militaires">Consulter le registre du renseignement</a></div>}
        {!publicView && w.counter.sheet && <details className="war-order-disclosure" open={w.counter.sheet.draft||undefined}><summary>Préparer et sceller un ordre</summary><OrderForm key={w.counter.id} {...w.counter.sheet} formationName={w.counter.name} back={back??"/jeu/table-de-guerre"} mapTarget={mapTarget} onTargets={onTargets}/></details>}
        {!publicView && w.counter.command && !w.counter.sheet && <a href={'/jeu/armees#'+encodeURIComponent(w.counter.id)}>Préparer un ordre</a>}
      </section>}
    </div>
  </>
}

export function WarTable({exercises=false,worlds,systems,links,orbitalZones,cycles,navalOrders,landings,orbital,study,initialRegion='',initialWorld='',initialOrbit=false,publicView=false,drill,initialHouse='valdrenn',commandBase,commandHouse,commandHeader,annexes}:Board & {exercises?:boolean;initialRegion?:string;initialWorld?:string;initialOrbit?:boolean;publicView?:boolean;drill?:FormationDrill;initialHouse?:string;commandBase?:string;commandHouse?:string;commandHeader?:ReactNode;annexes?:ReactNode}) {
  const [relief,setRelief]=useState(!!commandBase)
  const [unavailable,fail]=useState(false)
  const [training,setTraining]=useState(false)
  const [toolsOpen,showTools]=useState(false)
  const [filtering,setFiltering]=useState(false)
  const roster=useRef<HTMLElement>(null), register=useRef<HTMLDivElement>(null)
  const fallback=useCallback(()=>{fail(true);setRelief(false)},[])
  const [mapTarget,setMapTarget]=useState(''),[targets,setTargets]=useState<string[]>([])
  const [selected,select]=useState(initialWorld),[region,setRegion]=useState(initialRegion)
  const [term,search]=useState(''),[forces,setForces]=useState(false),[list,showList]=useState(false),[filter,setFilter]=useState<Filter>('tous'),[ownOnly,setOwnOnly]=useState(false),[full,setFull]=useState(false)
  const [orbitalSelection,setOrbital]=useState(initialOrbit?initialRegion:''),[showStudy,setStudy]=useState(false)
  const [navy,setNavy]=useState(()=>{
    if(initialOrbit)return orbitalZones.find(z=>z.system===initialRegion)?.fleet?.id
    const army=worlds.find(x=>x.id===initialWorld)?.counter?.id
    return army && landings[army]?.draft ? army : undefined
  })
  const [navyPick,setNavyPick]=useState<OrbitalPick>()
  const [navalDraft,setNavalDraft]=useState<OrbitalSelection>(()=>{
    const initial=navy?(navalOrders[navy]??landings[navy])?.initial:undefined
    return {cible:initial?.target??'',repli1:initial?.retreats?.[0]??'',repli2:initial?.retreats?.[1]??''}
  })
  const [navalNotice,setNavalNotice]=useState('')
  const navalSheet=navy?(navalOrders[navy]??landings[navy]):undefined
  const boarding=worlds.find(x=>x.counter?.id===navy)
  const navalFleet=orbitalZones.find(z=>z.fleet?.id===navy)?.fleet
  function selectNavy(id?:string){
    if(navy===id)return
    const initial=id?(navalOrders[id]??landings[id])?.initial:undefined
    setNavy(id);setNavyPick(undefined);setNavalNotice('')
    setNavalDraft({cible:initial?.target??'',repli1:initial?.retreats?.[0]??'',repli2:initial?.retreats?.[1]??''})
  }
  function chooseNaval(kind:OrbitalPick['kind'],id:string){
    if(!navyPick)return false
    const choice=navyPick.kind===kind && navyPick.choices.find(x=>x.id===id)
    if(!choice){setNavalNotice('Cible indisponible pour cet ordre.');return true}
    setNavalDraft({...navalDraft,[navyPick.field]:id,...(navyPick.field==='repli1'?{repli2:''}:{})})
    const origin=orbitalZones.find(z=>z.id===navalSheet?.origin)?.system??boarding?.system
    const target=navyPick.field==='cible'?id:navalDraft.cible
    const destination=orbitalZones.find(z=>z.id===target)?.system??worlds.find(w=>w.id===target)?.system
    // Le tracé reliant deux systèmes est visible sur la vue générale.
    setRegion(origin&&destination&&origin!==destination?'':origin??region)
    setNavyPick(undefined);setNavalNotice('Sélection : '+choice.label);revealDetails()
    return true
  }
  const [house,setHouse]=useState(initialHouse)
  const stage=useRef<HTMLElement>(null)
  const frame=useRef<HTMLDivElement>(null),detail=useRef<HTMLElement>(null)
  useEffect(()=>{
    const sync=()=>{if(!document.fullscreenElement)setFull(false)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});setFull(false)}}
    document.addEventListener('fullscreenchange',sync);window.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('fullscreenchange',sync);window.removeEventListener('keydown',escape)}
  },[])
  async function toggleFull(){
    if(full){if(document.fullscreenElement===frame.current)await document.exitFullscreen().catch(()=>{});setFull(false);return}
    showTools(false);setFull(true);try{await frame.current?.requestFullscreen?.()}catch{/* fallback to the expanded view */}
  }
  const world=worlds.find(x=>x.id===selected),fleet=orbitalZones.find(z=>z.system===orbitalSelection)?.fleet
  const scope=worlds.filter(p=>!region||p.system===region)
  const visible=scope.filter(p=>(filter==='tous'||p.state===filter)&&(!forces||p.counter)&&(!ownOnly||p.counter?.houseId===commandHouse||p.counter?.command)&&normalise(p.name+' '+p.system).includes(normalise(term.trim())))
  const picking=targets.length>0||!!navyPick
  const visibleOrbits=useMemo(()=>ownOnly&&!picking?orbitalZones.filter(z=>z.fleet&&(z.fleet.houseId===commandHouse||z.fleet.command)):orbitalZones,[ownOnly,picking,orbitalZones,commandHouse])
  const matches=worlds.filter(p=>(filter==='tous'||p.state===filter)&&(!forces||p.counter)&&(!ownOnly||p.counter?.houseId===commandHouse||p.counter?.command)&&normalise(p.name+' '+p.system).includes(normalise(term.trim())))
  const matching=new Set(picking?(navyPick?.kind==='planète'?navyPick.choices.map(x=>x.id):navyPick?.kind==='orbite'?worlds.map(w=>w.id):targets):matches.map(w=>w.id))
  function openSystem(name:string) {
    if(picking){setRegion(name);search('');showList(false);return}
    selectNavy();setTargets([]);setMapTarget('');setRegion(name);select('');setOrbital('');search('');showList(false);address(name,'')
  }
  function revealMap(){requestAnimationFrame(()=>stage.current?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}))}
  function beginTargetPick(ids:string[]){setTargets(ids);setMapTarget('');if(ids.length){if(world)setRegion(world.system);revealMap()}}
  function beginNavalPick(pick:OrbitalPick){setNavyPick(pick);setNavalNotice('Choisissez une destination sur la carte ou dans la liste.');if(pick.kind==='orbite'||pick.choices.some(c=>worlds.find(w=>w.id===c.id)?.system!==region))setRegion('');revealMap()}
  function revealDetails() {
    if (commandBase && !window.matchMedia('(max-width: 1050px)').matches)revealMap()
    if (window.matchMedia(commandBase?'(max-width: 1050px)':'(max-width: 750px)').matches) requestAnimationFrame(()=>detail.current?.scrollIntoView({
      block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',
    }))
  }
  function pick(w:Territory,fromRoster=false) {
    if(!fromRoster && chooseNaval('planète',w.id))return
    if(commandBase && !fromRoster && targets.length){if(targets.includes(w.id)){setMapTarget(w.id);setTargets([]);revealDetails()}return}
    selectNavy()
    setTargets([]);setMapTarget('')
    const unit=drill?.units.find(u=>u.kind==='legion' && u.location===w.id)
    if(unit)setHouse(unit.houseId)
    setRegion(w.system);select(w.id);setOrbital('');search('');showList(false);address(w.system,w.id,false,unit)
    if(!fromRoster)revealDetails()
  }
  function deselect(){selectNavy();setTargets([]);setMapTarget(''); select('');setOrbital('');address(region,'') }
  function reset() {openSystem('');setFilter('tous');setForces(false);setOwnOnly(false);setStudy(false)}
  function showOrbit(name:string,fromRoster=false){
    const zone=orbitalZones.find(z=>z.system===name)
    if(!zone)return
    if(!fromRoster && chooseNaval('orbite',zone.id))return
    if(!fromRoster&&targets.length)return
    selectNavy(zone?.fleet?.id)

    setTargets([]);setMapTarget('')
    const unit=drill?.units.find(u=>u.kind==='flotte'&&u.system===name)
    if(unit)setHouse(unit.houseId)
    setRegion(name);select('');setOrbital(name);search('');showList(false);address(name,'',true,unit)
    if(!fromRoster)revealDetails()
  }
  const activeFormation=drill?.units.find(u=>u.id===(world?.counter?.id??fleet?.id))
  function locateUnit(unit:DrillFormation,scroll=true) {
    setFilter('tous');setForces(false)
    if(unit.kind==='flotte')showOrbit(unit.system,true)
    else {const w=worlds.find(x=>x.id===unit.location);if(w)pick(w,true)}
    if(scroll)requestAnimationFrame(()=>stage.current?.scrollIntoView({block:'start',
      behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}))
  }
  function chooseHouse(id:string) {
    setHouse(id)
    const unit=activeFormation && drill?.units.find(u=>u.houseId===id && u.kind===activeFormation.kind)
    if(unit){locateUnit(unit,false);return}
    const url=new URL(window.location.href);url.searchParams.set('maison',id)
    window.history.replaceState(window.history.state,'',url)
  }
  function phaseLink(phase:DrillPhase) {
    const q=new URLSearchParams({phase,maison:house})
    const sector=catalogueSystems.find(s=>s.name===region)
    if(activeFormation)q.set('formation',activeFormation.id)
    else if(sector){q.set('systeme',sector.id);if(world)q.set('monde',world.id);if(orbitalSelection)q.set('orbite','1')}
    return '/carte/manoeuvres?'+q
  }
  const listMode=!picking&&(list||!!term.trim())
  const counts={tous:scope.length,libre:0,possession:0,disputée:0,inexplorée:0}; for(const w of scope) counts[w.state]++
  const chart={worlds,systems,links,region,selected,matching,showStudy,study,orbital,orbitalSelection,orbitalZones:visibleOrbits,
    targets:navyPick?.kind==='planète'?navyPick.choices.map(x=>x.id):targets,
    orbitTargets:navyPick?.kind==='orbite'?navyPick.choices.map(x=>x.id):[],
    navalTrace:navalSheet&&navalDraft.cible?{origin:navalSheet.origin,target:orbitalZones.some(z=>z.id===navalDraft.cible)?navalDraft.cible:orbitalZones.find(z=>z.system===worlds.find(w=>w.id===navalDraft.cible)?.system)?.id??navalSheet.origin}:undefined,
    drill,onSystem:openSystem,onWorld:pick,onOrbit:showOrbit}
  function switchChart(to3d:boolean){
    setRelief(to3d);setTraining(false);showTools(false);fail(false);showList(false);search('')
  }
  return <div className={'war-table official-chart'+(commandBase?' war-headquarters war-deck':'')+(full?' war-expanded':'')+(toolsOpen?' war-drawer-open':'')} ref={frame}>
    {commandBase&&full&&<div className="war-fullbar">
      <button type="button" aria-expanded={toolsOpen} onClick={()=>{
        showTools(!toolsOpen)
        if(frame.current)frame.current.scrollTop=0
      }}>{toolsOpen?'Masquer les commandes':'Commandes de la Salle'}</button>
      <button type="button" onClick={()=>void toggleFull()}>Quitter le plein écran</button>
    </div>}
    {commandHeader}
    {commandBase&&<div className="war-switchboard" role="group" aria-label="Affichage de la Table">
      <button type="button" aria-label="Carte 3D" aria-pressed={!training&&relief&&!listMode} onClick={()=>switchChart(true)}>Carte 3D</button>
      <button type="button" aria-pressed={!training&&!relief&&!listMode} onClick={()=>switchChart(false)}>Carte classique</button>
      {exercises&&<button type="button" aria-pressed={training} onClick={()=>{setTraining(!training);showTools(false)}}>Exercice de Ronce</button>}
      {!training&&commandHouse&&!publicView&&<button type="button" onClick={()=>roster.current?.scrollIntoView({block:'center'})}>Mes forces</button>}
      {cycles.length>0&&<a href={commandBase+'&cycle='+cycles[0]}>Revivre le cycle {cycles[0]}</a>}
      {!training&&<button type="button" onClick={()=>register.current?.scrollIntoView({block:'center'})}>Registres</button>}
      <button type="button" aria-pressed={full} onClick={()=>void toggleFull()}>{full?'Quitter le plein écran':'Plein écran'}</button>
    </div>}
    {training&&<><WarRonce/><button type="button" className="chart-back" onClick={()=>setTraining(false)}>Retour à la campagne</button></>}
    <div className="war-workspace" hidden={training}>
    {commandBase&&unavailable&&<p role="status">La projection 3D est indisponible sur cet appareil. La carte classique reste accessible.</p>}
    {drill && <FormationGallery drill={drill} house={house} selected={activeFormation?.id} onHouse={chooseHouse} onPick={locateUnit} phaseLink={phaseLink}/>}
    {targets.length>0&&<p role="status">Choisissez une cible sur la carte ou dans la liste. <button type="button" onClick={()=>setTargets([])}>Annuler le choix sur carte</button></p>}
    {navyPick && <div className="player-local" aria-label="Destinations autorisées">
      {navyPick.choices.map(x=><button type="button" className="btn quiet" key={x.id} onClick={()=>chooseNaval(navyPick.kind,x.id)}>{x.label}</button>)}
      <button type="button" onClick={()=>{setNavyPick(undefined);setNavalNotice('Choix sur carte annulé.')}}>Annuler le choix orbital</button>
    </div>}
    {navalNotice&&<p role="status">{navalNotice}</p>}
    <div className="war-tools">
      <label>Système<select aria-label="Système" value={region} onChange={e=>openSystem(e.target.value)}><option value="">Tous les systèmes</option>{systems.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
      <label>Rechercher un monde<input type="search" value={term} placeholder="Nom de la planète" disabled={picking} onChange={e=>{search(e.target.value);if(selected||orbitalSelection)deselect()}}/></label>
      <button className="view-switch" disabled={picking} onClick={()=>{if(listMode){search('');showList(false)}else showList(true)}}>{listMode?'Voir la carte':'Vue liste'}</button>
      <button type="button" onClick={reset}>Vue générale</button>
      {commandBase?<button type="button" aria-expanded={filtering} onClick={()=>setFiltering(!filtering)}>Filtres{(forces||ownOnly||filter!=='tous')?' · actifs':''}</button>
      :<button type="button" aria-pressed={full} onClick={()=>void toggleFull()}>{full?'Quitter le plein écran':'Plein écran'}</button>}
    </div>
    <div hidden={!!commandBase&&!filtering} className="territory-filters" role="group" aria-label="Statut des territoires">{filters.map(f=><button key={f.id} type="button" aria-pressed={filter===f.id} disabled={picking} onClick={()=>{setFilter(f.id);if(world && f.id!=='tous' && f.id!==world.state)deselect()}}>
      {f.id!=='tous' && <i className={'legend-symbol '+f.id} aria-hidden="true"/>}{f.label} <span>{counts[f.id]}</span></button>)}
      <label><input type="checkbox" checked={forces} disabled={picking} onChange={e=>{setForces(e.target.checked);if(e.target.checked&&!world?.counter)deselect()}}/> Légions présentes</label>
      {commandHouse&&!publicView&&<label><input type="checkbox" checked={ownOnly} disabled={picking} onChange={e=>{setOwnOnly(e.target.checked);if(e.target.checked&&((world&&world.counter?.houseId!==commandHouse&&!world.counter?.command)||(fleet&&fleet.houseId!==commandHouse&&!fleet.command)))deselect()}}/> Mes formations</label>}
      {study && <label><input type="checkbox" checked={showStudy} onChange={e=>setStudy(e.target.checked)}/> Étudier les routes proposées</label>}
    </div>
    <div className="war-layout"><section ref={stage} className="war-stage" aria-label="Carte des territoires">
      {targets.length>0&&<div className="player-local">{worlds.filter(w=>targets.includes(w.id)).map(w=><button key={w.id} type="button" onClick={()=>pick(w)}>{w.name}</button>)}</div>}
      <div className="chart-caption"><span>{region?<><button onClick={()=>openSystem('')}>Imperium</button> <b aria-hidden="true">/</b> {region}</>:'Vue de l’Imperium'}</span><small>{region?scope.length+(scope.length===1?' planète':' planètes'):systems.length+' systèmes répertoriés · '+links.length+' liaisons'}</small></div>
      {region&&systems.find(s=>s.name===region)?.traced===false&&<p className="war-untraced">Système répertorié · tracé et liaisons non homologués. <a href={registeredSystemHref(region)}>Consulter l’Atlas</a></p>}
      {region && !links.some(l=>l.a===region||l.b===region) && systems.find(s=>s.name===region)?.traced && <p className="war-untraced">Monde isolé · Les Passeurs n’ont pas encore homologué de liaison.</p>}
      {training?null:listMode ? <ul className="war-list" aria-label="Planètes de la carte">{visible.map(p=><li key={p.id}><button onClick={()=>pick(p)}><i className={'legend-symbol '+p.state} aria-hidden="true"/><span>{p.name} <small>{p.system}</small></span><span>{stateLabels[p.state]}</span></button></li>)}</ul> :
        relief ? <WarGlobe {...chart} onFallback={fallback} landTarget={mapTarget}/> : <StrategicChart {...chart}/>}
      {!visible.length && <p className="map-empty">Aucune planète ne correspond à cette sélection.</p>}
      {!listMode && <p className="map-key">{region?'Sélectionnez une planète pour consulter sa fiche.':'Sélectionnez un système pour explorer ses planètes.'} <span>◇ Porte du Ciel</span> <span><FormationPiece kind="legion" houseId="valdrenn" width={23} height={19}/> Légion</span> {orbital && <span><FormationPiece kind="flotte" houseId="sereim" size={2} width={24} height={19}/> Flottille</span>}{!drill&&<span> ? Effectif inconnu</span>}</p>}
      {region && !listMode && <nav className="war-minimap" aria-label="Minicarte des systèmes"><SystemsMiniMap {...{systems,links,region}} onSystem={openSystem}/><button onClick={()=>openSystem('')}>← Toute la carte</button></nav>}
      {showStudy && study && <p role="status">Étude du greffe · {region?study.local.filter(e=>e.system===region).length+' frontières proposées dans '+region:study.gates.length+' correspondances proposées'}. Les pointillés indiquent des trajets à l’étude.</p>}
      {orbital && <details><summary>Zones orbitales</summary>{visibleOrbits.filter(z=>!region||z.system===region).map(z=><button key={z.system} onClick={()=>showOrbit(z.system)}>{z.system} · {z.fleet?z.fleet.name:'Zone libre de flottille'}</button>)}</details>}
    </section><aside ref={detail} className="war-detail" aria-live="polite">{navalSheet && (navalFleet||boarding) && !publicView?<section className="world-facts" aria-label="Ordre orbital"><h2>{navalFleet?.name??boarding?.counter?.name}</h2>
      <p>Origine · {orbitalZones.find(z=>z.id===navalSheet.origin)?.system}</p>
      <OrbitalOrder key={navalSheet.army} sheet={navalSheet} formationName={navalFleet?.name??boarding?.counter?.name} back={(commandBase??'/jeu/table-de-guerre?vue=commandement')+(boarding?'&monde='+encodeURIComponent(boarding.id):'&orbite=1&systeme='+navalSheet.origin)}
        selection={navalDraft} onSelect={setNavalDraft} onPick={beginNavalPick} onCancel={()=>setNavyPick(undefined)}/>
      <button type="button" onClick={()=>selectNavy()}>Quitter l’ordre orbital</button>
      </section>:orbitalSelection?<div className="world-facts"><small>Zone orbitale territoriale</small><h2>{orbitalSelection}</h2><a href={registeredSystemHref(orbitalSelection)}>Ouvrir le système dans l’Atlas</a>{fleet?<><FormationPortrait kind="flotte" unit={fleet} manage={!publicView}/><h3>{fleet.name}</h3><p>{fleet.shield && <img className="war-crest" src={fleet.shield} alt=""/>}Maison {fleet.house} · {fleet.strength===undefined?'Effectif non communiqué':forceSize(fleet.strength,'flotte')}</p>{fleet.admiral && <p>Amiral · {fleet.admiral}</p>}</>:<p>Aucune flottille en station.</p>}{!publicView && <a href={commandBase?commandBase+'&salon=logistique'+(fleet?'&formation='+encodeURIComponent(fleet.id):''):'/jeu/flottilles'}>Ouvrir le bureau orbital</a>}<button onClick={deselect}>Retour aux planètes</button></div>
      :world?<><WorldDetail w={world} publicView={publicView} exercise={!!drill} back={commandBase&&commandBase+'&monde='+encodeURIComponent(world.id)} mapTarget={mapTarget} onTargets={commandBase?beginTargetPick:undefined}/>{world.counter && landings[world.counter.id] && !publicView && <button type="button" onClick={()=>selectNavy(world.counter!.id)}>Préparer un embarquement</button>}<button className="chart-back" onClick={deselect}>← Planètes du système</button></>
      :<div className="territory-index"><h2>{region?'Planètes de '+region:'Systèmes de l’Imperium'}</h2>{region&&<a href={registeredSystemHref(region)}>Ouvrir ce système dans l’Atlas</a>}
        {region?visible.map(w=><button key={w.id} onClick={()=>pick(w)}><i className={'legend-symbol '+w.state} aria-hidden="true"/><span>{w.name}</span><small>{stateLabels[w.state]}</small></button>)
          :systems.map(s=>{const hits=visible.filter(w=>w.system===s.name).length;return <button key={s.name} onClick={()=>openSystem(s.name)}><i className="system-swatch" style={{background:s.color}}/><span>{s.name}</span><small>{hits} {hits===1?'planète':'planètes'}{s.traced===false?' · sans tracé':''}</small></button>})}
      </div>}</aside></div>
    {commandHouse && !publicView && <section ref={roster} className="war-command-roster" aria-label="Forces de ma Maison">
      <div className="war-roster-heading"><div><small>ÉTAT-MAJOR · REGISTRE DES FORCES</small><h2>Mes forces</h2></div><a href="/jeu/ma-maison?onglet=guerre&salon=ordres">Ordres du cycle →</a></div>
      <div className="war-roster-grid">
        {worlds.filter(w=>w.counter&&(w.counter.houseId===commandHouse||w.counter.command)).map(w=>{const c=w.counter!;return <button type="button" className="war-roster-card" key={w.id} disabled={picking} onClick={()=>{search('');showList(false);setFilter('tous');setForces(false);setOwnOnly(false);pick(w,true);revealDetails()}}><FormationPiece kind="legion" houseId={c.houseId} shield={c.shield}/><span><strong>{c.name}</strong><small>{w.name} · {w.system}</small><small>{c.sheet?.draft?'Brouillon personnel':c.sheet?.revision?'Ordre scellé':c.command?'À commander':'Consultation'}</small></span></button>})}
        {orbitalZones.filter(z=>z.fleet&&(z.fleet.houseId===commandHouse||z.fleet.command)).map(z=>{const c=z.fleet!;const sheet=navalOrders[c.id];return <button type="button" className="war-roster-card" key={z.system} disabled={picking} onClick={()=>{search('');showList(false);setFilter('tous');setForces(false);setOwnOnly(false);showOrbit(z.system,true);revealDetails()}}><FormationPiece kind="flotte" houseId={c.houseId} shield={c.shield}/><span><strong>{c.name}</strong><small>Orbite de {z.system}</small><small>{sheet?.draft?'Brouillon personnel':sheet?.revision?'Ordre scellé':c.command?'À commander':'Consultation'}</small></span></button>})}
      </div>
      {!worlds.some(w=>w.counter&&(w.counter.houseId===commandHouse||w.counter.command))&&!orbitalZones.some(z=>z.fleet&&(z.fleet.houseId===commandHouse||z.fleet.command))&&<p>Aucune force à votre disposition.</p>}
    </section>}
    {annexes&&<div ref={register}>{annexes}</div>}
    </div>
  </div>
}
