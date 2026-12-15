'use client'
import { useRef, useState, useEffect, type ReactNode } from 'react'
import { rememberAtlasView } from './atlas-resume'
import { houseLabel } from '../lib/atlas-heraldry'
import catalogue from '../data/catalogue.json'
import {
  gateId,
  ofPlace,
  makeNetwork,
  type ChartSystem,
} from '../lib/gate-network'

// Both charts use the same schematic anchors; their projections scale to the viewport.
import { sectorAnchor } from '../lib/territory-geometry'
import { registeredSystems } from '../lib/stellar-register'
const layoutPoints=(systems:ChartSystem[],compact:boolean,width:number,height:number):Record<string,[number,number]>=>Object.fromEntries(systems.map(s=>{
 const p=sectorAnchor(s.name,compact,{x:0,y:0},s.anchor)
 return [s.id,[p.x*width/(compact?400:1000),p.y*height/(compact?550:530)] as [number,number]]
}))
const systemHref = (id: string) => '/atlas/systemes/' + id
function useAtlasView<T>(key: string, initial: T) {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    const v = new URLSearchParams(location.search).get(key)
    if (!v) return
    try {
      const parsed = JSON.parse(v)
      if (
        (typeof initial === 'string' && typeof parsed === 'string') ||
        (typeof initial === 'number' && Number.isFinite(parsed) && parsed >= 1 && parsed <= 2.5) ||
        (Array.isArray(initial) &&
          Array.isArray(parsed) &&
          parsed.length === 2 &&
          parsed.every(
            (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10000,
          ))
      )
        setValue(parsed)
    } catch {}
  }, [key])
  function change(v: T | ((previous: T) => T)) {
    const next = typeof v === 'function' ? (v as (previous: T) => T)(value) : v
    setValue(next)
    const url = new URL(location.href)
    if (JSON.stringify(next) === JSON.stringify(initial)) url.searchParams.delete(key)
    else url.searchParams.set(key, JSON.stringify(next))
    history.replaceState(history.state, '', url)
  }
  return [value, change] as const
}
const atlasPath = (path: string) =>
  path === '/atlas' || path.startsWith('/atlas/') || path.startsWith('/fondation/')
