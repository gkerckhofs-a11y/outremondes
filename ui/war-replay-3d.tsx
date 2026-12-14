'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CampaignChapter } from '../lib/campaign-replay'
import { consequence, followFormation, publishedTracks, type WarTrack } from '../lib/war-replay-3d'
import { CampaignReplay } from './campaign-replay'

const duration = 12
const steps = ['Départ', 'Engagement', 'Bilan']
const phaseAt = (t: number) => (t < 4 ? 0 : t < 8 ? 1 : 2)
const capitalize = (s: string) => s[0].toLocaleUpperCase('fr') + s.slice(1)

function Register({ chapter, tracks, phase }: { chapter: CampaignChapter; tracks: WarTrack[]; phase: number }) {
  const focus = tracks[0]
  const location = phase === 0 ? focus.origin : phase === 1 ? focus.site : (focus.site ?? focus.destination)
  const place = (phase === 2 ? chapter.end : chapter.start).find((p) => p.id === location?.id)
  return (
    <div className="war-replay-register">
      <ul aria-label={phase === 2 ? 'Conséquences publiées' : 'Formations publiées'}>
        {tracks.map((t) => (
          <li key={t.army}>
            {t.house.shield && <img src={t.house.shield} alt="" />}
            <div>
              <small>{t.house.name}</small>
              <strong>{t.name}</strong>
              {t.commander && <span>{t.commander}</span>}
              <span>
                {phase === 2
                  ? consequence(t) + (t.verdict ? ' · ' + t.verdict : '')
                  : phase === 1 && t.site
                    ? t.site.name
                    : 'Départ · ' + t.origin.name}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {place && (
        <aside>
          <small>
            {phase === 2 ? 'Après le cycle' : 'Au départ'} · {place.orbital ? 'Orbite' : 'Fief'}
          </small>
          <strong>{place.name}</strong>
          {!place.orbital && <span>Titre · {place.holder?.name ?? 'Non consigné'}</span>}
          <span>Contrôle · {place.controller?.name ?? 'Non consigné'}</span>
          {(place.fort || place.blockade) && (
            <span>
              {[place.fort && 'Bastion actif', place.blockade && 'Blocus orbital'].filter(Boolean).join(' · ')}
            </span>
          )}
        </aside>
      )}
    </div>
  )
}

function Projection({
  chapter,
  tracks,
  unavailable,
}: {
  chapter: CampaignChapter
  tracks: WarTrack[]
  unavailable: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    seekBar = useRef<HTMLInputElement>(null)
  const draw = useRef<((t: number) => void) | null>(null),
    time = useRef(0)
  const [phase, setPhase] = useState(0),
    [ready, setReady] = useState(false),
    [playing, setPlaying] = useState(false)
  const [finished, setFinished] = useState(false),
    [rate, setRate] = useState(1),
    [visible, setVisible] = useState(false)
  const focus = tracks[0],
    engagement = !!(focus.site || focus.verdict)
  const seek = useCallback((t: number) => {
    time.current = t
    if (seekBar.current) seekBar.current.value = String(t)
    setPhase(phaseAt(t))
    setFinished(t >= duration)
    if (t >= duration) setPlaying(false)
    draw.current?.(t)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const node = canvas.current!
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(node)
    node.addEventListener('webglcontextlost', unavailable, { signal })
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener(
      'change',
      () => {
        if (motion.matches) setPlaying(false)
      },
      { signal },
    )
    void import('./war-replay-scene')
      .then(async ({ makeReplayScene }) => {
        if (signal.aborted) return
        const paint = await makeReplayScene(node, tracks, signal)
        if (signal.aborted) return
        draw.current = paint
        setReady(true)
        setPlaying(!motion.matches)
      })
      .catch(() => {
        if (!signal.aborted) unavailable()
      })
    return () => {
      observer.disconnect()
      controller.abort()
      draw.current = null
    }
  }, [tracks, unavailable])
  useEffect(() => {
    if (!playing || !visible) return
    let previous = 0,
      frame = 0
    const tick = (now: number) => {
      if (!document.hidden && previous)
        seek(Math.min(duration, time.current + rate * Math.min(0.15, (now - previous) / 1000)))
      previous = document.hidden ? 0 : now
      if (time.current < duration) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, seek, visible])

  const title =
    phase === 0
      ? focus.origin.name
      : phase === 1
        ? (focus.site?.name ??
          (focus.verdict
            ? 'Rencontre en mouvement'
            : !focus.destination
              ? 'Position non consignée'
              : focus.destination.id === focus.origin.id
                ? 'En station'
                : 'En mouvement'))
        : focus.verdict
          ? capitalize(focus.verdict)
          : 'Bilan du cycle'
  const sub =
    phase === 0
      ? focus.name
      : phase === 1
        ? focus.site
          ? focus.origin.orbital
            ? 'Engagement orbital'
            : 'Engagement terrestre'
          : focus.verdict
            ? 'Lieu non consigné'
            : focus.name
        : consequence(focus)
  return (
    <>
      <div className="war-replay-stage">
        <canvas ref={canvas} tabIndex={0} aria-label={'Reconstitution de la campagne · ' + focus.name} />
        <div className="war-replay-caption" aria-live="polite">
          {focus.house.shield && <img src={focus.house.shield} alt="" />}
          <div>
            <small>
              {ready
                ? focus.house.name + ' · ' + (phase === 1 && !engagement ? 'Position' : steps[phase])
                : 'Ouverture des archives…'}
            </small>
            <h2>{title}</h2>
            <p>{sub}</p>
          </div>
        </div>
      </div>
      <div className="war-replay-controls">
        <button
          type="button"
          className="war-replay-play"
          disabled={!ready}
          onClick={() => {
            if (finished) seek(0)
            setPlaying(!playing)
          }}
        >
          {playing ? 'Pause' : finished ? 'Rejouer' : 'Lecture'}
        </button>
        <input
          type="range"
          min="0"
          max={duration}
          step=".01"
          defaultValue="0"
          disabled={!ready}
          ref={seekBar}
          aria-label="Position dans la reconstitution"
          onInput={(e) => {
            setPlaying(false)
            seek(e.currentTarget.valueAsNumber)
          }}
        />
        <button
          type="button"
          aria-label="Vitesse de lecture"
          onClick={() => setRate(rate === 1 ? 2 : rate === 2 ? 0.5 : 1)}
        >
          {String(rate).replace('.', ',')} ×
        </button>
        <div className="war-replay-steps" role="group" aria-label="Étapes du cycle">
          {steps.map((label, i) => (
            <button
              type="button"
              key={label}
              disabled={!ready}
              aria-pressed={i === phase}
              onClick={() => {
                setPlaying(false)
                seek([0, 5.25, duration][i])
              }}
            >
              {i === 1 && !engagement ? 'Position' : label}
            </button>
          ))}
        </div>
      </div>
      <Register tracks={tracks} chapter={chapter} phase={phase} />
      <p className="war-replay-note">
        Glissez sur la scène pour tourner la vue. Les décors et les trajectoires sont illustratifs. Chaque pièce
        représente une formation, quel que soit son effectif.
        {tracks.length > 2 && ' La scène montre les deux premières formations du registre.'}
      </p>
    </>
  )
}

export function WarReplay3D({ chapter, preferred }: { chapter: CampaignChapter; preferred?: string }) {
  const panel = useRef<HTMLElement>(null)
  const [fullscreen, setFullscreen] = useState(false),
    [expandable, setExpandable] = useState(false)
  useEffect(() => {
    const sync = () => setFullscreen(!!panel.current && document.fullscreenElement === panel.current)
    document.addEventListener('fullscreenchange', sync)
    setExpandable(!!document.fullscreenEnabled)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const [mode, setMode] = useState<'3d' | '2d' | 'fallback'>('3d'),
    [choice, choose] = useState(preferred ?? '')
  const tracks = useMemo(() => publishedTracks(chapter), [chapter])
  const group = useMemo(() => followFormation(tracks, choice), [tracks, choice])
  const unavailable = useCallback(() => setMode('fallback'), [])
  if (!group.length) return <CampaignReplay chapters={[chapter]} />
  return (
    <section ref={panel} className="war-replay-3d" aria-label="Revivre la campagne">
      <div className="war-replay-head">
        <div className="war-replay-modes" role="group" aria-label="Vue des archives">
          <button type="button" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}>
            Vue 3D
          </button>
          <button type="button" aria-pressed={mode !== '3d'} onClick={() => setMode('2d')}>
            Vue classique
          </button>
        </div>
        {mode === '3d' && (
          <label>
            Suivre une formation
            <select
              aria-label="Suivre une formation"
              value={group[0].army}
              onChange={(e) => choose(e.target.value)}
            >
              {tracks.map((t) => (
                <option key={t.army} value={t.army}>
                  {t.name} · {t.house.name} · {t.origin.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {expandable && (mode === '3d' || fullscreen) && (
          <button
            type="button"
            className="war-replay-full"
            onClick={() => {
              if (fullscreen) void document.exitFullscreen().catch(() => {})
              else void panel.current?.requestFullscreen().catch(() => {})
            }}
          >
            {fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
          </button>
        )}
      </div>
      {mode === 'fallback' && (
        <p role="status" className="war-replay-note">
          La projection 3D est indisponible. Le registre reste consultable en vue classique.
        </p>
      )}
      {mode === '3d' ? (
        <>
          {chapter.partial && (
            <p className="war-replay-note" role="status">
              Archive partielle. Seuls les mouvements attestés par les rapports sont représentés.
            </p>
          )}
          <Projection
            key={chapter.cycle + '/' + group[0].army}
            chapter={chapter}
            tracks={group}
            unavailable={unavailable}
          />
        </>
      ) : (
        <CampaignReplay chapters={[chapter]} preferredArmy={group[0].army} />
      )}
    </section>
  )
}
