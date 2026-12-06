'use client'
import { useRef, useState } from 'react'
import type { warTable } from '../lib/war-table'
import { MapWindow } from './atlas-map'
type Board = Awaited<ReturnType<typeof warTable>>
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export function WarTable({worlds,systems,links}:Board) {
  const [selected,select]=useState(''),[region,setRegion]=useState(''),[term,search]=useState(''),[forces,filter]=useState(false),[list,showList]=useState(false)
  const frame=useRef<HTMLDivElement>(null)
  const w=worlds.find(x=>x.id===selected), system=systems.find(s=>s.name===region)
  const visible=worlds.filter(x=>(!region||x.system===region) && (!forces || x.counter) && norm(x.name).includes(norm(term)))
  function reset(){setRegion('');search('');select('');filter(false)}
  return <div className="war-table" ref={frame}>
    <div className="war-tools"><label>Système<select value={region} onChange={e=>{setRegion(e.target.value);select('')}}><option value="">Tous les systèmes</option>{systems.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
      <label>Rechercher un monde<input type="search" value={term} onChange={e=>search(e.target.value)}/></label>
      <label><input type="checkbox" checked={forces} onChange={e=>filter(e.target.checked)}/> Légions présentes</label>
      <button onClick={()=>showList(!list)}>{list?'Voir la carte':'Vue liste'}</button><button onClick={reset}>Vue générale</button>
      <button onClick={()=>{if(document.fullscreenElement) void document.exitFullscreen();else void frame.current?.requestFullscreen?.()?.catch(()=>{})}}>Plein écran</button></div>
    <div className="war-layout"><section>{list || term ? <ul className="war-list">{visible.map(p=><li key={p.id}><button onClick={()=>select(p.id)}>{p.name} · {p.system}</button></li>)}</ul> :
    <MapWindow key={region} label="Table tactique"><svg className="war-svg" role="group" aria-label="Territoires et correspondances" viewBox={system?[system.x-25,system.y-45,system.w+50,system.h+75].join(' '):'0 0 2490 1650'}>
      <defs><pattern id="occupation" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 10L10 0" stroke="#f8dca9" strokeWidth="2"/></pattern></defs>
      {!region && links.map(l=><polyline key={l.a+l.b} points={l.points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#e4bd80" strokeWidth="5"><title>{l.a} – {l.b}</title></polyline>)}
      {systems.filter(s=>!region||s===system).map(s=><g key={s.name}><rect x={s.x} y={s.y} width={s.w} height={s.h} rx="12" fill="#192b3a" stroke={s.color} strokeWidth="5"/>
        <text x={s.x+14} y={s.y+32} fontSize="27" fill="#ffe5ae" onClick={()=>setRegion(s.name)}>{s.name}</text>
        <circle cx={s.hub[0]} cy={s.hub[1]} r="9" fill="#f3deb6"><title>Porte neutre · {s.name}</title></circle></g>)}
      {visible.filter(p=>p.x>=0).map(p=><g key={p.id} tabIndex={0} role="button" aria-label={p.name} onClick={()=>select(p.id)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select(p.id)}}}>
        <rect x={p.x} y={p.y} width={p.width-3} height={p.height-3} rx="5" fill={p.id===selected?'#495d6e':'#223849'} stroke={p.id===selected?'#fff1c8':'#7190a0'} strokeWidth={p.id===selected?4:1}/>
        {p.occupied && <rect x={p.x} y={p.y} width={p.width-3} height={p.height-3} fill="url(#occupation)"/>}
        {p.shield && <image x={p.x+5} y={p.y+5} width="22" height="24" href={p.shield}/>}
        <text x={p.x+6} y={p.y+43} fill="#fff1d4" fontSize="12">{p.name}</text>
        <text x={p.x+6} y={p.y+61} fill="#b8d5dc" fontSize="11">{[p.fort?'Bastion':'',p.counter?'⚑ Légion':''].filter(Boolean).join(' · ')}</text></g>)}</svg></MapWindow>}
      {!visible.length && <p>Aucun monde ne correspond.</p>}
      <p>{visible.length} mondes · {links.length} correspondances · Hachures : occupation · ⚑ Légion. Les mondes d’un même système sont adjacents.</p></section>
      <aside className="war-detail" aria-live="polite">{w?<>{w.art && <img className="war-planet" src={'/planche/p/'+w.id} alt={w.name}/>}<small>{w.system}</small><h2>{w.name}</h2><p>{w.status} · {w.profile||'Profil non renseigné'}</p>
        <p>{w.shield && <img className="war-crest" src={w.shield} alt="Blason du titulaire"/>} Titulaire · {w.holderName||'Aucun titulaire publié'}</p><p>{w.occupied && w.occupierShield && <img className="war-crest" src={w.occupierShield} alt="Blason de la Maison occupante"/>}Contrôle · {w.controller||'Non renseigné'}</p>
        {w.liege && <p>Suzerain · {w.liege}</p>}{w.fort && <p>Bastion actif</p>}
        {w.counter && <><h3>{w.counter.name}</h3><p>{w.counter.house} · Commandement · {w.counter.general||'Charge vacante'}</p><p>Force · {w.counter.strength??'?'}</p>{w.counter.command && <a href={'/jeu/armees#'+encodeURIComponent(w.counter.id)}>Préparer un ordre</a>}</>}
        <button onClick={()=>setRegion(w.system)}>Centrer sur le système</button></>:<><h2>Table de guerre</h2><p>Sélectionnez un monde pour lire son titre, son contrôle et les forces qui y stationnent.</p></>}</aside></div>
  </div>
}