export function AtlasTravel({ immersive = false }: { immersive?: boolean }) {
  useEffect(() => {
    const remember = (e: MouseEvent) => {
      const anchor = e.composedPath().find(node => node instanceof HTMLAnchorElement) ?? (e.target as Element)?.closest?.('a')
      if (!anchor || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
      const next = new URL(anchor.getAttribute('href') || '', location.href)
      if (immersive && next.origin === location.origin) rememberAtlasView()
      if (
        next.origin === location.origin &&
        atlasPath(next.pathname) &&
        next.pathname !== location.pathname
      ) {
        try {
          sessionStorage.setItem(
            'atlas-retour',
            JSON.stringify({ from: location.pathname + location.search, to: next.pathname }),
          )
        } catch {}
      }
    }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [immersive])
  return null
}
export function AtlasBack({ fallback, label }: { fallback: string; label: string }) {
  const [back, setBack] = useState(fallback)
  useEffect(() => {
    try {
      const trail = JSON.parse(sessionStorage.getItem('atlas-retour') || 'null')
      if (trail?.to !== location.pathname) return
      const from = new URL(trail.from, location.origin)
      if (from.origin === location.origin && atlasPath(from.pathname))
        setBack(from.pathname + from.search)
    } catch {}
  }, [fallback])
  return <a href={back}>{label}</a>
}
export function MapWindow({ children, label, tactical=false }: { children: ReactNode; label: string; tactical?:boolean }) {
  const [zoom, set] = useAtlasView('zoom', 1),
    [pan, setPan] = useAtlasView('centre', [0, 0])
  const pointers=useRef(new Map<number,[number,number]>()),pinch=useRef<{distance:number;zoom:number}|null>(null)
  const drag = useRef<{ x: number; y: number; start: number[] } | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState([0, 0])
  useEffect(() => {
    if (!viewport.current) return
    const observer = new ResizeObserver(([entry]) =>
      setSize([entry.contentRect.width, entry.contentRect.height]),
    )
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])
  const bounded = (position: number[]) =>
    position.map((n, i) => {
      const limit = (size[i] * (zoom - 1)) / 2
      return Math.max(-limit, Math.min(limit, n))
    })
  const zoomAt=useRef(set)
  zoomAt.current=set
  useEffect(()=>{
    const el=viewport.current
    if(!tactical || !el)return
    const wheel=(event:WheelEvent)=>{
      event.preventDefault()
      zoomAt.current(z=>Math.max(1,Math.min(2.5,z*Math.exp(-event.deltaY*0.002))))
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return ()=>el.removeEventListener('wheel',wheel)
  },[tactical])
  const distance=()=>{
    const [a,b]=[...pointers.current.values()]
    return a&&b?Math.hypot(a[0]-b[0],a[1]-b[1]):0
  }
  function lift(id:number){pointers.current.delete(id);pinch.current=null;drag.current=null}
  const [x, y] = bounded(pan)
  const move = (dx: number, dy: number) => setPan(bounded([x + dx, y + dy]))
  return (
    <div className="map-window">
      <div role="group" aria-label="Commandes de carte" className="map-controls">
        <button
          type="button"
          onClick={() => set((z) => Math.min(2.5, z + 0.25))}
          disabled={zoom >= 2.5}
          aria-label="Agrandir"
        >
          ＋
        </button>
        <button
          type="button"
          onClick={() => set((z) => Math.max(1, z - 0.25))}
          disabled={zoom <= 1}
          aria-label="Réduire"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => {
            set(1)
            setPan([0, 0])
          }}
        >
          Recentrer
        </button>
      </div>
      <div
        ref={viewport}
        className="map-viewport"
        tabIndex={0}
        role="group"
        aria-label={label + ' · flèches pour déplacer'}
        onKeyDown={(e) => {
          const delta: Record<string, [number, number]> = {
            ArrowLeft: [36, 0],
            ArrowRight: [-36, 0],
            ArrowUp: [0, 28],
            ArrowDown: [0, -28],
          }
          if (delta[e.key]) {
            e.preventDefault()
            move(...delta[e.key])
          }
        }}
        onPointerDown={(e) => {
          if(tactical && e.pointerType==='touch'){
            pointers.current.set(e.pointerId,[e.clientX,e.clientY])
            if(pointers.current.size===2) {
              pinch.current={distance:distance(),zoom};drag.current=null
              e.currentTarget.setPointerCapture(e.pointerId);return
            }
          }
          if (zoom <= 1 || (e.target as Element).closest('a,button,[role=button]')) return
          drag.current = { x: e.clientX, y: e.clientY, start: [x, y] }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerUp={e=>lift(e.pointerId)}
        onPointerCancel={e=>lift(e.pointerId)}
        onPointerMove={(e) => {
          if(tactical && pointers.current.has(e.pointerId))pointers.current.set(e.pointerId,[e.clientX,e.clientY])
          if(pinch.current && pointers.current.size===2 && pinch.current.distance>0){
            set(Math.max(1,Math.min(2.5,pinch.current.zoom*distance()/pinch.current.distance)));return
          }
          if (drag.current) {
            const d = drag.current
            setPan(bounded([d.start[0] + e.clientX - d.x, d.start[1] + e.clientY - d.y]))
          }
        }}
        style={{ touchAction: tactical || zoom > 1 ? 'none' : 'pan-y' }}
      >
        <div
          className="map-transform"
          style={{ transform: 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')' }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
export function AtlasMap({
  chart=catalogue.systems,
  art,
  extended = false,
  departure = '',
  arrival = '',
  selectedSystem = '',
  onSystem,
}: {
  chart?: ChartSystem[]
  art: string[]
  extended?: boolean
  departure?: string
  arrival?: string
  selectedSystem?: string
  onSystem?: (id:string)=>void
}) {
  const {systems,systemById,gates,neighbours,networkUrl,shortestRoutes}=makeNetwork(chart)
  const systemName = (id: string) => systemById.get(id)!.name
  const landscape=layoutPoints(chart,false,932,432),portrait=layoutPoints(chart,true,360,560)
  const [gate, selectGate] = useAtlasView('porte', '')
  const [routeIndex, setRouteIndex] = useState(-1)
  const frame = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    if (!frame.current) return
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 600))
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])
  const from = systemById.get(departure),
    to = systemById.get(arrival)
  const routes = shortestRoutes(departure, arrival)
  const selectedRoutes = routes[routeIndex] ? [routes[routeIndex]] : routes
  const traced = new Set<string>()
  for (const route of selectedRoutes) {
    for (let i = 1; i < route.length; i++)
      traced.add(gateId(systemName(route[i - 1]), systemName(route[i])))
  }
  const direct = from ? neighbours.get(from.id)! : []
  const active = gates.find((g) => g.key === gate)
  const coords = narrow ? portrait : landscape
  return (
    <div className={extended ? 'network-spread' : 'network-overview'}>
      <figure className="atlas-map" ref={frame}>
        <div className="chart-heading">
          <h2>{extended ? 'Carte des liaisons' : 'Réseau des Portes du Ciel'}</h2>
          {!extended && (
            <a className="chart-expand" href={networkUrl(active?.a, active?.b)}>
              Déployer la carte <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
        <MapWindow label="Carte impériale">
          <svg
            viewBox={narrow ? '0 0 360 560' : '0 0 932 432'}
            aria-label="Carte des Portes du Ciel"
          >
            {gates.map(({ key, a, b }) => {
              const [x1, y1] = coords[a],
                [x2, y2] = coords[b]
              const isDirect = from && !to && (a === from.id || b === from.id)
              const state =
                key === gate ? 'inspected' : traced.has(key) ? 'traced' : isDirect ? 'adjacent' : ''
              return (
                <a
                  key={key}
                  href={networkUrl(a, b)}
                  aria-label={'Porte du Ciel ' + ofPlace(systemName(a)) + ' à ' + systemName(b)}
                  className={'gate-edge ' + state}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                    e.preventDefault()
                    selectGate(key)
                  }}
                >
                  <title>{systemName(a) + ' ↔ ' + systemName(b)}</title>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="20" />
                  <line className="gate-stroke" x1={x1} y1={y1} x2={x2} y2={y2} />
                </a>
              )
            })}
            {systems.map((s) => {
              const [x, y] = coords[s.id],
                house = catalogue.houses.find((h) => h.home === s.name)
              const radius = narrow ? 15 : 21
              const endpoint = s.id === departure || s.id === arrival || s.id === selectedSystem
              return (
                <a
                  key={s.id}
                  aria-label={(onSystem?'Sélectionner le système ':'Explorer le système ') + ofPlace(s.name)}
                  aria-current={s.id===selectedSystem?'true':undefined}
                  href={systemHref(s.id)}
                  onClick={onSystem?e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();onSystem(s.id)}:undefined}
                  className="chart-system"
                >
                  <title>{s.name + ' · ' + neighbours.get(s.id)!.length + (neighbours.get(s.id)!.length > 1 ? ' liaisons' : ' liaison')}</title>
                  {endpoint && <circle className="chart-endpoint" cx={x} cy={y} r={radius + 5} />}
                  <circle className="chart-orbit" cx={x} cy={y} r={radius} />
                  {art.includes(s.id) && (
                    <>
                      <clipPath id={'disc-' + s.id}>
                        <circle cx={x} cy={y} r={radius - 2} />
                      </clipPath>
                      <image
                        x={x - radius}
                        y={y - radius}
                        width={2 * radius}
                        height={2 * radius}
                        clipPath={'url(#disc-' + s.id + ')'}
                        preserveAspectRatio="xMidYMid slice"
                        href={'/planche/s/' + s.id}
                      />
                    </>
                  )}
                  {house && (
                    <image
                      href={'/art/livrees/' + house.id + '.svg'}
                      x={x + radius - 3}
                      y={y - radius - 4}
                      width={narrow ? 12 : 17}
                      height={narrow ? 15 : 21}
                    />
                  )}
                  <text x={x} y={y + radius + (narrow ? 17 : 22)} textAnchor="middle">
                    {s.name}
                  </text>
                </a>
              )
            })}
          </svg>
        </MapWindow>
        <figcaption className="gate-legend">
          <span>
            <i />
            Liaison directe
          </span>
          {from && !to && (
            <span>
              <i className="adjacent" />
              Depuis {from.name}
            </span>
          )}
          {traced.size > 0 && (
            <span>
              <i className="traced" />
              Itinéraire
            </span>
          )}
          {active && (
            <span>
              <i className="inspected" />
              Liaison sélectionnée
            </span>
          )}
        </figcaption>
        <label className="gate-picker">
          Correspondance
          <select value={active?.key ?? ''} onChange={(e) => selectGate(e.target.value)}>
            <option value="">Choisir une liaison</option>
            {gates.map(({ a, b, key }) => (
              <option key={key} value={key}>
                {systemName(a)} ↔ {systemName(b)}
              </option>
            ))}
          </select>
        </label>
        {active && (
          <div className="gate-card" aria-live="polite">
            <a href={systemHref(active.a)}>{systemName(active.a)}</a>
            <span aria-hidden="true">↔</span>
            <a href={systemHref(active.b)}>{systemName(active.b)}</a>
            <span>Les registres ne précisent pas si la voie est ouverte.</span>
            <a href={networkUrl(active.a, active.b)}>Voir les ramifications</a>
          </div>
        )}
      </figure>
      {extended && (
        <section className="route-desk" aria-labelledby="itineraires">
          <h2 id="itineraires">Comparer les itinéraires</h2>
          <p>Choisissez deux systèmes pour repérer les Portes à traverser. Ce tracé est une aide à la préparation ; le départ de votre personnage se confirme sur la carte 3D des voyages.</p>
          <form action="/atlas/reseau" method="get">
            <label>
              Porte de départ
              <select name="depart" defaultValue={from?.id || ''} required>
                <option value="">Choisir un système</option>
                {systems.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Porte d’arrivée
              <select name="arrivee" defaultValue={to?.id || ''}>
                <option value="">Toutes les Portes voisines</option>
                {systems.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="button">Tracer sur la carte</button>
            {(from || to) && <a href={networkUrl()}>Effacer le tracé</a>}
          </form>
          {from && (
            <div className="route-result">
              <h3>Depuis {from.name}</h3>
              <p>Portes directement reliées</p>
              <ul className="neighbour-chips">
                {direct.map((id) => (
                  <li key={id}>
                    <a href={networkUrl(from.id, id)}>{systemName(id)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {from && to && (
            <div className="route-result" aria-live="polite">
              {from.id === to.id ? (
                <p>Le départ et l’arrivée se trouvent dans le même système. Aucune traversée n’est nécessaire.</p>
              ) : !routes.length ? (
                <p>L’Atlas ne recense aucun itinéraire entre ces Portes.</p>
              ) : (
                <>
                  <h3>
                    {routes[0].length === 2
                      ? '1 traversée directe'
                      : routes[0].length - 1 + ' traversées au minimum'}
                  </h3>
                  {routes.length > 1 ? (
                    <fieldset className="route-options">
                      <legend>Itinéraires les plus courts</legend>
                      <label>
                        <input
                          type="radio"
                          name="trace"
                          checked={routeIndex === -1}
                          onChange={() => {
                            setRouteIndex(-1)
                            selectGate('')
                          }}
                        />
                        Tous les tracés ({routes.length})
                      </label>
                      {routes.map((r, i) => (
                        <label key={r.join('|')}>
                          <input
                            type="radio"
                            name="trace"
                            checked={routeIndex === i}
                            onChange={() => {
                              setRouteIndex(i)
                              selectGate('')
                            }}
                          />
                          {r.map(systemName).join(' → ')}
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <p>{routes[0].map(systemName).join(' → ')}</p>
                  )}
                </>
              )}
            </div>
          )}
          <details className="reading-rules">
            <summary>Soutiens et traversées</summary>
            <p>
              Une armée soutient un fief de son système. Une flottille peut soutenir une opération
              dans une zone orbitale voisine. Les Portes du Ciel sont neutres.
            </p>
            <p>
              Pour changer de système, sollicitez les Passeurs et obtenez les droits de transit nécessaires.
              Un même ordre permet de franchir une seule liaison par tour.
            </p>
            <a href="/regles/regles-v/p38">Lire les ordres dans le Livre V</a>
          </details>
        </section>
      )}
    </div>
  )
}

export type MapItem = {
  formerName?: string
  id: string
  name: string
  art: boolean
  orbitalArt?:boolean
  biome: string
  profile: string
  status: string
  system: string
  banner: string
  houseName?: string
  liegeName?: string
  crest?: string
  resources?: string
}
function HouseMark({ world }: { world: MapItem }) {
  if (!world.houseName) return null
  return (
    <span className="atlas-allegiance">
      {world.crest
        ? <img src={world.crest} alt={'Blason de la ' + houseLabel(world.houseName)} width={32} height={38} loading="lazy" />
        : <i aria-hidden="true">{world.houseName.replace(/^maison\s+/i, '').slice(0, 1)}</i>}
      <span>
        <b>{houseLabel(world.houseName)}</b>
        {world.liegeName && <small>Maison suzeraine · {houseLabel(world.liegeName)}</small>}
      </span>
    </span>
  )
}
// Connected Atlas: the map and its adjacent directory share the selected system.
// All entries come from the already-filtered Atlas register, never from reserve data.
export function AtlasStellarExplorer({art,items,chart=catalogue.systems}:{art:string[];items:MapItem[];chart?:ChartSystem[]}){
 const {neighbours,networkUrl}=makeNetwork(chart)
 const [selected,select]=useAtlasView('selection','')
 const register=registeredSystems(items,chart),active=register.find(s=>s.id===selected),local=active?items.filter(w=>w.system===active.name):[]
 return <div className="stellar-explorer">
  <div className="stellar-chart"><AtlasMap chart={chart} art={art} selectedSystem={active?.id} onSystem={select}/></div>
  <aside className="stellar-directory" aria-label="Systèmes et mondes connus">
   <h2>{active?active.name:'Explorer les systèmes'}</h2>
   <label>Choisir un système<select value={active?.id??''} onChange={e=>select(e.target.value)}><option value="">Tous les systèmes</option>{register.map(s=><option key={s.id} value={s.id}>{s.name}{!s.traced?' · sans tracé':''}</option>)}</select></label>
   {active?<><p role="status">{local.length} monde(s) répertorié(s) · {active.traced?(neighbours.get(active.id)?.length??0)+' liaison(s)':'aucune liaison homologuée'}</p><a className="button" href={systemHref(active.id)}>Ouvrir le système</a><ul className="stellar-world-list">{local.map(w=><li key={w.id}><a href={'/atlas/'+encodeURIComponent(w.id)}>{w.name}</a><small>{[w.biome,w.status].filter(Boolean).join(' · ')}</small><HouseMark world={w}/></li>)}</ul>{!local.length&&<p>Aucun monde publié dans ce système.</p>}{active.traced?<a href={networkUrl(active.id)}>Portes du Ciel de ce système</a>:<p>Le système est connu mais sa position sur le réseau n’est pas encore tracée.</p>}<button type="button" className="button secondary" onClick={()=>select('')}>Vue générale</button></>:<><p>Sélectionnez une étoile ou un système pour en découvrir les mondes.</p><ul className="stellar-system-list">{register.map(s=><li key={s.id}><button type="button" onClick={()=>select(s.id)}>{s.name} <small>{items.filter(w=>w.system===s.name).length} monde(s){!s.traced?' · sans tracé':''}</small></button></li>)}</ul></>}
   <a href="/atlas?vue=mondes">Consulter le catalogue complet</a>
  </aside>
 </div>
}
function WorldVisual({world}:{world:MapItem}){
  const orbital=world.orbitalArt,src=orbital?'/planche/p/'+encodeURIComponent(world.id)+'?largeur=320':world.art?'/planche/paysage/'+encodeURIComponent(world.id)+'?largeur=320':null
  return <span className={'atlas-world-visual'+(orbital?' is-orbital':world.art?' is-surface':' is-unillustrated')}>
    {src?<img src={src} alt="" width={320} height={220} loading="lazy" decoding="async"/>:<span className="atlas-world-empty-mark" aria-hidden="true">✧</span>}
    <span className="atlas-world-visual-label">{orbital?'Vue orbitale':world.art?'Vue de la surface':'Planche à venir'}</span>
  </span>
}
export function WorldBrowser({
  items,
  local = false,
  context = '',
  narrative = false,
  exploration = false,
}: {
  items: MapItem[]
  local?: boolean
  context?: string
  narrative?: boolean
  exploration?: boolean
}) {
  const [term, set] = useAtlasView('recherche', ''),
    [profile, pick] = useAtlasView('profil', ''),
    [biome, select] = useAtlasView('biome', ''),
    [sys, system] = useAtlasView('systeme', ''),
    [banner, setBanner] = useAtlasView('banniere', ''),
    [status, setStatus] = useAtlasView('statut', ''),
    [holder, setHolder] = useAtlasView('titulaire', '')
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const shown = items.filter(
    (w) =>
      (narrative || !profile || w.profile === profile) &&
      (!biome || w.biome === biome) &&
      (local || !sys || w.system === sys) &&
      (!banner || w.banner === banner) &&
      (!exploration || narrative || !status || w.status === status) &&
      (!exploration || narrative || !holder || w.houseName === holder) &&
      norm(
        [
          w.name,
          w.formerName,
          w.system,
          w.profile,
          w.biome,
          w.houseName, w.liegeName,
          ...(!exploration||narrative?[]:[w.resources,w.status]),
          catalogue.houses.find((h) => h.id === w.banner)?.name,
        ].join(' '),
      ).includes(norm(term.trim())),
  )
  const link = (id: string) => '/atlas/' + id + context
  const filtered=Boolean(term.trim()||(!narrative&&profile)||biome||(!local&&sys)||banner||(exploration&&!narrative&&(status||holder)))
  return (
    <>
      <div className="atlas-filters">
        <label>
          Rechercher un monde
          <input type="search" value={term} placeholder={exploration&&!narrative?'Nom, système, ressource…':'Nom ou système'} onChange={(e) => set(e.target.value)} />
        </label>
        <label>
          Bannière d’accueil
          <select value={banner} onChange={(e) => setBanner(e.target.value)}>
            <option value="">Toutes les bannières</option>
            {catalogue.houses
              .filter((h) => items.some((w) => w.banner === h.id))
              .map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
          </select>
        </label>
        {(
          [
            ['Profil', 'Tous les profils', profile, pick, 'profile'],
            ['Environnement', 'Tous les environnements', biome, select, 'biome'],
            ['Système', 'Tous les systèmes', sys, system, 'system'],
          ] as const
        )
          .filter(v=>(!local||v[0]!=='Système')&&(!narrative||v[0]!=='Profil'))
          .map(([label, any, v, fn, k]) => (
            <label key={k}>
              {label}
              <select value={v} onChange={(e) => fn(e.target.value)}>
                <option value="">{any}</option>
                {[...new Set(items.map((w) => w[k]).filter(Boolean))].sort().map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
        {exploration&&!narrative&&<><label>Statut territorial<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tous les statuts</option>{[...new Set(items.map(w=>w.status).filter(Boolean))].sort().map(v=><option key={v}>{v}</option>)}</select></label><label>Maison titulaire<select value={holder} onChange={e=>setHolder(e.target.value)}><option value="">Toutes les Maisons</option>{[...new Set(items.flatMap(w=>w.houseName?[w.houseName]:[]))].sort().map(v=><option key={v}>{v}</option>)}</select></label></>}
        <button type="button" className="button secondary" onClick={()=>{set('');pick('');select('');system('');setBanner('');setStatus('');setHolder('')}}>Réinitialiser les filtres</button>
      </div>
      <p role="status">
        {shown.length
          ? filtered?`${shown.length} monde${shown.length > 1 ? 's' : ''} correspondant à vos recherches.`:local?'Les mondes de ce système s’offrent à votre regard.':'Parcourez les mondes consignés dans les annales impériales.'
          : 'Aucun monde ne correspond à votre recherche. Essayez un autre nom ou élargissez vos critères.'}
      </p>
      {local && shown.length > 0 && (
        <MapWindow label="Carte locale des mondes">
          <div className="local-chart atlas-orbital-gallery">
            <div className="local-star">
              <span aria-hidden="true">✷</span> Étoile {ofPlace(shown[0].system)}
            </div>
            {shown.map((w) => (
              <a key={w.id} href={link(w.id)} aria-label={w.name} aria-describedby={!narrative ? "world-" + w.id : undefined}>
                <WorldVisual world={w}/>
                <span className="atlas-world-name">{w.name}</span>
                <HouseMark world={w} />
                {!narrative && <small id={'world-' + w.id}>{[w.profile, w.status].filter(Boolean).join(' · ')}</small>}
              </a>
            ))}
          </div>
        </MapWindow>
      )}
      {!local && shown.length > 0 && <ul className="world-directory atlas-catalogue-grid">
        {shown.map((w) => (
          <li key={w.id}>
            <a href={link(w.id)} className="world-catalogue-link" aria-label={w.name}>
              <WorldVisual world={w}/>
              <span className="atlas-world-name">{w.name}</span>
            </a>
            <span className="atlas-world-facts">{(exploration&&!narrative?[w.system,w.biome,w.profile,w.status]:[w.profile||w.system,w.status]).filter(Boolean).join(' · ')}</span>
            <HouseMark world={w} />
            <a className="atlas-catalogue-orbit" href={'/atlas?vue=observatoire&monde=' + encodeURIComponent(w.id)}
              aria-label={'Observer ' + w.name + ' en 3D'}>Observer en 3D</a>
          </li>
        ))}
      </ul>}
    </>
  )
}
