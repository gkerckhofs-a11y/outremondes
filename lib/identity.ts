import { field, requireThat, type Fields } from './db'

export const genders = { femme: 'Femme', homme: 'Homme', autre: 'Autre' }
export const addresses = {
  masculine: 'Masculine',
  féminine: 'Féminine',
  neutre: 'Descriptive neutre',
}
const rankLabels = {
  LORD: ['Lord', 'Lady', 'Titulaire de la seigneurie'],
  BARON: ['Baron', 'Baronne', 'Titulaire de la baronnie'],
  COMTE: ['Comte', 'Comtesse', 'Titulaire du comté'],
  COMTE_ELECTEUR: ['Comte électeur', 'Comtesse électrice', 'Titulaire du comté électeur'],
  DUC: ['Duc', 'Duchesse', 'Titulaire du duché'],
  EMPEREUR: ['Empereur', 'Impératrice', 'Titulaire du trône impérial'],
  CHEVALIER: ['Chevalier', 'Chevalière', 'Membre de la chevalerie'],
} as const

export function rankLabel(rank: keyof typeof rankLabels, address?: string) {
  const form = address === 'masculine' ? 0 : address === 'féminine' ? 1 : 2
  return rankLabels[rank][form]
}

export function identityChanges(previous: Fields, f: Fields): Fields {
  const delta: Fields = {}
  for (const [key, choices] of Object.entries({
    genre: Object.keys(genders),
    formeAdresse: Object.keys(addresses),
    diffusionIdentité: ['privée', 'publique'],
    diffusionAdresse: ['privée', 'publique'],
  })) {
    if (!(key in f)) continue
    requireThat(!f[key] || choices.includes(f[key]), 'identité_rp', 'Choisissez une option d’identité dans la liste.')
    delta[key] = f[key]
  }
  if ('pronoms' in f) delta.pronoms = field(f, 'pronoms', 50, false)
  const genre = delta.genre ?? previous.genre
  if (genre === 'autre' && 'autodésignation' in f)
    delta.autodésignation = field(f, 'autodésignation', 80, false)
  else if (genre !== 'autre' && previous.autodésignation) delta.autodésignation = ''
  return delta
}
