'use client'
import { useState } from 'react'
import {
  defaultArms,
  studioArms,
  families,
  shields,
  partitions,
  ordinaries,
  tinctures,
  contrast,
  shieldSvg,
  figureThumbnail,
  layouts,
  orientations,
  sizes,
  skyPatterns,
  type Arms,
} from '../lib/armorial'
const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
const tones = Object.keys(tinctures)
const thumb = new Map<string, string>()
function figureUrl(name: string) {
  if (!thumb.has(name)) thumb.set(name, svgUrl(figureThumbnail(name)))
  return thumb.get(name)!
}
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
export function Armorial({ initial }: { initial?: Arms }) {
  const [a, set] = useState(() => studioArms(initial || defaultArms))
  const [layer, setLayer] = useState<'principale' | 'secondaire'>('principale')
  const whichFamily = (name: string) =>
    Object.keys(families).find((k) => families[k].includes(name))!
  const [family, setFamily] = useState(() => whichFamily(a.charge))
  const st = a.studio,
    secondary = layer === 'secondaire' && st.layout !== 'Au centre'
  const current = secondary ? st.companion : a.charge
  const change = (
    key: 'shape' | 'partition' | 'ordinary' | 'field' | 'second' | 'metal' | 'charge',
    val: string,
  ) => set((prev) => ({ ...prev, [key]: val }))
  const update = <K extends keyof typeof st>(key: K, val: (typeof st)[K]) =>
    set((prev) => ({ ...prev, studio: { ...prev.studio, [key]: val } }))
  const source = svgUrl(shieldSvg(a))
  return (
    <fieldset className="armorial">
      <legend>Composer le blason</legend>
      <div className="arms-workbench">
        <div className="arms-display">
          <div className="arms-stage">
            <img
              src={source}
              width="240"
              height="268"
              alt="Aperçu de votre composition héraldique"
            />
          </div>
          <p className="arms-caption">
            {a.charge}
            {st.layout !== 'Au centre' && ' et ' + st.companion}
          </p>
          <a download="blason.svg" href={source}>
            Exporter le blason (SVG)
          </a>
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
                  setLayer('principale')
                  setFamily(whichFamily(a.charge))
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
                  setLayer(l)
                  setFamily(whichFamily(l === 'principale' ? a.charge : st.companion))
                }}
              >
                Figure {l}
              </button>
            ))}
          </div>
        )}
        <div className="arms-tabs" role="group" aria-label="Familles de figures">
          {Object.keys(families).map((k) => (
            <button type="button" aria-pressed={family === k} key={k} onClick={() => setFamily(k)}>
              {k}
            </button>
          ))}
        </div>
        <div className="arms-tiles" role="group" aria-label={'Catalogue · ' + family}>
          {families[family].map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === current}
              onClick={() => (secondary ? update('companion', v) : change('charge', v))}
            >
              <img alt="" src={figureUrl(v)} width="64" height="64" />
              <span>{v}</span>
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
