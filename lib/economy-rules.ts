export const materials = ['V', 'A', 'N'] as const
export const resources = ['C', ...materials] as const
export type Resource = typeof resources[number]
export type Material = typeof materials[number]
export const names = { C: 'Crédits', V: 'Vivres', A: 'Alliages', N: 'Nacre noire' } as const
export const profiles = {
  Agricole: { C: 4, V: 6, A: 0, N: 0 },
  Industriel: { C: 4, V: 0, A: 4, N: 0 },
  'Minier rare': { C: 4, V: 0, A: 0, N: 4 },
  Mixte: { C: 4, V: 2, A: 1, N: 0 },
  'Stratégique stérile': { C: 0, V: 0, A: 0, N: 0 },
} as const
export type Profile = keyof typeof profiles
export const standardCapacity = { V: 20, A: 20, N: 10 }
export const warehouseExtra = 10
export const relief = { unitPrice: 3, limit: 2 }
export const projectCosts = { 'chantier naval': { C: 5, A: 4 }, escadre: { C: 3, A: 3 }, réparer: { C: 2, A: 1 }, entrepôt: { C: 3, A: 2 }, légion: { C: 2, A: 2 }, fortification: { C: 4, A: 3 }, établissement: { C: 3, A: 2 } } as const
export function yieldLabel(profile: Profile) {
  return resources.filter(r => profiles[profile][r] > 0).map(r => profiles[profile][r] + ' ' + r).join(' · ') || 'Aucune production'
}

export const localFreight = { capacity: 8, cost: 1 } as const
