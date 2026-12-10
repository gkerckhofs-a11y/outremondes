'use client'
import { useState } from 'react'
import type { Choice, OrbitalOrderSheet } from '../lib/orbital-order'

export type OrbitalPick = {
  field: 'cible' | 'repli1' | 'repli2'
  kind: 'orbite' | 'planète'
  choices: Choice[]
}
export type OrbitalSelection = { cible: string; repli1: string; repli2: string }

export function OrbitalOrder({
  sheet,
  back,
  selection,
  onSelect,
  onPick,
  onCancel,
}: {
  sheet: OrbitalOrderSheet
  back: string
  selection?: OrbitalSelection
  onSelect?: (selection: OrbitalSelection) => void
  onPick?: (pick: OrbitalPick) => void
  onCancel?: () => void
}) {
  const [action, setAction] = useState(
    sheet.options.some((o) => o.action === sheet.initial.action)
      ? sheet.initial.action
      : sheet.options[0].action,
  )
  const [local, setLocal] = useState<OrbitalSelection>({
    cible: sheet.initial.target ?? '',
    repli1: sheet.initial.retreats?.[0] ?? '',
    repli2: sheet.initial.retreats?.[1] ?? '',
  })
  const [detach, setDetach] = useState(sheet.initial.detach ?? [])
  const values = selection ?? local,
    set = onSelect ?? setLocal
  const current = sheet.options.find((o) => o.action === action)!
  const fields: Record<string, string | number> = {
    retour: back,
    operation: sheet.operation ?? 'ordre',
    groupe: sheet.army,
    cycle: sheet.cycle,
    version: sheet.revision,
    ordre: action,
  }
  function choose(
    field: OrbitalPick['field'],
    kind: OrbitalPick['kind'],
    choices: Choice[],
    label: string,
    required = false,
  ) {
    return (
      <div>
        <label>
          {label}
          <select
            name={field}
            required={required}
            value={
              choices.some((x) => x.id === values[field]) ? values[field] : ''
            }
            onChange={(e) => {
              onCancel?.()
              set({
                ...values,
                [field]: e.target.value,
                ...(field === 'repli1' ? { repli2: '' } : {}),
              })
            }}
          >
            <option value="">Choisir</option>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        {onPick && choices.length > 0 && (
          <button
            type="button"
            className="btn quiet"
            onClick={() => onPick({ field, kind, choices })}
          >
            {label} sur la carte
          </button>
        )}
      </div>
    )
  }
  const boarding = sheet.operation === 'embarquer'
  const crossing =
    !boarding &&
    (['attaquer', 'naviguer', 'soutenir', 'transporter'].includes(action) ||
      (action === 'réorganiser' && detach.length > 0))
  return (
    <form className="form" action="/action/orbite" method="post">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {sheet.draft && <p>Brouillon personnel enregistré.</p>}
      <label>
        {boarding ? 'Ordre d’embarquement' : 'Ordre de la flottille'}
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value)
            onCancel?.()
            set({ ...values, cible: '' })
          }}
        >
          {sheet.options.map((o) => (
            <option key={o.action} value={o.action}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {current.kind &&
        choose('cible', current.kind, current.targets, 'Destination', true)}
      {current.groups.length > 0 && (
        <label>
          {boarding
            ? 'Flottille convenue'
            : action === 'transporter'
              ? 'Légion à embarquer'
              : 'Flottille soutenue'}
          <select
            key={action}
            name={boarding ? 'flottille' : 'principal'}
            required
            defaultValue={
              sheet.initial.action === action
                ? boarding
                  ? sheet.initial.carrier
                  : sheet.initial.principal
                : ''
            }
          >
            <option value="">Choisir</option>
            {current.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {action === 'soutenir' && (
        <label>
          Opération soutenue
          <select name="camp" defaultValue={sheet.initial.side ?? 'défense'}>
            <option>attaque</option>
            <option>défense</option>
          </select>
        </label>
      )}
      {action === 'réorganiser' && (
        <fieldset>
          <legend>Escadres à transférer</legend>
          {sheet.units.map((id, i) => (
            <label key={id}>
              <input
                name={'escadre_' + id}
                type="checkbox"
                value="oui"
                checked={detach.includes(id)}
                onChange={(e) =>
                  setDetach(
                    e.target.checked
                      ? [...detach, id]
                      : detach.filter((unit) => unit !== id),
                  )
                }
              />
              Escadre {i + 1}
            </label>
          ))}
          <small>
            Pour accueillir des escadres, ne cochez aucune case.
            Les deux flottilles doivent donner des ordres concordants.
          </small>
        </fieldset>
      )}
      {action === 'transporter' && (
        <p>
          Capacité maximale · {sheet.units.length} {sheet.units.length===1?'cohorte':'cohortes'}. La légion doit
          confirmer la même destination et la même flottille.
        </p>
      )}
      {sheet.depots.length > 0 && (
        <label>
          Dépôt de vivres
          <select name="depot" defaultValue={sheet.initial.depot ?? ''}>
            <option value="">Dépôt habituel</option>
            {sheet.depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {sheet.retreats.length > 0 &&
        choose(
          'repli1',
          boarding ? 'planète' : 'orbite',
          sheet.retreats,
          'Premier repli',
        )}
      {values.repli1 &&
        choose(
          'repli2',
          boarding ? 'planète' : 'orbite',
          sheet.retreats.filter((x) => x.id !== values.repli1),
          'Second repli',
        )}
      <label>
        Priorité budgétaire
        <input
          name="priorite"
          defaultValue={sheet.priority}
          type="number"
          min={1}
          max={999}
          required
        />
      </label>
      <p>
        {boarding
          ? 'L’embarquement demande un ordre concordant de la flottille et un passage autorisé.'
          : crossing
            ? 'Si le trajet est exécuté, prévoir 1 C de mobilisation et 3 C de passage. Les Passeurs fournissent 1 N.'
            : action === 'bloquer'
              ? 'Mobilisation · 1 C.'
              : 'Aucun coût de mouvement.'}
        {crossing &&
          ' ' +
            (sheet.passage
              ? 'Une autorisation de passage est enregistrée.'
              : 'Aucune autorisation de passage n’est enregistrée.')}
      </p>
      <button className="btn quiet" name="brouillon" value="oui">
        Enregistrer le brouillon
      </button>
      <button className="btn">
        {sheet.revision ? 'Remplacer l’ordre scellé' : 'Sceller cet ordre'}
      </button>
    </form>
  )
}
