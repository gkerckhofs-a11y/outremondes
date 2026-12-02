'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  charges,
  readEngraving,
  armsRegister,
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
  cellsFor,
  figurePalette,
  editFigure,
  prepareArrangement,
  type FigureStyle,
  orientations,
  sizes,
  skyPatterns,
  type Arms,
} from '../lib/armorial'
import { counterchanged, distributionChoices, layoutChoices } from '../lib/armorial-layout'
const layerNames = [
  'Figure principale',
  'Figure secondaire',
  'Troisième figure',
  'Quatrième figure',
]
const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
const tones = Object.keys(tinctures)
const sameAsPrimary = 'Même taille que la principale'
const repeatSizes = ['Même taille partout', 'Adapter à chaque emplacement'] as const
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
  const [layer, setLayer] = useState(0)
  const layerTabs = useRef<HTMLDivElement>(null)
  const [family, setFamily] = useState(() => familyOf(a.charge))
  const [query, setQuery] = useState('')
  const searching = Boolean(query.trim())
  const visible = searching ? searchFigures(query) : families[family]
  const st = a.studio
  const cells = cellsFor(a),
    palette = figurePalette(a, cells)
  const indices = [...new Set(cells.map((c) => c.figure))].sort((a, b) => a - b)
  const active = indices.includes(layer) ? layer : indices[0]
  const figure = palette[active],
    current = figure.charge
  const description = layerNames[active].toLocaleLowerCase('fr')
  const selectFigure = (index: number) => {
    setLayer(index)
    setQuery('')
    setFamily(familyOf(palette[index].charge))
  }
  const change = (key: 'shape' | 'ordinary' | 'field' | 'second', val: string) =>
    set((prev) => ({ ...prev, [key]: val }))
  const update = <K extends keyof typeof st>(key: K, val: (typeof st)[K]) =>
    set((prev) => ({ ...prev, studio: { ...prev.studio, [key]: val } }))
  const modify = (patch: Partial<FigureStyle>) => set((prev) => editFigure(prev, active, patch))
  function configure(changes: typeof a) {
    const next = prepareArrangement(changes)
    const nextCells = cellsFor(next)
    if (!nextCells.some((c) => c.figure === active)) {
      const index = nextCells[0].figure
      setLayer(index)
      setQuery('')
      setFamily(familyOf(figurePalette(next, nextCells)[index].charge))
    }
    set(next)
  }
  const [drawings, setDrawings] = useState(initialDrawings)
  const [failedSelection, setFailedSelection] = useState('')
  const [attempt, setAttempt] = useState(0)
  const displayedNames = [...new Set(indices.map((index) => palette[index].charge))]
  const selection = displayedNames.join('|')
  useEffect(() => {
    const missing = selection.split('|').filter((name) => !drawings[name])
    if (!missing.length) return
    const controller = new AbortController()
    async function load(name: string) {
      const response = await fetch(figureUrl(name), { signal: controller.signal })
      if (!response.ok) throw Error('Gravure indisponible')
      return [name, readEngraving(await response.text())] as const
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
  }, [drawings, selection, attempt])
  const source = useMemo(() => {
    if (selection.split('|').some((name) => !drawings[name])) return null
    return svgUrl(composeShield(a, drawings))
  }, [a, selection, drawings])
  return (
    <fieldset className="armorial">
      <legend>Composer le blason</legend>
      <div className="arms-workbench">
        <div className="arms-display">
          <div className="arms-stage">
            {source ? (
              <div className="arms-interactive">
                <img
                  src={source}
                  width="240"
                  height="268"
                  alt="Aperçu de votre composition héraldique"
                />
                {indices.length > 1 && (
                  <svg
                    className="arms-hit"
                    viewBox="0 0 120 134"
                    aria-hidden="true"
                    focusable="false"
                  >
                    {cells.map((c) => (
                      <polygon
                        key={c.label}
                        points={c.polygon.map((p) => p.join(',')).join(' ')}
                        onClick={() => {
                          selectFigure(c.figure)
                          layerTabs.current
                            ?.querySelector<HTMLButtonElement>(`[data-figure="${c.figure}"]`)
                            ?.focus()
                        }}
                      >
                        <title>{`Modifier ${figureLabel(palette[c.figure].charge)} · ${c.label}`}</title>
                      </polygon>
                    ))}
                  </svg>
                )}
              </div>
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
          {indices.length > 1 && (
            <p className="arms-hint">Sélectionnez une zone de l’écu pour modifier sa figure.</p>
          )}
          <p className="arms-caption">
            {new Intl.ListFormat('fr').format(displayedNames.map(figureLabel))}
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
              change={(v) =>
                configure({ ...a, partition: v, studio: { ...st, layout: 'Suivre la partition' } })
              }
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
              options={layoutChoices(a.partition, st.layout)}
              change={(layout) => configure({ ...a, studio: { ...st, layout } })}
            />
            {cells.length > 1 && (
              <Choice
                label="Répartition des motifs"
                value={st.distribution ?? 'Par champ'}
                options={distributionChoices(cells)}
                change={(distribution) => configure({ ...a, studio: { ...st, distribution } })}
              />
            )}
            {cells.length > 1 && indices.length === 1 && (
              <Choice
                label="Taille des motifs répétés"
                value={st.linkedSizes ? repeatSizes[0] : repeatSizes[1]}
                options={repeatSizes}
                change={(choice) => update('linkedSizes', choice === repeatSizes[0])}
              />
            )}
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
        {indices.length > 1 && (
          <div
            ref={layerTabs}
            className="arms-tabs arms-layers"
            role="group"
            aria-label="Figure à modifier"
          >
            {indices.map((index) => {
              const where = cells
                .filter((c) => c.figure === index)
                .map((c) => c.label)
                .join(' / ')
              return (
                <button
                  type="button"
                  key={index}
                  data-figure={index}
                  aria-label={layerNames[index]}
                  aria-description={where}
                  aria-pressed={active === index}
                  onClick={() => selectFigure(index)}
                >
                  <span>{layerNames[index]}</span>
                  <small>{where}</small>
                </button>
              )
            })}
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
        {!searching && family === 'Héritage ducal' && (
          <a href={armsRegister + '#figures'} target="_blank" rel="noreferrer">
            Voir la planche des figures ducales (nouvel onglet)
          </a>
        )}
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
              onClick={() => modify({ charge: v })}
            >
              <img alt="" src={figureUrl(v)} width="64" height="64" loading="lazy" />
              <span>{figureLabel(v)}</span>
            </button>
          ))}
        </div>
        <div className="arms-grid">
          {st.distribution === counterchanged ? (
            <p className="arms-auto-colors">Chaque motif reprend la couleur du champ opposé.</p>
          ) : (
            <Choice
              label={'Couleur de la ' + description}
              value={figure.color}
              options={tones}
              change={(color) => modify({ color })}
            />
          )}
          <Choice
            label={'Orientation de la ' + description}
            value={figure.orientation}
            options={orientations}
            change={(orientation) => modify({ orientation })}
          />
          <Choice
            label={'Taille de la ' + description}
            value={active === 1 && st.linkedSizes ? sameAsPrimary : figure.size}
            options={active === 1 ? [sameAsPrimary, ...sizes] : sizes}
            change={(size) =>
              size === sameAsPrimary ? update('linkedSizes', true) : modify({ size })
            }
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
