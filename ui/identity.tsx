import { addresses, genders } from '../lib/identity'
import { Input, Select } from './shared'

type Sheet = Record<string, string>
export function IdentityFields({ sheet }: { sheet: Sheet }) {
  const visibility: [string, string][] = [
    ['privée', 'Moi et la régie'],
    ['publique', 'Visible en jeu'],
  ]
  return (
    <fieldset>
      <legend>Identité du personnage</legend>
      <Select
        name="genre"
        label="Genre du personnage"
        empty="Non précisé"
        value={sheet.genre}
        items={Object.entries(genders)}
      />
      <Input
        name="autodésignation"
        label="Autodésignation si vous choisissez « Autre » (facultatif)"
        value={sheet.autodésignation}
      />
      <Input name="pronoms" label="Pronoms du personnage (facultatif)" value={sheet.pronoms} />
      <Select
        name="diffusionIdentité"
        label="Visibilité du genre et des pronoms"
        empty={null}
        value={sheet.diffusionIdentité || 'privée'}
        items={visibility}
      />
      <Select
        name="formeAdresse"
        label="Forme d’adresse des titres"
        empty={null}
        value={sheet.formeAdresse || 'neutre'}
        items={Object.entries(addresses)}
      />
      <Select
        name="diffusionAdresse"
        label="Visibilité de la forme d’adresse"
        empty={null}
        value={sheet.diffusionAdresse || 'privée'}
        items={visibility}
      />
      <p>
        Si vous gardez la forme d’adresse privée, les autres personnages voient la désignation
        neutre de votre titre.
      </p>
    </fieldset>
  )
}

export function IdentityDetails({ identity }: { identity: Sheet }) {
  const gender = genders[identity.genre as keyof typeof genders]
  return (
    <>
      {gender && (
        <p>
          Genre du personnage · {(identity.genre === 'autre' && identity.autodésignation) || gender}
        </p>
      )}
      {identity.pronoms && <p>Pronoms · {identity.pronoms}</p>}
    </>
  )
}
