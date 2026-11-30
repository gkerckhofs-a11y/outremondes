'use client'
import { useState } from 'react'
import { basisNames as labels, situationNames } from '../lib/nobility-labels'
type Option = { id: string; name: string }
type Current = {
  situation?: string | null
  lineage?: string | null
  basis?: string | null
  family_link?: string | null
  provenance?: string
  consent?: boolean
  visibility?: string
  revision?: number
}
export function LineageFields({
  current,
  home,
  options,
  links,
}: {
  current: Current | null
  home: Option
  options: Option[]
  links: (Option & { basis: string })[]
}) {
  const [situation, setSituation] = useState(current?.situation || 'RETINUE')
  const [basis, setBasis] = useState(current?.basis || 'ADMISSION')
  const homeLine = situation === 'LINEAGE'
  const currentLine = homeLine
    ? home.id
    : current?.lineage === home.id
      ? ''
      : current?.lineage || ''
  return (
    <fieldset>
      <legend>Situation dans la Maison</legend>
      <input type="hidden" name="déclarationRevision" value={current?.revision || 0} />
      <label>
        Situation déclarée
        <select name="situation" value={situation} onChange={(e) => setSituation(e.target.value)}>
          {Object.entries(situationNames).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p>Chaque membre reconnu de la Maison dispose d’une voix au Conseil.</p>
      {situation !== 'RETINUE' && (
        <>
          {homeLine ? (
            <p>Lignage demandé · {home.name}</p>
          ) : (
            <label>
              Lignage extérieur
              <select key={situation} name="lignage" defaultValue={currentLine} required>
                <option value="">Choisir le lignage d’origine</option>
                {options
                  .filter((x) => x.id !== home.id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Fondement de la demande
            <select name="fondement" value={basis} onChange={(e) => setBasis(e.target.value)}>
              {Object.entries(labels).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {basis !== 'ADMISSION' && (
            <label>
              Lien familial attesté
              <select key={basis} name="parenté" defaultValue={current?.family_link || ''} required>
                <option value="">Choisir le lien reconnu</option>
                {links
                  .filter((x) => x.basis === basis)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Provenance RP et référence à examiner
            <textarea
              name="provenance"
              maxLength={1500}
              defaultValue={current?.provenance || ''}
              required
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              name="consentement"
              value="oui"
              defaultChecked={current?.consent || false}
              required
            />
            Je consens à présenter cette demande à l’autorité de ce lignage.
          </label>
          <label className="check">
            <input
              type="checkbox"
              name="visibilité"
              value="PUBLIC"
              defaultChecked={current?.visibility === 'PUBLIC'}
            />
            Si ma fiche est publique, afficher le motif « noblesse de lignage » une fois reconnu.
          </label>
        </>
      )}
      <p>
        <a href="/regles/regles-ii#noblesse">Lire les règles de noblesse</a> ·{' '}
        <a href="/bibliotheque/monde-9">Consulter le Cérémonial</a>
      </p>
    </fieldset>
  )
}
