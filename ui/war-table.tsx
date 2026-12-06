'use client'
import { useRef, useState } from 'react'
import type { warTable } from '../lib/war-table'
import { OrderForm } from './war-order'
import { MapWindow } from './atlas-map'
type Board = Awaited<ReturnType<typeof warTable>>
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export function WarTable({worlds,systems,links,orbitalZones,history,orbital,study}:Board) {
  const [selected,select]=useState(''),[region,setRegion]=useState(''),[term,search]=useState(''),[forces,filter]=useState(false),[list,showList]=useState(false)
  const [chapter,setChapter]=useState(0),[moment,setMoment]=useState<'départ'|'arrivée'>('arrivée'),[orbitalSelection,setOrbital]=useState('')
  const [studyVisible,setStudyVisible]=useState(false)
  const visits=history.filter(h=>h.cycle===chapter)
  const focusedFleet=orbitalZones.find(z=>z.system===orbitalSelection)?.fleet
  const frame=useRef<HTMLDivElement>(null)
  const w=worlds.find(x=>x.id===selected), system=systems.find(s=>s.name===region)
  const visible=worlds.filter(x=>(!region||x.system===region) && (!forces || x.counter) && norm(x.name).includes(norm(term)))
  function reset(){setOrbital('');setChapter(0);setRegion('');search('');select('');filter(false);setStudyVisible(false)}
  function pick(id:string){setOrbital('');select(id)}
  function showOrbit(id:string){select('');setOrbital(id)}
  return <div className="war-table" ref={frame}>
    <div className="war-tools"><label>Système<select aria-label="Système" value={region} onChange={e=>{setRegion(e.target.value);select('')}}><option value="">Tous les systèmes</option>{systems.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
      <label>Rechercher un monde<input type="search" value={term} onChange={e=>search(e.target.value)}/></label>
      <label><input type="checkbox" checked={forces} onChange={e=>filter(e.target.checked)}/> Légions présentes</label>
      <label>Campagne<select aria-label="Campagne" value={chapter} onChange={e=>{setChapter(Number(e.target.value));select('');setOrbital('')}}><option value={0}>Situation actuelle</option>{[...new Set(history.map(h=>h.cycle))].map(n=><option key={n} value={n}>Mouvements publiés · cycle {n}</option>)}</select></label>
      {chapter>0 && <label>Étape<select aria-label="Étape" value={moment} onChange={e=>setMoment(e.target.value as typeof moment)}><option value="départ">Départ</option><option value="arrivée">Arrivée</option></select></label>}
      {study && <label><input type="checkbox" checked={studyVisible} onChange={e=>setStudyVisible(e.target.checked)}/> Étudier les routes proposées</label>}
      <button onClick={()=>showList(!list)}>{list?'Voir la carte':'Vue liste'}</button><button onClick={reset}>Vue générale</button>
      <button onClick={()=>{if(document.fullscreenElement) void document.exitFullscreen();else void frame.current?.requestFullscreen?.()?.catch(()=>{})}}>Plein écran</button></div>
    <div className="war-layout"><section>{list || term ? <ul className="war-list">{visible.map(p=><li key={p.id}><button onClick={()=>pick(p.id)}>{p.name} · {p.system}</button></li>)}</ul> :
    <MapWindow key={region} label="Table tactique" tactical><svg className="war-svg" role="group" aria-label="Territoires et correspondances" viewBox={system?[system.x-25,system.y-45,system.w+50,system.h+75].join(' '):'0 0 2490 1650'}>
      <defs><pattern id="occupation" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 10L10 0" stroke="#f8dca9" strokeWidth="2"/></pattern></defs>
      {!region && links.map(l=><polyline key={l.a+l.b} points={l.points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#e4bd80" strokeWidth="5"><title>{l.a} – {l.b}</title></polyline>)}
      {systems.filter(s=>!region||s===system).map(s=><g key={s.name}><rect x={s.x} y={s.y} width={s.w} height={s.h} rx="12" fill="#192b3a" stroke={s.color} strokeWidth="5"/>
        <text x={s.x+14} y={s.y+32} fontSize="27" fill="#ffe5ae" onClick={()=>setRegion(s.name)}>{s.name}</text>
        {orbital && !chapter && <g role="button" tabIndex={0} aria-label={'Orbite de '+s.name} onClick={()=>showOrbit(s.name)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();showOrbit(s.name)}}}>
          <rect x={s.x+s.w-144} y={s.y+5} width="137" height="32" fill="#203849" stroke="#90cedc" rx="8"/><text x={s.x+s.w-134} y={s.y+27} fill="#b9e2eb" fontSize="16">{orbitalZones.find(z=>z.system===s.name)?.fleet?'◆ Flottille':'◇ Orbite'}</text></g>}
        <circle cx={s.hub[0]} cy={s.hub[1]} r="9" fill="#f3deb6"><title>Porte neutre · {s.name}</title></circle></g>)}
      {visible.filter(p=>p.x>=0).map(p=><g key={p.id} tabIndex={0} role="button" aria-label={p.name} onClick={()=>pick(p.id)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();pick(p.id)}}}>
        <rect x={p.x} y={p.y} width={p.width-3} height={p.height-3} rx="5" fill={p.id===selected?'#495d6e':'#223849'} stroke={p.id===selected?'#fff1c8':'#7190a0'} strokeWidth={p.id===selected?4:1}/>
        {p.occupied && <rect x={p.x} y={p.y} width={p.width-3} height={p.height-3} fill="url(#occupation)"/>}
        {p.shield && <image x={p.x+5} y={p.y+5} width="22" height="24" href={p.shield}/>}
        <text x={p.x+6} y={p.y+43} fill="#fff1d4" fontSize="12">{p.name}</text>
        <text x={p.x+6} y={p.y+61} fill="#b8d5dc" fontSize="11">{[p.fort?'Bastion':'',(!chapter && p.counter || chapter && visits.some(v=>(moment==='départ'?v.origin:v.destination)===p.id))?'⚑ Légion':'',!chapter && p.blockaded?'Blocus':''].filter(Boolean).join(' · ')}</text></g>)}
      {studyVisible && study && (region ? study.local.filter(e=>e.system===region).map(e=>{
        const a=worlds.find(w=>w.id===e.a),b=worlds.find(w=>w.id===e.b)
        return a&&b&&a.x>=0&&b.x>=0&&<line key={e.a+e.b} x1={a.x+a.width/2} x2={b.x+b.width/2} y1={a.y+a.height/2} y2={b.y+b.height/2} stroke="#ffc367" strokeWidth="3" strokeDasharray="5 6" pointerEvents="none"/>
      }) : study.gates.map(([a,b])=>{const from=systems.find(s=>s.name===a),to=systems.find(s=>s.name===b)
        return from&&to&&<line key={a+b} x1={from.hub[0]} y1={from.hub[1]} x2={to.hub[0]} y2={to.hub[1]} stroke="#ffc367" strokeWidth="6" strokeDasharray="12 10" pointerEvents="none"/>}))}
      {visits.map(v=>{const from=worlds.find(x=>x.id===v.origin),to=worlds.find(x=>x.id===v.destination)
        return moment==='arrivée' && from && to && from!==to && from.x>=0 && to.x>=0 && <line key={[v.army,v.origin].join('/')} x1={from.x+from.width/2} y1={from.y+18} x2={to.x+to.width/2} y2={to.y+18} stroke="#f1c676" strokeWidth="4" strokeDasharray="9 5" pointerEvents="none"/>})}</svg></MapWindow>}
      {region && !list && !term && <nav className="war-minimap" aria-label="Minicarte des systèmes"><svg viewBox="0 0 2490 1650" role="group" aria-label="Choisir un système sur la minicarte">
        {links.map(l=><polyline key={l.a+l.b} points={l.points.map(p=>p.join(',')).join(' ')} stroke="#9e9179" strokeWidth="28" fill="none"/>)}
        {systems.map(s=><g key={s.name} tabIndex={0} role="button" aria-label={'Voir '+s.name} onClick={()=>{setRegion(s.name);select('');setOrbital('')}} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();setRegion(s.name);select('');setOrbital('')}}}>
          <title>{s.name}</title><rect x={s.x} y={s.y} width={s.w} height={s.h} rx="24" fill={s.name===region?'#e7c786':'#43586b'} stroke={s.color} strokeWidth="15"/></g>)}</svg><span>{region} · <button onClick={()=>setRegion('')}>Toute la carte</button></span></nav>}
      {studyVisible && study && <p role="status">Étude du greffe · {region?study.local.filter(e=>e.system===region).length+' frontières proposées dans '+region:study.gates.length+' correspondances proposées'}. Les pointillés servent à comparer les trajets. Les ordres du cycle utilisent les 12 Portes publiées et le voisinage intégral de chaque système.</p>}
      {orbital && !chapter && <details><summary>Zones orbitales</summary>{orbitalZones.filter(z=>!region||z.system===region).map(z=><button key={z.system} onClick={()=>showOrbit(z.system)}>{z.system} · {z.fleet?z.fleet.name:'Zone libre de flottille'}</button>)}</details>}
      {chapter>0 && <ul aria-label="Mouvements publiés">{visits.map(v=><li key={v.army+v.origin}>{v.army} · {worlds.find(p=>p.id===(moment==='départ'?v.origin:v.destination))?.name??'Force dissoute'}{moment==='arrivée' && v.verdict && ' · '+v.verdict}</li>)}</ul>}
      {!visible.length && <p>Aucun monde ne correspond.</p>}
      <p>{visible.length} mondes · {links.length} correspondances · Hachures : occupation · ⚑ Légion. Les mondes d’un même système sont adjacents.</p></section>
      <aside className="war-detail" aria-live="polite">{orbitalSelection?<><small>Zone orbitale territoriale</small><h2>{orbitalSelection}</h2>{focusedFleet?<><h3>{focusedFleet.name}</h3><p>{focusedFleet.house} · {focusedFleet.strength} escadre(s)</p><p>Amiral · {focusedFleet.admiral||'Charge vacante'}</p></>:<p>Aucune flottille en station.</p>}<a href="/jeu/flottilles">Ouvrir le commandement orbital</a></>:w?<>{w.art && <img className="war-planet" src={'/planche/p/'+w.id} alt={w.name}/>}<small>{w.system}</small><h2>{w.name}</h2>{chapter>0 && <><h3>Cycle {chapter}</h3>{visits.filter(v=>v.site===w.id).length?visits.filter(v=>v.site===w.id).map(v=><div key={v.army}><p>{v.army} · {v.verdict}</p>{v.verdict && <img className="war-result" src={'/art/fresques/'+({'victoire':'defile-imperial','défaite':'croisade-des-cendres','statu quo':'paix-des-trois-voix'}[v.verdict])+'-lecture.webp'} alt={'Issue · '+v.verdict}/>}</div>):<p>Aucune bataille publiée sur ce monde au cycle choisi.</p>}<h3>Registre territorial actuel</h3></>}<p>{w.status} · {w.profile||'Profil non renseigné'}</p>
        <p>{w.shield && <img className="war-crest" src={w.shield} alt="Blason du titulaire"/>} Titulaire · {w.holderName||'Aucun titulaire publié'}</p><p>{w.occupied && w.occupierShield && <img className="war-crest" src={w.occupierShield} alt="Blason de la Maison occupante"/>}Contrôle · {w.controller||'Non renseigné'}</p>
        {w.liege && <p>Suzerain · {w.liege}</p>}{w.fort && <p>Bastion actif</p>}
        {!chapter && w.blockaded && <p>Blocus orbital en cours</p>}{!chapter && w.counter && <><h3>{w.counter.name}</h3><p>{w.counter.house} · Commandement · {w.counter.general||'Charge vacante'}</p><p>Force · {w.counter.strength??'?'}</p>{w.counter.sheet && <details><summary>Préparer et sceller un ordre</summary><OrderForm {...w.counter.sheet} back="/jeu/table-de-guerre"/></details>}{w.counter.command && !w.counter.sheet && <a href={'/jeu/armees#'+encodeURIComponent(w.counter.id)}>Préparer un ordre</a>}</>}
        <button onClick={()=>setRegion(w.system)}>Centrer sur le système</button></>:<><h2>Table de guerre</h2><p>Sélectionnez un monde pour lire son titre, son contrôle et les forces qui y stationnent.</p></>}</aside></div>
  </div>
}
