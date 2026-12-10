'use client'
import { useRef, useState } from 'react'
import type { Territory, TerritoryState, warTable } from '../lib/war-table'
import { systems as catalogueSystems } from '../lib/gate-network'
import type { DrillFormation, DrillPhase, FormationDrill } from '../lib/formation-exercise'
import { FormationGallery } from './formation-gallery'
import { FormationPortrait, FormationPiece, forceSize } from './formation-piece'
import { OrbitalOrder, type OrbitalPick, type OrbitalSelection } from './orbital-order'
import { OrderForm } from './war-order'
import { StrategicChart, SystemsMiniMap, stateLabels } from './strategic-chart'

type Board = Awaited<ReturnType<typeof warTable>>
type Filter = 'tous' | TerritoryState
const filters: {id:Filter;label:string}[] = [{id:'tous',label:'Tous'},{id:'libre',label:'Non attribuées'},{id:'possession',label:'Possessions'},{id:'disputée',label:'Disputées'},{id:'inexplorée',label:'Non révélées'}]
const normalise=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function address(region:string, world:string, orbit=false, formation?:DrillFormation) {
  const url=new URL(window.location.href),system=catalogueSystems.find(s=>s.name===region)
  if(system) url.searchParams.set('systeme',system.id); else url.searchParams.delete('systeme')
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
        <section className="planet-resources"><h3>Ressources répertoriées</h3><p>{w.sheet.resources}</p>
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
        {w.counter.strength!==undefined && <p>{exercise?'Effectif simulé':'Effectif'} · {forceSize(w.counter.strength,'legion')}</p>}
        {!publicView && w.counter.sheet && <details><summary>Préparer et sceller un ordre</summary><OrderForm key={w.counter.id} {...w.counter.sheet} back={back??"/jeu/table-de-guerre"} mapTarget={mapTarget} onTargets={onTargets}/></details>}
        {!publicView && w.counter.command && !w.counter.sheet && <a href={'/jeu/armees#'+encodeURIComponent(w.counter.id)}>Préparer un ordre</a>}
      </section>}
    </div>
  </>
}

