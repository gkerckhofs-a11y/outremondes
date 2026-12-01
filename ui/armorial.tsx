'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  charges,
  engravingPath,
  families,
  familyOf,
  figureLabel,
  figureUrl,
  searchFigures,
  type Drawings,
} from '../lib/figures'
import {
  studioArms,
  shields,
  partitions,
  ordinaries,
  tinctures,
  contrast,
  composeShield,
  layouts,
  orientations,
  sizes,
  skyPatterns,
  type Arms,
} from '../lib/armorial'
const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
const tones = Object.keys(tinctures)
function Choice<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: T
  options: readonly T[]
  change: (v: T) => void
}) {
  return (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value as T)}>
        {options.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
}
export function Armorial({
  initial,
  initialDrawings,
}: {
  initial: Arms
  initialDrawings: Drawings
}) {
  const [a, set] = useState(() => studioArms(initial))
  const [layer, setLayer] = useState<'principale' | 'secondaire'>('principale')
  const [family, setFamily] = useState(() => familyOf(a.charge))
  const [query, setQuery] = useState('')
  const searching = Boolean(query.trim())
  const visible = searching ? searchFigures(query) : families[family]
  const st = a.studio,
    secondary = layer === 'secondaire' && st.layout !== 'Au centre'
  const current = secondary ? st.companion : a.charge
  const change = (
    key: 'shape' | 'partition' | 'ordinary' | 'field' | 'second' | 'metal' | 'charge',
    val: string,
  ) => set((prev) => ({ ...prev, [key]: val }))
  const update = <K extends keyof typeof st>(key: K, val: (typeof st)[K]) =>
    set((prev) => ({ ...prev, studio: { ...prev.studio, [key]: val } }))
  const [drawings, setDrawings] = useState(initialDrawings)
  const [failedSelection, setFailedSelection] = useState('')
  const [attempt, setAttempt] = useState(0)
  const companion = st.layout === 'Au centre' ? '' : st.companion
  const selection = [a.charge, companion].join('|')
  useEffect(() => {
    const missing = [...new Set([a.charge, companion])].filter((name) => name && !drawings[name])
    if (!missing.length) return
    const controller = new AbortController()
    async function load(name: string) {
      const response = await fetch(figureUrl(name), { signal: controller.signal })
      if (!response.ok) throw Error('Gravure indisponible')
      return [name, engravingPath(await response.text())] as const
    }
    Promise.all(missing.map(load))
      .then((entries) => {
        if (!controller.signal.aborted)
          setDrawings((old) => ({ ...old, ...Object.fromEntries(entries) }))
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedSelection(selection)
      })
    return () => controller.abort()
  }, [a.charge, companion, drawings, selection, attempt])
  const source = useMemo(() => {
    if (!drawings[a.charge] || (companion && !drawings[companion])) return null
    return svgUrl(composeShield(a, drawings))
  }, [a, companion, drawings])
  return (
    <fieldset className="armorial">
      <legend>Composer le blason</legend>
      <div className="arms-workbench">
        <div className="arms-display">
          <div className="arms-stage">
            {source ? (
              <img
                src={source}
                width="240"
                height="268"
                alt="Aperçu de votre composition héraldique"
              />
            ) : failedSelection === selection ? (
              <div role="alert">
                <p>La gravure n’a pas pu être chargée.</p>
                <button
                  type="button"
                  onClick={() => {
                    setFailedSelection('')
                    setAttempt((n) => n + 1)
                  }}
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <span role="status">Chargement de la gravure…</span>
            )}
          </div>
          <p className="arms-caption">
            {figureLabel(a.charge)}
            {st.layout !== 'Au centre' && ' et ' + figureLabel(st.companion)}
          </p>
          {source && (
            <a download="blason.svg" href={source}>
              Exporter le blason (SVG)
            </a>
          )}
        </div>
        <div className="arms-controls">
          <div className="arms-grid">
            <Choice
              label="Forme de l’écu"
              value={a.shape}
              options={Object.keys(shields)}
              change={(v) => change('shape', v)}
            />
            <Choice
              label="Partition"
              value={a.partition}
              options={Object.keys(partitions)}
              change={(v) => change('partition', v)}
            />
            <Choice
              label="Champ"
              value={a.field}
              options={tones}
              change={(v) => change('field', v)}
            />
            {a.partition !== 'Uni' && (
              <Choice
                label="Seconde couleur"
                value={a.second}
                options={tones}
                change={(v) => change('second', v)}
              />
            )}
            <Choice
              label="Pièce"
              value={a.ordinary}
              options={Object.keys(ordinaries)}
              change={(v) => change('ordinary', v)}
            />
            {a.ordinary !== 'Aucune' && (
              <Choice
                label="Couleur de la pièce"
                value={st.ordinaryColor}
                options={tones}
                change={(v) => update('ordinaryColor', v)}
              />
            )}
            <Choice
              label="Disposition des figures"
              value={st.layout}
              options={layouts}
              change={(v) => {
                update('layout', v)
                if (v === 'Au centre') {
                  setQuery('')
                  setLayer('principale')
                  setFamily(familyOf(a.charge))
                }
              }}
            />
            <Choice
              label="Fond céleste"
              value={st.sky}
              options={skyPatterns}
              change={(v) => update('sky', v)}
            />
          </div>
        </div>
      </div>
      <fieldset className="arms-catalog">
        <legend>Figures héraldiques</legend>
        {st.layout !== 'Au centre' && (
          <div className="arms-tabs" role="group" aria-label="Figure à modifier">
            {(['principale', 'secondaire'] as const).map((l) => (
              <button
                type="button"
                aria-pressed={layer === l}
                key={l}
                onClick={() => {
                  setQuery('')
                  setLayer(l)
                  setFamily(familyOf(l === 'principale' ? a.charge : st.companion))
                }}
              >
                Figure {l}
              </button>
            ))}
          </div>
        )}
        <label className="arms-search">
          Rechercher parmi les {charges.length} figures
          <input
            type="search"
            value={query}
            placeholder="Nom ou famille"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault()
            }}
          />
        </label>
        <div className="arms-tabs" role="group" aria-label="Familles de figures">
          {Object.keys(families).map((k) => (
            <button
              type="button"
              aria-pressed={!searching && family === k}
              key={k}
              onClick={() => {
                setQuery('')
                setFamily(k)
              }}
            >
              {k}
            </button>
          ))}
        </div>
        {searching && (
          <p className="arms-results" role="status">
            {visible.length === 0
              ? 'Aucune figure trouvée.'
              : `${visible.length} figure${visible.length > 1 ? 's' : ''} trouvée${visible.length > 1 ? 's' : ''}.`}{' '}
            <button type="button" onClick={() => setQuery('')}>
              Effacer la recherche
            </button>
          </p>
        )}
        <div
          className="arms-tiles"
          role="group"
          aria-label={searching ? 'Résultats de la recherche' : 'Catalogue · ' + family}
        >
          {visible.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === current}
              onClick={() => (secondary ? update('companion', v) : change('charge', v))}
            >
              <img alt="" src={figureUrl(v)} width="64" height="64" loading="lazy" />
              <span>{figureLabel(v)}</span>
            </button>
          ))}
        </div>
        <div className="arms-grid">
          <Choice
            label={
              secondary ? 'Couleur de la figure secondaire' : 'Couleur de la figure principale'
            }
            value={secondary ? st.companionColor : a.metal}
            options={tones}
            change={(v) => (secondary ? update('companionColor', v) : change('metal', v))}
          />
          <Choice
            label="Orientation de la figure principale"
            value={st.orientation}
            options={orientations}
            change={(v) => update('orientation', v)}
          />
          <Choice
            label="Taille des figures"
            value={st.size}
            options={sizes}
            change={(v) => update('size', v)}
          />
        </div>
      </fieldset>
      <input type="hidden" name="composition" value={JSON.stringify(a)} />
      <p className="arms-check" role="status">
        {contrast(a) < 3
          ? 'Contraste faible. Essayez un métal clair sur un émail sombre.'
          : 'Les couleurs des figures se détachent du champ.'}
      </p>
    </fieldset>
  )
}
