'use client'
import { useId, useRef, useState } from 'react'
import { battleArt } from '../lib/battle-art'
import type { Banner, CampaignChapter, Dispatch, PublicPlace } from '../lib/campaign-replay'

const phases = ['Départ','Engagement','Bilan'] as const
type Phase = typeof phases[number]

function House({banner}:{banner:Banner|null}) {
  if (!banner) return <span>Non consigné</span>
  return <span className="campaign-house">{banner.shield && <img src={banner.shield} alt=""/>}{banner.name}</span>
}
function livery(house:Banner) {
  return house.shield==='/art/'+house.id+'.png' ? '/art/livrees/'+house.id+'.svg' : house.shield
}
function DispatchMap({places,events,phase,selected,onPick}:{places:PublicPlace[];events:Dispatch[];phase:Phase;selected:string;onPick:(id:string)=>void}) {
  const marker=useId().replace(/:/g,'')
  if (!places.length) return null
  const cols=places.length===1 ? 1 : 2, rows=Math.ceil(places.length/cols)
  const point=(i:number) => ({x:100*(i%cols+.5)/cols, y:100*(Math.floor(i/cols)+.5)/rows})
  const paths=events.flatMap(e => {
    const target=phase==='Engagement' ? e.site : phase==='Bilan' ? e.destination : null
    if (!target || target===e.origin) return []
    const a=places.findIndex(p=>p.id===e.origin), b=places.findIndex(p=>p.id===target)
    if (a<0 || b<0) return []
    return [{army:e.army,from:point(a),to:point(b),retreat:phase==='Bilan' && e.retreat}]
  })
  return <div className="campaign-chart" role="group" aria-label="Schéma des positions publiées" style={{height:Math.max(145,rows*124)}}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>{['move','retreat'].map((kind,i)=><marker key={kind} id={marker+kind} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L4 2.5L0 5Z" fill={i?'#86c6d6':'#edc16f'}/></marker>)}</defs>
      {paths.map(p=><line key={p.army} x1={p.from.x} y1={p.from.y} x2={p.from.x+(p.to.x-p.from.x)*.69} y2={p.from.y+(p.to.y-p.from.y)*.69}
        vectorEffect="non-scaling-stroke" stroke={p.retreat?'#86c6d6':'#edc16f'} strokeWidth="2.5" strokeDasharray={p.retreat?'5 4':undefined}
        markerEnd={'url(#'+marker+(p.retreat?'retreat':'move')+')'}/>)}
    </svg>
    {places.map((p,i)=><button type="button" className="campaign-node" key={p.id} style={{left:point(i).x+'%',top:point(i).y+'%'}}
      aria-pressed={p.id===selected} aria-label={p.name+(p.force?' · '+p.force.name:'')} onClick={()=>onPick(p.id)}>
      <span className="campaign-marker"><span className={'campaign-planet-dot'+(p.orbital?' orbital':'')}>{!p.orbital && <img src={'/planche/paysage/'+p.id} alt="" loading="lazy"/>}</span>
        {p.force && <span className={'campaign-piece '+(p.orbital?'fleet':'legion')} aria-hidden="true">
          {p.force.house.shield ? <img src={livery(p.force.house)!} alt=""/> : p.orbital?'◆':'⚑'}
        </span>}</span>
      <strong>{p.name}</strong>{p.force && <span className="campaign-station">{p.force.house.name}</span>}
    </button>)}
  </div>
}

function Theatre({chapter,preferredArmy}:{chapter:CampaignChapter;preferredArmy?:string}) {
  const [phase,setPhase]=useState<Phase>('Départ'),[picked,pick]=useState(''),[choice,choose]=useState(preferredArmy ?? '')
  const {start,end,dispatches}=chapter
  const atStart=new Map(start.map(p=>[p.id,p])), atEnd=new Map(end.map(p=>[p.id,p]))
  const event=dispatches.find(e=>e.army===choice) ?? dispatches.find(e=>e.verdict) ?? dispatches[0]
  const formation=event ? atStart.get(event.origin)?.force : null
  const involved=event ? dispatches.filter(e=>e.army===event.army || (event.site!==null && e.site===event.site)) : []
  const current=phase==='Bilan' ? end : start
  const defaultId=event && (phase==='Départ' ? event.origin : phase==='Engagement' ? event.site ?? event.origin : event.destination ?? event.site ?? event.origin)
  const place=current.find(p=>p.id===picked) ?? current.find(p=>p.id===defaultId) ?? current[0]
  const byId=(id:string|null) => id ? (atStart.get(id) ?? atEnd.get(id))?.name : undefined
  const included=new Set<string>()
  for (const e of involved) {
    included.add(e.origin)
    if (phase!=='Départ' && e.site) included.add(e.site)
    if (phase==='Bilan' && e.destination) included.add(e.destination)
  }
  if (place) included.add(place.id)
  // Small systems fit in their entirety. In larger theatres the list still reaches every public site.
  const nearby=current.filter(p=>p.system===place?.system)
  if (nearby.length<=6) nearby.forEach(p=>included.add(p.id))
  const shown=current.filter(p=>included.has(p.id))
  const result=phase==='Bilan' ? event?.verdict : null
  const headline=phase==='Départ' ? (event ? 'Départ de '+byId(event.origin) : 'Positions au gel')
    : phase==='Engagement' ? (event?.site ? 'Bataille à '+byId(event.site) : event?.verdict ? 'Rencontre en mouvement' : 'Aucun engagement situé')
    : result ? result[0].toLocaleUpperCase('fr')+result.slice(1) : 'Positions finales'
  const artwork=result ? battleArt(result) : phase==='Engagement' && (event?.site || event?.verdict) ? '/art/fresques/bataille-des-clefs-lecture.webp' : '/art/fresques/legion-en-marche.webp'
  const changed=place && atStart.get(place.id)?.controller && atEnd.get(place.id)?.controller &&
    atStart.get(place.id)!.controller!.id!==atEnd.get(place.id)!.controller!.id
  return <>
    <div className="campaign-controls">
      {dispatches.length>0 && <label>Suivre une formation <select aria-label="Suivre une formation" value={event?.army} onChange={e=>{choose(e.target.value);pick('')}}>
        {dispatches.map(e=>{const f=atStart.get(e.origin)!.force!;return <option value={e.army} key={e.army}>{f.name} · {f.house.name} · {byId(e.origin)}</option>})}
      </select></label>}
      <div className="campaign-steps" role="group" aria-label="Étapes du cycle">{phases.map(p=><button type="button" key={p} aria-pressed={phase===p} onClick={()=>{setPhase(p);pick('')}}>{p}</button>)}</div>
    </div>
    <div className={'campaign-banner '+(result==='défaite'?'ashes':result==='statu quo'?'steel':'')} aria-live="polite">
      <img className="campaign-fresco" src={artwork} alt=""/>
      <div className="campaign-caption"><div className="campaign-byline">{formation?.house.shield && <img src={formation.house.shield} alt=""/>}
        <span>{formation ? formation.house.name+' · '+formation.name : 'Table de guerre'}</span></div>
        <h2>{headline}</h2>{formation?.commander && <p>{event && atStart.get(event.origin)?.orbital?'Amiral':'Commandement'} · {formation.commander}</p>}
      </div>
    </div>
    <div className="campaign-spread">
      <section><h3>Théâtre d’opérations</h3>
        <DispatchMap places={shown} events={involved} phase={phase} selected={place?.id ?? ''} onPick={pick}/>
        {phase==='Bilan' && event && <ul className="campaign-dispatch" aria-label="Conséquences publiées">{involved.map(e=>{
          const force=atStart.get(e.origin)!.force!
          const consequence=e.destination===null ? 'Formation dissoute' : e.retreat ? 'Repli vers '+byId(e.destination) :
            e.destination===e.origin ? 'Position maintenue à '+byId(e.origin) : 'Arrivée à '+byId(e.destination)
          return <li key={e.army}><strong>{force.name}</strong><span>{consequence}{e.verdict && ' · '+e.verdict}</span></li>
        })}</ul>}
        {phase==='Engagement' && event?.site && <p className="campaign-note">{involved.map(e=>atStart.get(e.origin)!.force!.name).join(' · ')} — {byId(event.site)}.</p>}
        {!event && <p>Aucun mouvement de formation publié pour ce cycle.</p>}
      </section>
      {place && <aside className="campaign-place">
        <label>Consulter un lieu <select aria-label="Consulter un lieu" value={place.id} onChange={e=>pick(e.target.value)}>{current.map(p=><option key={p.id} value={p.id}>{p.name} · {p.system}</option>)}</select></label>
        {!place.orbital && <img className="campaign-landscape" src={'/planche/paysage/'+place.id} alt={'Paysage de '+place.name}/>}
        <small>{place.orbital?'Zone orbitale':'Fief'} · système de {place.system}</small><h3>{place.name}</h3>{!place.orbital && <a href={'/atlas/'+encodeURIComponent(place.id)}>Ouvrir la fiche de {place.name} dans l’Atlas</a>}
        <dl>{!place.orbital && <><dt>Titulaire</dt><dd><House banner={place.holder}/></dd></>}
          <dt>Contrôle</dt><dd><House banner={place.controller}/></dd>
          {phase==='Bilan' && changed && <><dt>Au départ</dt><dd><House banner={atStart.get(place.id)!.controller}/></dd></>}
          <dt>En station</dt><dd>{place.force?.name ?? (chapter.partial?'Non consigné':'Aucune formation publique')}</dd>
          {place.force?.squadrons!==undefined && <><dt>Escadres</dt><dd>{place.force.squadrons}</dd></>}
        </dl>{(place.fort || place.blockade) && <p>{[place.fort?'Bastion actif':'',place.blockade?'Blocus orbital':''].filter(Boolean).join(' · ')}</p>}
      </aside>}
    </div>
    {chapter.partial && <p className="campaign-note">Archive partielle. Pour les étapes sans relevé de terrain, seuls les déplacements consignés dans les rapports sont disponibles.</p>}
  </>
}

export function CampaignReplay({chapters,preferredArmy}:{chapters:CampaignChapter[];preferredArmy?:string}) {
  const [index,setIndex]=useState(0),frame=useRef<HTMLElement>(null), chapter=chapters[index]
  return <section className="campaign-replay" ref={frame} aria-label="Relecture de campagne">
    <div className="campaign-heading">{chapters.length>1 ? <div className="campaign-cycles" role="group" aria-label="Cycles de l’exercice">
      {chapters.map((c,i)=><button key={c.cycle} type="button" aria-pressed={i===index} onClick={()=>setIndex(i)}>Cycle {c.cycle}</button>)}
    </div> : <strong>Cycle {chapter.cycle}</strong>}
    <button className="campaign-full" type="button" onClick={()=>{if (document.fullscreenElement) void document.exitFullscreen(); else void frame.current?.requestFullscreen?.()?.catch(()=>{})}}>Plein écran</button></div>
    <Theatre key={chapter.cycle} chapter={chapter} preferredArmy={preferredArmy}/>
  </section>
}