export function WarTable({worlds,systems,links,orbitalZones,navalOrders,landings,orbital,study,initialRegion='',initialWorld='',initialOrbit=false,publicView=false,drill,initialHouse='valdrenn',commandBase,commandHouse}:Board & {initialRegion?:string;initialWorld?:string;initialOrbit?:boolean;publicView?:boolean;drill?:FormationDrill;initialHouse?:string;commandBase?:string;commandHouse?:string}) {
  const [mapTarget,setMapTarget]=useState(''),[targets,setTargets]=useState<string[]>([])
  const [selected,select]=useState(initialWorld),[region,setRegion]=useState(initialRegion)
  const [term,search]=useState(''),[forces,setForces]=useState(false),[list,showList]=useState(false),[filter,setFilter]=useState<Filter>('tous')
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
    setNavyPick(undefined);setNavalNotice('Sélection : '+choice.label);revealDetails()
    return true
  }
  const [house,setHouse]=useState(initialHouse)
  const stage=useRef<HTMLElement>(null)
  const frame=useRef<HTMLDivElement>(null),detail=useRef<HTMLElement>(null)
  const world=worlds.find(x=>x.id===selected),fleet=orbitalZones.find(z=>z.system===orbitalSelection)?.fleet
  const scope=worlds.filter(p=>!region||p.system===region)
  const visible=scope.filter(p=>(filter==='tous'||p.state===filter)&&(!forces||p.counter)&&normalise(p.name).includes(normalise(term.trim())))
  const matching=new Set(visible.map(w=>w.id))
  function openSystem(name:string) { setTargets([]);setMapTarget(''); setRegion(name);select('');setOrbital('');search('');showList(false);address(name,'') }
  function revealDetails() {
    if (window.matchMedia('(max-width: 750px)').matches) requestAnimationFrame(()=>detail.current?.scrollIntoView({
      block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',
    }))
  }
  function pick(w:Territory,fromRoster=false) {
    if(!fromRoster && chooseNaval('planète',w.id))return
    selectNavy()
    if(commandBase && !fromRoster && targets.includes(w.id)){setMapTarget(w.id);setTargets([]);revealDetails();return}
    setTargets([]);setMapTarget('')
    const unit=drill?.units.find(u=>u.kind==='legion' && u.location===w.id)
    if(unit)setHouse(unit.houseId)
    setRegion(w.system);select(w.id);setOrbital('');search('');showList(false);address(w.system,w.id,false,unit)
    if(!fromRoster)revealDetails()
  }
  function deselect(){ setTargets([]);setMapTarget(''); select('');setOrbital('');address(region,'') }
  function reset() {openSystem('');setFilter('tous');setForces(false);setStudy(false)}
  function showOrbit(name:string,fromRoster=false){
    const zone=orbitalZones.find(z=>z.system===name)
    if(!fromRoster && zone && chooseNaval('orbite',zone.id))return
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
  const listMode=list||!!term.trim()
  const counts={tous:scope.length,libre:0,possession:0,disputée:0,inexplorée:0}; for(const w of scope) counts[w.state]++
  return <div className="war-table official-chart" ref={frame}>
    {drill && <FormationGallery drill={drill} house={house} selected={activeFormation?.id} onHouse={chooseHouse} onPick={locateUnit} phaseLink={phaseLink}/>}
    {commandHouse && <details className="record war-command-roster"><summary>Mes forces</summary>
      {worlds.filter(w=>w.counter?.houseId===commandHouse).map(w=><button type="button" className="btn quiet" key={w.id} onClick={()=>pick(w,true)}>{w.counter!.name} · {w.name}</button>)}
      {orbitalZones.filter(z=>z.fleet?.houseId===commandHouse || !!(z.fleet && navalOrders[z.fleet.id])).map(z=><button type="button" className="btn quiet" key={z.system} onClick={()=>showOrbit(z.system,true)}>{z.fleet!.name} · {z.system}</button>)}
      {!worlds.some(w=>w.counter?.houseId===commandHouse)&&!orbitalZones.some(z=>z.fleet?.houseId===commandHouse || !!(z.fleet && navalOrders[z.fleet.id]))&&<p>Aucune force en station.</p>}
    </details>}
    {targets.length>0&&<p role="status">Choisissez une cible sur la carte ou dans la liste. <button type="button" onClick={()=>setTargets([])}>Annuler le choix sur carte</button></p>}
    {navyPick && <div className="player-local" aria-label="Destinations autorisées">
      {navyPick.choices.map(x=><button type="button" className="btn quiet" key={x.id} onClick={()=>chooseNaval(navyPick.kind,x.id)}>{x.label}</button>)}
      <button type="button" onClick={()=>{setNavyPick(undefined);setNavalNotice('Choix sur carte annulé.')}}>Annuler le choix orbital</button>
    </div>}
    {navalNotice&&<p role="status">{navalNotice}</p>}
    <div className="war-tools">
      <label>Système<select aria-label="Système" value={region} onChange={e=>openSystem(e.target.value)}><option value="">Tous les systèmes</option>{systems.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
      <label>Rechercher un monde<input type="search" value={term} placeholder="Nom de la planète" onChange={e=>{search(e.target.value);if(selected||orbitalSelection)deselect()}}/></label>
      <button className="view-switch" onClick={()=>{if(listMode){search('');showList(false)}else showList(true)}}>{listMode?'Voir la carte':'Vue liste'}</button>
      <button onClick={reset}>Vue générale</button><button onClick={()=>{if(commandBase&&!publicView){const params=new URLSearchParams(window.location.search);for(const key of [...params.keys()])if(!['systeme','monde','orbite'].includes(key))params.delete(key);window.open('/carte?'+params,'_blank','noopener');return}if(document.fullscreenElement)void document.exitFullscreen();else void frame.current?.requestFullscreen?.()?.catch(()=>{})}}>Plein écran</button>
    </div>
    <div className="territory-filters" role="group" aria-label="Statut des territoires">{filters.map(f=><button key={f.id} type="button" aria-pressed={filter===f.id} onClick={()=>{setFilter(f.id);if(world && f.id!=='tous' && f.id!==world.state)deselect()}}>
      {f.id!=='tous' && <i className={'legend-symbol '+f.id} aria-hidden="true"/>}{f.label} <span>{counts[f.id]}</span></button>)}
      <label><input type="checkbox" checked={forces} onChange={e=>{setForces(e.target.checked);if(e.target.checked&&!world?.counter)deselect()}}/> Légions présentes</label>
      {study && <label><input type="checkbox" checked={showStudy} onChange={e=>setStudy(e.target.checked)}/> Étudier les routes proposées</label>}
    </div>
    <div className="war-layout"><section ref={stage} className="war-stage" aria-label="Carte des territoires">
      {targets.length>0&&<div className="player-local">{worlds.filter(w=>targets.includes(w.id)).map(w=><button key={w.id} type="button" onClick={()=>pick(w)}>{w.name}</button>)}</div>}
      <div className="chart-caption"><span>{region?<><button onClick={()=>openSystem('')}>Imperium</button> <b aria-hidden="true">/</b> {region}</>:'Vue de l’Imperium'}</span><small>{region?scope.length+' planètes':systems.length+' systèmes · '+links.length+' liaisons'}</small></div>
      {listMode ? <ul className="war-list" aria-label="Planètes de la carte">{visible.map(p=><li key={p.id}><button onClick={()=>pick(p)}><i className={'legend-symbol '+p.state} aria-hidden="true"/><span>{p.name} <small>{p.system}</small></span><span>{stateLabels[p.state]}</span></button></li>)}</ul> :
        <StrategicChart {...{worlds,systems,links,region,selected,matching,showStudy,study,orbital,orbitalZones,orbitalSelection}} targets={navyPick?.kind==='planète'?navyPick.choices.map(x=>x.id):targets}
          orbitTargets={navyPick?.kind==='orbite'?navyPick.choices.map(x=>x.id):[]}
          navalTrace={navalSheet&&navalDraft.cible?{origin:navalSheet.origin,target:orbitalZones.some(z=>z.id===navalDraft.cible)?navalDraft.cible:orbitalZones.find(z=>z.system===worlds.find(w=>w.id===navalDraft.cible)?.system)?.id??navalSheet.origin}:undefined} drill={drill} onSystem={openSystem} onWorld={pick} onOrbit={showOrbit}/>}
      {!visible.length && <p className="map-empty">Aucune planète ne correspond à cette sélection.</p>}
      {!listMode && <p className="map-key">{region?'Sélectionnez une planète pour consulter sa fiche.':'Sélectionnez un système pour explorer ses planètes.'} <span>◇ Porte du Ciel</span> <span><FormationPiece kind="legion" houseId="valdrenn" width={23} height={19}/> Légion</span> {orbital && <span><FormationPiece kind="flotte" houseId="sereim" size={2} width={24} height={19}/> Flottille</span>}</p>}
      {region && !listMode && <nav className="war-minimap" aria-label="Minicarte des systèmes"><SystemsMiniMap {...{systems,links,region}} onSystem={openSystem}/><button onClick={()=>openSystem('')}>← Toute la carte</button></nav>}
      {showStudy && study && <p role="status">Étude du greffe · {region?study.local.filter(e=>e.system===region).length+' frontières proposées dans '+region:study.gates.length+' correspondances proposées'}. Les pointillés indiquent des trajets à l’étude.</p>}
      {orbital && <details><summary>Zones orbitales</summary>{orbitalZones.filter(z=>!region||z.system===region).map(z=><button key={z.system} onClick={()=>showOrbit(z.system)}>{z.system} · {z.fleet?z.fleet.name:'Zone libre de flottille'}</button>)}</details>}
    </section><aside ref={detail} className="war-detail" aria-live="polite">{navalSheet && (navalFleet||boarding) && !publicView?<section className="world-facts" aria-label="Ordre orbital"><h2>{navalFleet?.name??boarding?.counter?.name}</h2>
      <p>Origine · {orbitalZones.find(z=>z.id===navalSheet.origin)?.system}</p>
      <OrbitalOrder key={navalSheet.army} sheet={navalSheet} back={(commandBase??'/jeu/table-de-guerre?vue=commandement')+(boarding?'&monde='+encodeURIComponent(boarding.id):'&orbite=1&systeme='+navalSheet.origin)}
        selection={navalDraft} onSelect={setNavalDraft} onPick={pick=>{setNavyPick(pick);setNavalNotice('Choisissez une destination sur la carte ou dans la liste.')}} onCancel={()=>setNavyPick(undefined)}/>
      <button type="button" onClick={()=>selectNavy()}>Quitter l’ordre orbital</button>
      </section>:orbitalSelection?<div className="world-facts"><small>Zone orbitale territoriale</small><h2>{orbitalSelection}</h2>{fleet?<><FormationPortrait kind="flotte" unit={fleet} manage={!publicView}/><h3>{fleet.name}</h3><p>{fleet.shield && <img className="war-crest" src={fleet.shield} alt=""/>}Maison {fleet.house} · {forceSize(fleet.strength,'flotte')}</p>{fleet.admiral && <p>Amiral · {fleet.admiral}</p>}</>:<p>Aucune flottille en station.</p>}{!publicView && <a href={commandBase?commandBase+(fleet?'&orbite=1&systeme='+encodeURIComponent(fleet.system)+'&formation='+encodeURIComponent(fleet.id)+'#commandement-orbital':'&salon=logistique'):'/jeu/flottilles'}>Ouvrir le commandement orbital</a>}<button onClick={deselect}>Retour aux planètes</button></div>
      :world?<><WorldDetail w={world} publicView={publicView} exercise={!!drill} back={commandBase&&commandBase+'&monde='+encodeURIComponent(world.id)} mapTarget={mapTarget} onTargets={commandBase?setTargets:undefined}/>{world.counter && landings[world.counter.id] && !publicView && <button type="button" onClick={()=>selectNavy(world.counter!.id)}>Préparer un embarquement</button>}<button className="chart-back" onClick={deselect}>← Planètes du système</button></>
      :<div className="territory-index"><h2>{region?'Planètes de '+region:'Systèmes de l’Imperium'}</h2>
        {region?visible.map(w=><button key={w.id} onClick={()=>pick(w)}><i className={'legend-symbol '+w.state} aria-hidden="true"/><span>{w.name}</span><small>{stateLabels[w.state]}</small></button>)
          :systems.map(s=>{const hits=visible.filter(w=>w.system===s.name).length;return <button key={s.name} onClick={()=>openSystem(s.name)}><i className="system-swatch" style={{background:s.color}}/><span>{s.name}</span><small>{hits} planètes</small></button>})}
      </div>}</aside></div>
  </div>
}
