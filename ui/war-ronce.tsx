'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { exercises, positionSummary, simulateRonce, systemSummary } from './ronce/exercise'

type Stage = ReturnType<typeof import('./ronce/stage').mountStage>
type Mode = 'loading' | 'ready' | 'classic'
const chapters = ['Orbite', 'Passage', 'Marche', 'Bataille', 'Bilan']
const duration = 6 * chapters.length
const phaseOf = (time: number) => Math.min(chapters.length - 1, Math.floor(time / 6))

export function WarRonce() {
  const section = useRef<HTMLElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const progress = useRef<HTMLInputElement>(null)
  const wipe = useRef<HTMLDivElement>(null)
  const time = useRef(0)
  const [mode, setMode] = useState<Mode>('loading')
  const [second, setSecond] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [canExpand, setCanExpand] = useState(false)
  const [visible, setVisible] = useState(false)
  const [exercise, choose] = useState(0)
  const [panel, setPanel] = useState<'scenarios' | 'info' | 'system' | null>(null)
  const [system, setSystem] = useState('')
  const result = useMemo(() => simulateRonce(exercises[exercise]), [exercise])
  const phase = phaseOf(second)
  const text = result.captions[phase]
  const sector = systemSummary(system)

  useEffect(() => {
    const root = section.current!
    const screen = () => setFullscreen(document.fullscreenElement === root)
    document.addEventListener('fullscreenchange', screen)
    setCanExpand(!!document.fullscreenEnabled)
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(root)
    let stopped = false
    import('./ronce/stage')
      .then(({ mountStage }) => {
        if (stopped) return
        stage.current = mountStage(
          host.current,
          labels.current,
          ({ id }: { id: string }) => {
            setSystem(id)
            setPanel('system')
          },
          () => setMode('ready'),
          () => setMode('classic'),
        )
      })
      .catch(() => {
        if (!stopped) setMode('classic')
      })
    return () => {
      stopped = true
      document.removeEventListener('fullscreenchange', screen)
      observer.disconnect()
      stage.current?.dispose()
      stage.current = null
    }
  }, [])

  useEffect(() => {
    const box = dialog.current
    if (!box) return
    if (panel && !box.open) box.showModal()
    if (!panel && box.open) box.close()
  }, [panel])

  // Keep the 3D frames outside React. Only the displayed second and chapter
  // change component state. An open dossier suspends playback at the same time.
  const draw = useCallback(
    (t: number, animate = false) => {
      time.current = t
      setSecond(Math.floor(t))
      if (progress.current) {
        progress.current.value = String(t)
        progress.current.style.setProperty('--progress', (t / duration) * 100 + '%')
      }
      const distance = Math.min(Math.abs(t - 6), Math.abs(t - 12))
      if (wipe.current) wipe.current.style.opacity = String(animate ? Math.max(0, 1 - distance / 0.35) : 0)
      stage.current?.paint(t, phaseOf(t), result.verdict)
    },
    [result],
  )
  useEffect(() => {
    draw(time.current)
    if (!visible || !playing || panel || mode === 'loading') return
    let frame = 0,
      last = 0
    function tick(now: number) {
      const step = last && !document.hidden ? Math.min((now - last) / 1000, 0.13) * rate : 0
      last = now
      const t = Math.min(duration, time.current + step)
      draw(t, true)
      if (t === duration) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [draw, visible, playing, panel, rate, mode])

  function scenario(index: number) {
    choose(index)
    stage.current?.reset()
    time.current = 12.4
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    setPanel(null)
  }
  function toggle() {
    if (time.current >= duration) {
      stage.current?.reset()
      draw(0)
    }
    setPlaying(!playing)
  }
  async function expand() {
    try {
      if (fullscreen) await document.exitFullscreen()
      else await section.current?.requestFullscreen()
    } catch {
      setCanExpand(false)
    }
  }
  return (
    <section
      ref={section}
      className="war-ronce"
      data-mode={mode}
      data-phase={phase}
      aria-label="Simulateur de la bataille de Ronce"
    >
      <div className="ronce-stage" ref={host} />
      {mode === 'classic' && (
        <img
          className="ronce-fresco"
          alt=""
          src={
            phase < 2 ? '/art/fresques/bataille-des-clefs-lecture.webp' : '/art/fresques/legion-en-marche.webp'
          }
        />
      )}
      <div className="ronce-shade" />
      <div className="ronce-labels" ref={labels} />
      <div className="ronce-wipe" ref={wipe} />
      <div className="ronce-top">
        <img className="ronce-brand" src="/art/les-complaintes-outreciel.svg" alt="Les Complaintes d’Outreciel" />
        <span className="ronce-kicker">Salle de guerre</span>
        <button
          type="button"
          className="ronce-switch"
          onClick={() => setPanel('scenarios')}
          aria-haspopup="dialog"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6h12m4 0h2M3 18h2m4 0h12M3 12h5m4 0h9M15 4h4v4h-4zM5 16h4v4H5zM8 10h4v4H8z" />
          </svg>
          Scénarios
        </button>
        <button
          type="button"
          className="ronce-circle"
          aria-label="Consulter le dossier de l’exercice"
          aria-haspopup="dialog"
          onClick={() => setPanel('info')}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 11v6M12 7v.5" />
            <circle cx="12" cy="12" r="9" />
          </svg>
        </button>
        {canExpand && (
          <button
            type="button"
            className="ronce-circle"
            aria-label={fullscreen ? 'Réduire l’exercice' : 'Agrandir l’exercice'}
            onClick={expand}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d={
                  fullscreen
                    ? 'M4 9H9V4M4 15H9V20M20 15H15V20M20 9H15V4'
                    : 'M9 4H4v5M9 20H4v-5m11 5h5v-5M15 4h5v5'
                }
              />
            </svg>
          </button>
        )}
      </div>
      <div className="ronce-flag">
        {exercise === 0 ? 'Exercice de Ronce' : 'Hypothèse · ' + exercises[exercise].title}
      </div>
      {mode === 'ready' ? (
        <div className="ronce-hint">Glissez pour tourner · Cliquez puis zoomez à la molette</div>
      ) : (
        <div role="status" className="ronce-status">
          {mode === 'loading'
            ? 'La table de guerre se déploie…'
            : 'Vue illustrée · La 3D est indisponible. Les trois scénarios restent jouables.'}
        </div>
      )}
      <div className="ronce-heading" aria-live="polite">
        <img className="ronce-crest" src={'/art/' + text.house + '.png'} alt="" />
        <div>
          <div className="ronce-kicker">{text.who}</div>
          <h2 className="ronce-title">{text.title}</h2>
          <div className="ronce-caption">{text.caption}</div>
        </div>
      </div>
      <div className="ronce-stats">
        {text.stats.map(([name, value]) => (
          <span key={name}>
            <small>{name}</small>
            <b>{value}</b>
          </span>
        ))}
      </div>
      <div className="ronce-deck">
        <button
          type="button"
          className="ronce-play"
          aria-label={playing ? 'Pause' : second === duration ? 'Rejouer' : 'Lecture'}
          onClick={toggle}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d={
                playing
                  ? 'M5 4h5v16H5zm9 0h5v16h-5z'
                  : second < duration
                    ? 'M6 3l15 9-15 9z'
                    : 'M12 5V1l-5 5 5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z'
              }
            />
          </svg>
        </button>
        <div className="ronce-timeline">
          <input
            ref={progress}
            type="range"
            min={0}
            max={duration}
            step={0.01}
            defaultValue={0}
            aria-label="Position dans la reconstitution"
            onInput={(e) => {
              setPlaying(false)
              draw(e.currentTarget.valueAsNumber)
            }}
          />
          <div className="ronce-steps">
            {chapters.map((name, i) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  stage.current?.reset()
                  draw(i * 6 + 0.4)
                }}
                aria-current={phase === i ? 'step' : undefined}
              >
                <small aria-hidden="true">0{i + 1}</small>
                {name}
              </button>
            ))}
          </div>
        </div>
        <span className="ronce-time">00:{String(second).padStart(2, '0')} / 00:30</span>
        <button
          type="button"
          className="ronce-speed"
          onClick={() => setRate(rate === 1 ? 2 : rate === 2 ? 0.5 : 1)}
          aria-label={'Vitesse de lecture × ' + rate}
        >
          {String(rate).replace('.', ',')} ×
        </button>
      </div>
      <dialog
        ref={dialog}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.stopPropagation()
        }}
        onClose={() => setPanel(null)}
        aria-label={panel === 'scenarios' ? 'Scénarios de Ronce' : 'Dossier de l’exercice'}
      >
        <button type="button" className="ronce-circle" aria-label="Fermer" onClick={() => setPanel(null)}>
          ✕
        </button>
        <div className="ronce-kicker">Manœuvres impériales</div>
        {panel === 'scenarios' ? (
          <>
            <h2>Et si l’issue changeait ?</h2>
            <p>
              Choisissez les cohortes de Valdrenn et d’Ordan. Les règles terrestres de l’Imperium déterminent le
              verdict et les replis.
            </p>
            {exercises.map((s, i) => (
              <button
                type="button"
                key={s.title}
                className="ronce-option"
                onClick={() => scenario(i)}
                aria-pressed={i === exercise}
              >
                <span>
                  {s.title}
                  <small>{s.note}</small>
                </span>
                <strong>
                  {s.left} / {s.right}
                </strong>
              </button>
            ))}
            <small>
              Chaque socle représente une légion. Ces manœuvres restent sans effet sur la campagne de votre
              Maison.
            </small>
          </>
        ) : panel === 'system' ? (
          <>
            <h2>{sector.name}</h2>
            <p>{sector.message}</p>
            <p>Portes voisines · {sector.adjacent}</p>
            <small>Ces positions appartiennent à l’exercice des trois Maisons.</small>
          </>
        ) : (
          <>
            <h2>{exercises[exercise].title}</h2>
            <p>Les Deux Clefs gagnent Solance. Dans le système de Meros, Valdrenn et Ordan se disputent Ronce.</p>
            <p>
              Valdrenn · {exercises[exercise].left} cohortes au départ
              <br />
              Ordan · {exercises[exercise].right} cohortes au départ
            </p>
            {phase === 4 && (
              <>
                <p>
                  {result.positions.map((p) => (
                    <span className="ronce-end" key={p.id}>
                      {positionSummary(p)}
                    </span>
                  ))}
                </p>
                <p>
                  Titre de Ronce · Ordan
                  <br />
                  Contrôle de Ronce · {result.controller === 'valdrenn' ? 'Valdrenn' : 'Ordan'}
                </p>
              </>
            )}
            <p>
              Choisissez une étape pour la revoir.
              {mode === 'ready' &&
                ' Glissez sur la table pour la faire tourner, écartez deux doigts pour zoomer. Touchez deux fois pour recentrer. Les noms des systèmes ouvrent leur notice.'}
            </p>
            <small>
              Trajectoires et figurines illustrent l’exercice. La campagne et les ordres de votre Maison restent
              inchangés.
            </small>
          </>
        )}
      </dialog>
    </section>
  )
}
