import type { TitledWorld } from './economy-ledger'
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
// The cycle opener and the Council's forecast use the same published fief receipts.
export function fiefIncome(world:TitledWorld) {
  if (!world.controller || (world.opening && world.opening!=='ouvert') || !world.dated ||
      !world.profile || !Object.hasOwn(profiles,world.profile)) return null
  const base=profiles[world.profile as Profile], occupied=world.controller!==world.holder
  const gross=occupied && base.C>0 ? 2 : base.C
  const admin=!occupied && !world.reference && gross>0 ? 1 : 0
  const taxable=!occupied && gross>0 && !world.reserved_for
  return {base,occupied,gross,admin,taxable}
}
export const standardCapacity = { V: 20, A: 20, N: 10 }
export const warehouseExtra = 10
export const relief = { unitPrice: 3, limit: 2 }
export const projectCosts = { 'chantier naval': { C: 5, A: 4 }, escadre: { C: 3, A: 3 }, réparer: { C: 2, A: 1 }, entrepôt: { C: 3, A: 2 }, légion: { C: 2, A: 2 }, fortification: { C: 4, A: 3 }, établissement: { C: 3, A: 2 } } as const
export function yieldLabel(profile: Profile) {
  return resources.filter(r => profiles[profile][r] > 0).map(r => profiles[profile][r] + ' ' + r).join(' · ') || 'Aucune production'
}

export const localFreight = { capacity: 8, cost: 1 } as const
