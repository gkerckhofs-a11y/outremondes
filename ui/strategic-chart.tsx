'use client'
import { useId, useMemo, useSyncExternalStore, type KeyboardEvent } from 'react'
import { chartSeed, chartSystem, sectorAnchor, type Point } from '../lib/territory-geometry'
import type { Territory, warTable } from '../lib/war-table'
import { MapWindow } from './atlas-map'

type Board = Awaited<ReturnType<typeof warTable>>
export const stateLabels = { libre: 'Non attribuée', possession: 'Possession', disputée: 'Disputée', inexplorée:'Non révélée' } as const
const heraldry: Record<string,string> = { valdrenn:'#71ae8f', ordan:'#cc915c', aelys:'#b49acd', kryos:'#97bcca', varkhan:'#bb666e', sereim:'#779ed4' }
function landColour(w: Territory) {
  const house = w.controllerId ?? w.holder
  if (w.state === 'disputée') return '#df926f'
  if (w.state === 'inexplorée') return '#77879f'
  if (!house) return '#9ab5bd'
  return heraldry[house] ?? `hsl(${chartSeed(house) % 360} 43% 66%)`
}
function onKey(e: KeyboardEvent<SVGGElement>, action: () => void) {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); action() }
}
const media = '(max-width: 700px)'
function watchWidth(listener: () => void) {
  const query = window.matchMedia(media)
  query.addEventListener('change',listener)
  return () => query.removeEventListener('change',listener)
}
const swatches = [['#dce4d0','#82a997','#244a54'],['#e1caaa','#bc8d69','#623f4b'],['#d7e9ef','#7ba8bc','#344966'],['#e6d5f0','#ab93b7','#454362'],['#eadab0','#c1a669','#4c4a4b']]
const stars = Array.from({length: 124},(_,i) => ({x: chartSeed('longitude'+i)%1000/1000, y:chartSeed('latitude'+i*37)%997/997, radius:i%11===0?1.5:.65}))
function orbitPath(a: Point, b: Point, bend: number) {
  const dx=b.x-a.x,dy=b.y-a.y
  return `M${a.x},${a.y} Q${(a.x+b.x)/2-dy*bend},${(a.y+b.y)/2+dx*bend} ${b.x},${b.y}`
}

