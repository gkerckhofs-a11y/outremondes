'use client'
import { useState } from 'react'
import {
  defaultArms,
  charges,
  shields,
  partitions,
  ordinaries,
  tinctures,
  contrast,
  shieldSvg,
  type Arms,
} from '../lib/armorial'
export function Armorial({ initial }: { initial?: Arms }) {
  const [a, set] = useState(initial || defaultArms)
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(shieldSvg(a))
  const fields: [keyof Arms, string, string[]][] = [
    ['shape', 'Forme de l’écu', Object.keys(shields)],
    ['partition', 'Partition', Object.keys(partitions)],
    ['ordinary', 'Pièce', Object.keys(ordinaries)],
    ['charge', 'Figure', charges],
    ['field', 'Champ', Object.keys(tinctures)],
    ['second', 'Seconde couleur', Object.keys(tinctures)],
    ['metal', 'Couleur de la figure', Object.keys(tinctures)],
  ]
  return (
    <fieldset className="armorial">
      <legend>Composer le blason</legend>
      <div className="armorial-preview">
        <img src={src} width="120" height="134" alt="Aperçu de votre composition héraldique" />
        <a download="blason.svg" href={src}>
          Exporter le blason (SVG)
        </a>
      </div>
      {fields.map(([key, label, values]) => (
        <label key={key}>
          {label}
          <select value={a[key]} onChange={(e) => set({ ...a, [key]: e.target.value })}>
            {values.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      ))}
      <input type="hidden" name="composition" value={JSON.stringify(a)} />
      <p aria-live="polite">
        {contrast(a) < 3
          ? 'Contraste faible. Essayez un métal clair sur un émail sombre.'
          : 'La figure se détache du champ.'}
      </p>
    </fieldset>
  )
}
