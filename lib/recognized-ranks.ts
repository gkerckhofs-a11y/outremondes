import { catalogue } from './catalogue'
import { rankLabel } from './identity'

const ranks = ['LORD','BARON','COMTE','COMTE_ELECTEUR','DUC'] as const

export function recognizedHouseTitle(house: string, act: string | null, rank?: string | null, address?: string) {
  const recorded = ranks.find(value => rank === value)
  if (recorded) return rankLabel(recorded,address)
  if (catalogue.houses.some(h => h.id===house)) return rankLabel('DUC',address)
  // The foundation's recognition act grants Lord or Lady. Other untitled acts give no exact rank.
  if (act==='reconnaissance') return rankLabel('LORD',address)
  return 'Chef de Maison'
}