type Props = Pick<Board,'worlds'|'systems'|'links'|'orbital'|'orbitalZones'|'study'> & {
  region: string; selected: string; matching: Set<string>; showStudy: boolean
  onSystem: (name:string)=>void; onWorld:(world:Territory)=>void; onOrbit:(name:string)=>void
}
export function StrategicChart({worlds,systems,links,region,selected,matching,showStudy,study,orbital,orbitalZones,onSystem,onWorld,onOrbit}: Props) {
  const compact = useSyncExternalStore(watchWidth,()=>window.matchMedia(media).matches,()=>false)
  const prefix = 'atlas-'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const width=compact?400:1000, height=compact?550:530
  const areas=useMemo(()=>systems.map(s=>{
    const local=worlds.filter(p=>p.system===s.name)
    const point=sectorAnchor(s.name,compact,{x:s.hub[0]*width/2490,y:s.hub[1]*height/1650})
    return {s,point,geo:chartSystem(s.name,local,width,height)}
  }),[systems,worlds,compact,width,height])
  const area=areas.find(x=>x.s.name===region)
  const byName=new Map(areas.map(a=>[a.s.name,a]))
  const localPoints=new Map(area?.geo.cells.map(c=>[c.world.id,c]))
  const hatched=`url(#${prefix}-dispute)`
  return <MapWindow key={region} label="Table tactique" tactical>
    <svg className={'war-svg strategic-svg '+(area?'system-chart':'empire-chart')} role="group" aria-label="Territoires et correspondances" viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <pattern id={prefix+'-dispute'} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><line x1="1" x2="1" y1="0" y2="7" stroke="#ffc28f" strokeOpacity=".72" strokeWidth="1.5"/></pattern>
        {swatches.map(([hi,mid,lo],i)=><radialGradient key={i} id={prefix+'-globe-'+i} cx="30%" cy="24%" r="78%"><stop stopColor={hi}/><stop offset=".38" stopColor={mid}/><stop offset=".80" stopColor={lo}/><stop offset="1" stopColor="#101f30"/></radialGradient>)}
      </defs>
      <g className="chart-stars" aria-hidden="true">{stars.map((s,i)=><circle key={i} cx={s.x*width} cy={s.y*height} r={s.radius} opacity={i%4===0?.85:.43}/>)}</g>
      {!area && <>
        {links.map(l=>{
          const a=byName.get(l.a),b=byName.get(l.b)
          if (!a || !b) return null
          const d=orbitPath(a.point,b.point,(chartSeed(l.a+l.b)%2?1:-1)*.12)
          return <g key={l.a+l.b} className="chart-gate"><title>{`Porte du Ciel · ${l.a} – ${l.b}`}</title><path d={d} className="gate-shadow"/><path d={d}/></g>
        })}
        {showStudy && study?.gates.map(([from,to])=>{const a=byName.get(from),b=byName.get(to);return a&&b&&<path className="proposed-lane" key={from+to} d={orbitPath(a.point,b.point,.08)}/>})}
        {areas.map(({s,point,geo})=>{
          const number=geo.cells.length, r=compact?(number>5?38:29):(number>5?64:43)
          const sx=2*r/width,sy=1.38*r/height
          const hits=geo.cells.filter(c=>matching.has(c.world.id)).length
          return <g key={s.name} className={'sector-button'+(hits?'':' muted-sector')} role="button" tabIndex={0} aria-label={'Voir le système de '+s.name} onClick={()=>onSystem(s.name)} onKeyDown={e=>onKey(e,()=>onSystem(s.name))}>
            <title>{`${s.name} · ${number} planètes`}</title>
            <ellipse cx={point.x} cy={point.y} rx={r*1.14} ry={r*.78} className="sector-orbit" transform={`rotate(-14 ${point.x} ${point.y})`}/>
            <g transform={`translate(${point.x-width*sx/2} ${point.y-height*sy/2}) scale(${sx} ${sy})`}>
              <path d={geo.outline} fill={s.color} fillOpacity=".30" stroke={s.color} strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>
              {geo.cells.map(({world:w,x,y,path})=><g key={w.id} opacity={matching.has(w.id)?1:.15}>
                <path d={path} fill={landColour(w)} fillOpacity={w.state==='possession' || w.state==='disputée' ? .77 : .1} stroke="#bbd1ce" strokeOpacity=".28" vectorEffect="non-scaling-stroke" strokeWidth=".6"/>
                {w.state==='disputée' && <path d={path} fill={hatched}/>}
                <circle cx={x} cy={y} r={compact?2.9:4} fill={w.state==='libre'?'#d1e4e6':landColour(w)}/>
              </g>)}
            </g>
            <path d={`M${point.x},${point.y-5} l4,5 -4,5 -4,-5 Z`} className="gate-star"/>
            <text className="sector-name" x={point.x} y={point.y+r*.78+10} textAnchor="middle">{s.name}</text>
            <text className="sector-count" x={point.x} y={point.y+r*.78+(compact?24:28)} textAnchor="middle">{hits===number?number:`${hits} / ${number}`} planètes</text>
          </g>
        })}
      </>}
      {area && <>
        <path d={area.geo.outline} fill={area.s.color} fillOpacity=".09" stroke={area.s.color} strokeWidth="1.6"/>
        {area.geo.cells.map(({world:w,path,x,y})=>{
          const chosen=selected===w.id,hit=matching.has(w.id),r=compact?7.5:10
          const colour=landColour(w),seed=chartSeed(w.id)
          return <g key={w.id} role="button" tabIndex={hit?0:-1} aria-label={w.name} aria-pressed={chosen} aria-disabled={!hit} className={'territory-button'+(chosen?' chosen':'')+(hit?'':' dimmed')+(w.state==='inexplorée'?' unrevealed':'')} onClick={()=>hit&&onWorld(w)} onKeyDown={e=>hit&&onKey(e,()=>onWorld(w))}>
            <title>{[w.name,stateLabels[w.state],w.holderName].filter(Boolean).join(' · ')}</title>
            <path className="territory-shape" d={path} fill={colour} fillOpacity={chosen?.43:w.state==='libre'?.11:.35}/>
            {w.state==='disputée' && <path d={path} fill={hatched} pointerEvents="none"/>}
            {w.counter && <circle cx={x} cy={y} r={r+5} className="legion-halo"/>}
            <circle cx={x} cy={y} r={r} fill={w.state==='inexplorée'?'#172739':`url(#${prefix}-globe-${seed%swatches.length})`} stroke="#e1e9e1" strokeWidth=".8" strokeDasharray={w.state==='inexplorée'?'2 3':undefined}/>
            {w.state!=='inexplorée' && seed%4===0 && <ellipse cx={x} cy={y} rx={r*1.55} ry={r*.35} transform={`rotate(-23 ${x} ${y})`} className="planet-ring"/>}
            {w.shield && <image href={w.shield} x={x+r-1} y={y-r-5} width="14" height="16"/>}
            {w.counter && <text x={x-r-5} y={y-4} className="legion-mark">⚑</text>}
            <text className="planet-name" x={x} y={y+r+14} textAnchor="middle">{w.name}</text>
            {(w.fort||w.blockaded) && <text className="planet-remark" x={x} y={y+r+27} textAnchor="middle">{w.blockaded?'Blocus':'Bastion'}</text>}
          </g>
        })}
        {showStudy && study?.local.filter(l=>l.system===region).map(l=>{const a=localPoints.get(l.a),b=localPoints.get(l.b);return a&&b&&<path key={l.a+l.b} className="proposed-lane" d={`M${a.x},${a.y} L${b.x},${b.y}`}/>})}
        {orbital && <g className="orbit-button" role="button" tabIndex={0} aria-label={'Orbite de '+region} onClick={()=>onOrbit(region)} onKeyDown={e=>onKey(e,()=>onOrbit(region))}>
          <circle cx={26} cy={height-24} r="12"/><text x="46" y={height-19}>{orbitalZones.find(z=>z.system===region)?.fleet?'◆ Flottille':'◇ Orbite'} · {region}</text></g>}
      </>}
    </svg>
  </MapWindow>
}

export function SystemsMiniMap({systems,links,region,onSystem}:{systems:Board['systems'];links:Board['links'];region:string;onSystem:(s:string)=>void}) {
  const points=new Map(systems.map(s=>[s.name,sectorAnchor(s.name,false,{x:s.hub[0]*1000/2490,y:s.hub[1]*530/1650})]))
  return <svg viewBox="0 0 1000 530" role="group" aria-label="Choisir un système sur la minicarte">
    {links.map(l=>{const a=points.get(l.a)!,b=points.get(l.b)!;return <path key={l.a+l.b} d={orbitPath(a,b,.08)} fill="none" stroke="#738895" strokeWidth="6"/>})}
    {systems.map(s=>{const p=points.get(s.name)!;return <g key={s.name} role="button" tabIndex={0} aria-label={'Voir '+s.name} onClick={()=>onSystem(s.name)} onKeyDown={e=>onKey(e,()=>onSystem(s.name))}>
      <title>{s.name}</title><circle cx={p.x} cy={p.y} r="46" fill="transparent"/><circle cx={p.x} cy={p.y} r={s.name===region?27:18} fill={s.name===region?'#ffdda0':s.color} stroke="#abbfc3" strokeWidth="3"/></g>})}
  </svg>
}
