'use client'

import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { warProjection, type SceneMarker } from '../lib/war-projection'
import type { StrategicChart } from './strategic-chart'

type Props = ComponentProps<typeof StrategicChart> & {
  onFallback: () => void
  landTarget?: string
}
type Scene = ReturnType<typeof import('./war-globe-scene').prepareGlobe>

export function WarGlobe({
  worlds,
  systems,
  links,
  region,
  selected,
  matching,
  orbital,
  orbitalZones,
  orbitalSelection,
  targets = [],
  orbitTargets = [],
  navalTrace,
  landTarget,
  onSystem,
  onWorld,
  onOrbit,
  onFallback,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const anchors = useRef(new Map<string, HTMLDivElement>())
  const [view, setView] = useState<Scene>()
  const [compact, setCompact] = useState(false)
  const model = useMemo(
    () => warProjection({ worlds, systems, links, orbital, orbitalZones }, region, compact),
    [worlds, systems, links, orbital, orbitalZones, region, compact],
  )

  useEffect(() => {
    const el = canvas.current!
    const observer = new ResizeObserver(() => setCompact(el.clientWidth < 570))
    observer.observe(el)
    let cancelled = false,
      scene: Scene | undefined
    const fail = () => {
      if (!cancelled) onFallback()
    }
    if (el.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })) {
      import('./war-globe-scene')
        .then(({ prepareGlobe }) => {
          if (cancelled) return
          scene = prepareGlobe(el, fail)
          setView(scene)
        })
        .catch(fail)
    } else fail()
    return () => {
      cancelled = true
      observer.disconnect()
      scene?.dispose()
    }
  }, [onFallback])

  const picking = targets.length + orbitTargets.length > 0
  const byId = new Map(worlds.map((w) => [w.id, w]))
  const hidden = new Set<string>(),
    destinations = new Set<string>()
  const current = selected
    ? 'w-' + selected
    : model.markers.find((m) => m.orbit && m.system === orbitalSelection)?.key
  const trace =
    navalTrace && navalTrace.origin !== navalTrace.target && !region
      ? ['o-' + navalTrace.origin, 'o-' + navalTrace.target]
      : landTarget && selected && region && selected !== landTarget
        ? ['w-' + selected, 'w-' + landTarget]
        : undefined
  for (const m of model.markers) {
    if (m.world && !matching.has(m.world)) hidden.add(m.key)
    if ((m.world && targets.includes(m.world)) || (m.orbit && orbitTargets.includes(m.orbit)))
      destinations.add(m.key)
  }
  useEffect(() => {
    if (!view) return
    try {
      view.load(model, { anchors: anchors.current, hidden, destinations, current, trace })
    } catch {
      onFallback()
    }
  }, [model, view, onFallback])
  useEffect(() => {
    view?.update({ anchors: anchors.current, hidden, destinations, current, trace })
  })
  useEffect(() => {
    view?.recenter()
  }, [view, region, picking])
  function choose(m: SceneMarker) {
    if (m.orbit) onOrbit(m.system)
    else if (m.world) {
      const w = byId.get(m.world)
      if (w) onWorld(w)
    } else onSystem(m.system)
  }
  function button(m: SceneMarker) {
    const off = hidden.has(m.key),
      active = m.key === current,
      goal = destinations.has(m.key)
    const isSystem = !m.orbit && !m.world
    const label = isSystem
      ? 'Voir le système de ' + m.system
      : m.orbit && m.unit
        ? m.name + ' · ' + m.unit.name
        : m.name
    const badge = m.orbit ? m.unit?.shield : m.shield
    const hits = isSystem && worlds.some((w) => w.system === m.system && matching.has(w.id))
    const status = [m.fortified ? 'Bastion' : '', m.blockaded ? 'Blocus' : '', m.disputed ? 'Disputé' : '']
      .filter(Boolean)
      .join(' · ')
    const tip = [label, m.legend, !m.orbit && m.unit?.name, status].filter(Boolean).join(' · ')
    return (
      <div
        key={m.key}
        className={
          'wg-marker' +
          (m.orbit ? ' wg-orbit' : '') +
          (goal ? ' wg-target' : '') +
          (active ? ' wg-current' : '') +
          (isSystem && !hits ? ' wg-dim' : '')
        }
        ref={(el) => {
          if (el) anchors.current.set(m.key, el)
          else anchors.current.delete(m.key)
        }}
        hidden={off}
      >
        <button
          type="button"
          aria-label={label}
          aria-pressed={isSystem ? undefined : active}
          data-system={isSystem ? m.system : undefined}
          data-world={m.world}
          data-orbit={m.orbit}
          title={tip}
          onClick={() => choose(m)}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) {
              const p = e.currentTarget.getBoundingClientRect(),
                r = host.current!.getBoundingClientRect()
              if (p.left < r.left || p.right > r.right || p.bottom > r.bottom || p.top < r.top) view?.recenter()
            }
          }}
        >
          {m.orbit && !m.unit && (
            <span className="wg-vacant" aria-hidden="true">
              ◇
            </span>
          )}
          {m.anonymous && <span aria-hidden="true">?</span>}
          {badge && <img src={badge} alt="" />}
          {!m.orbit && (
            <span className="wg-name">
              {m.name}
              {status && <small>{status}</small>}
              {!compact && !status && m.legend && (isSystem || active || model.markers.length <= 12) && (
                <small>{m.legend}</small>
              )}
            </span>
          )}
        </button>
      </div>
    )
  }
  return (
    <div
      className={
        'war-globe' + (view ? ' wg-ready' : '') + (region && model.markers.length > 12 ? ' wg-dense' : '')
      }
      ref={host}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {!view && (
        <span className="wg-wait" role="status">
          La voûte étoilée se déploie…
        </span>
      )}
      {model.markers.map(button)}
      <div className="wg-hud">
        <span>
          {trace ? (
            <b className={navalTrace ? 'order-orbit-trace' : 'order-land-trace'}>Trajet envisagé</b>
          ) : picking ? (
            'Choisissez une destination dorée'
          ) : compact ? (
            'Glissez pour tourner'
          ) : (
            'Glissez pour tourner · Maj + glisser pour déplacer'
          )}
        </span>
        {current && !picking && (
          <button type="button" onClick={() => view?.recenter(current, 2.7)}>
            Approcher
          </button>
        )}
        <button type="button" aria-label="Éloigner la caméra" onClick={() => view?.zoom(0.8)}>
          −
        </button>
        <button type="button" aria-label="Recentrer la carte" onClick={() => view?.recenter()}>
          ◎
        </button>
        <button type="button" aria-label="Rapprocher la caméra" onClick={() => view?.zoom(1.25)}>
          +
        </button>
      </div>
    </div>
  )
}
