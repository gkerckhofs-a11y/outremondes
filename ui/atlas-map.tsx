'use client'
import { useRef, useState, useEffect, type ReactNode } from 'react'
import catalogue from '../data/catalogue.json'
const points: Record<string, [number, number]> = {
  Meros: [137, 96],
  Veyr: [220, 262],
  Halys: [339, 66],
  Astréa: [531, 258],
  Kareth: [451, 163],
  Orvane: [604, 95],
  Solance: [335, 189],
  Teras: [67, 237],
  Neris: [700, 47],
}
const toSystem = (name: string) =>
  '/atlas/systemes/' + catalogue.systems.find((s) => s.name === name)!.id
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
            (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 300,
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
export function AtlasTravel() {
  useEffect(() => {
    const remember = (e: MouseEvent) => {
      const anchor = (e.target as Element)?.closest?.('a')
      if (!anchor || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
      const next = new URL(anchor.getAttribute('href') || '', location.href)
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
  }, [])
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
function MapWindow({ children, label }: { children: ReactNode; label: string }) {
  const [zoom, set] = useAtlasView('zoom', 1),
    [pan, setPan] = useAtlasView('centre', [0, 0])
  const drag = useRef<{ x: number; y: number; start: number[] } | null>(null)
  const move = (x: number, y: number) =>
    setPan((p) => [
      Math.max(-300, Math.min(300, p[0] + x)),
      Math.max(-180, Math.min(180, p[1] + y)),
    ])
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
          if (zoom <= 1 || (e.target as Element).closest('a,button')) return
          drag.current = { x: e.clientX, y: e.clientY, start: pan }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onPointerMove={(e) => {
          if (drag.current) {
            const d = drag.current
            setPan([
              Math.max(-300, Math.min(300, d.start[0] + e.clientX - d.x)),
              Math.max(-180, Math.min(180, d.start[1] + e.clientY - d.y)),
            ])
          }
        }}
        style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
      >
        <div
          className="map-transform"
          style={{ transform: 'translate(' + pan[0] + 'px,' + pan[1] + 'px) scale(' + zoom + ')' }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
export function AtlasMap({ art }: { art: string[] }) {
  const [gate, select] = useAtlasView('porte', ''),
    [star, setStar] = useState('')
  const routes = catalogue.systems.flatMap((s) =>
    s.links.filter((t) => s.name < t).map((t) => [s.name, t]),
  )
  return (
    <figure className="atlas-map">
      <MapWindow label="Carte impériale">
        <svg viewBox="0 0 760 320" aria-label="Carte des Portes du Ciel">
          {routes.map(([a, b]) => (
            <a
              href={'#porte-' + a + '-' + b}
              key={a + b}
              aria-label={'Porte du Ciel de ' + a + ' à ' + b}
              onClick={(e) => {
                e.preventDefault()
                select(a + '|' + b)
              }}
            >
              <line
                x1={points[a][0]}
                y1={points[a][1]}
                x2={points[b][0]}
                y2={points[b][1]}
                stroke="transparent"
                strokeWidth="14"
              />
              <line
                x1={points[a][0]}
                y1={points[a][1]}
                x2={points[b][0]}
                y2={points[b][1]}
                stroke="currentColor"
                strokeDasharray={gate === a + '|' + b ? '' : '3 3'}
              />
            </a>
          ))}
          {catalogue.systems.map((s) => {
            const [x, y] = points[s.name],
              h = catalogue.houses.find((h) => h.home === s.name)
            return (
              <a
                key={s.id}
                href={toSystem(s.name)}
                onFocus={() => setStar(s.name)}
                onPointerEnter={() => setStar(s.name)}
                aria-label={'Explorer le système de ' + s.name}
              >
                <circle
                  cx={x}
                  cy={y}
                  r={star === s.name ? 23 : 20}
                  fill="#17232f"
                  stroke="#c5ab79"
                />
                {art.includes(s.id) && (
                  <image
                    x={x - 19}
                    y={y - 18}
                    width="38"
                    height="36"
                    preserveAspectRatio="xMidYMid slice"
                    style={{ clipPath: 'circle(48%)' }}
                    href={'/planche/s/' + s.id}
                  />
                )}
                <text x={x} y={y + 34} textAnchor="middle">
                  {s.name}
                </text>
                {h && (
                  <image
                    href={'/art/livrees/' + h.id + '.svg'}
                    width="19"
                    height="22"
                    x={x + 16}
                    y={y - 22}
                  />
                )}
              </a>
            )
          })}
        </svg>
      </MapWindow>
      {star && (
        <div className="gate-card">
          Système de {star} ·{' '}
          {catalogue.houses.find((h) => h.home === star)?.name ||
            (star === 'Solance' ? 'Siège impérial' : 'Atlas impérial')}{' '}
          <a href={toSystem(star)}>Entrer dans le système</a>
        </div>
      )}
      <figcaption>
        Carte de consultation. Les traits indiquent les correspondances publiques des Portes du
        Ciel. Leur longueur ne mesure ni distance ni coût.
      </figcaption>
      <label>
        Correspondance{' '}
        <select value={gate} onChange={(e) => select(e.target.value)}>
          <option value="">Choisir une porte</option>
          {routes.map(([a, b]) => (
            <option key={a + b} value={a + '|' + b}>
              {a} ↔ {b}
            </option>
          ))}
        </select>
      </label>
      {routes.some(([a, b]) => a + '|' + b === gate) && (
        <div className="gate-card" aria-live="polite">
          Porte du Ciel · état opérationnel non publié.{' '}
          {gate.split('|').map((s) => (
            <a key={s} href={toSystem(s)}>
              {s}
            </a>
          ))}
        </div>
      )}
    </figure>
  )
}
export type MapItem = {
  id: string
  name: string
  art: boolean
  biome: string
  profile: string
  status: string
  system: string
  banner: string
}
export function WorldBrowser({
  items,
  local = false,
  context = '',
}: {
  items: MapItem[]
  local?: boolean
  context?: string
}) {
  const [term, set] = useAtlasView('recherche', ''),
    [profile, pick] = useAtlasView('profil', ''),
    [biome, select] = useAtlasView('biome', ''),
    [sys, system] = useAtlasView('systeme', ''),
    [banner, setBanner] = useAtlasView('banniere', '')
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const shown = items.filter(
    (w) =>
      (!profile || w.profile === profile) &&
      (!biome || w.biome === biome) &&
      (!sys || w.system === sys) &&
      (!banner || w.banner === banner) &&
      norm(
        [w.name, w.system, w.profile, catalogue.houses.find((h) => h.id === w.banner)?.name].join(
          ' ',
        ),
      ).includes(norm(term)),
  )
  const link = (id: string) => '/atlas/' + id + context
  return (
    <>
      <div className="atlas-filters">
        <label>
          Rechercher un monde
          <input type="search" value={term} onChange={(e) => set(e.target.value)} />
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
          .filter((v) => !local || v[0] !== 'Système')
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
      </div>
      <p role="status">
        {shown.length} monde{shown.length > 1 ? 's' : ''} à consulter.
      </p>
      {local && (
        <MapWindow label="Carte locale des mondes">
          <div className="local-chart">
            <div className="local-star">
              <span aria-hidden="true">✷</span> Étoile de {items[0]?.system}
            </div>
            {shown.map((w) => (
              <a key={w.id} href={link(w.id)}>
                {w.art && (
                  <img src={'/planche/p/' + w.id} alt="" width="68" height="50" loading="lazy" />
                )}
                <span>{w.name}</span>
              </a>
            ))}
          </div>
        </MapWindow>
      )}
      <ul className="world-directory">
        {shown.map((w) => (
          <li key={w.id}>
            <a href={link(w.id)}>{w.name}</a>
            <span>{[w.profile || w.system, w.status].join(' · ')}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
