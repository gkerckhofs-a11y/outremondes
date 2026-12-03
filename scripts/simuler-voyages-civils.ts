import { catalogue } from '../lib/catalogue'
import { civilQuoteTerms } from '../lib/civil-travel'
import { shortestRoutes, systems } from '../lib/gate-network'
import { defaultCivilTerms } from '../lib/individual-modules'

const systemsByName = new Map(systems.map(({ id, name }) => [name, id]))
const demands: number[] = []
let unreachable = 0
for (const origin of catalogue.planets) {
  for (const destination of catalogue.planets) {
    if (origin.id === destination.id) continue
    const from = systemsByName.get(origin.system)
    const to = systemsByName.get(destination.system)
    const route = from && to ? shortestRoutes(from, to)[0] : undefined
    if (route) demands.push(route.length - 1)
    else unreachable++
  }
}

const total = demands.length + unreachable
const round = (quantity: number) => Number(quantity.toFixed(2))
const barème = Object.entries({
  'Pilote · 1 C/Porte': defaultCivilTerms,
  'Sensibilité · 2 C/Porte': { ...defaultCivilTerms, tarifPorte: 2 },
})
console.log(`${catalogue.planets.length} mondes historiques, ${systems.length} systèmes, ${total} trajets orientés, ${unreachable} sans itinéraire.`)
console.table([...new Set(demands)].sort((a, b) => a - b).map((portes) => ({
  portes,
  demandes: demands.filter((count) => count === portes).length,
  ...civilQuoteTerms(defaultCivilTerms, portes),
})))
console.table(barème.flatMap(([hypothèse, terms]) => [2, 3].map((crédits) => {
  const affordable = demands.filter((portes) => civilQuoteTerms(terms, portes).fare <= crédits)
  const crossings = affordable.reduce((sum, portes) => sum + portes, 0)
  const quotes = affordable.map((portes) => civilQuoteTerms(terms, portes))
  return {
    hypothèse, crédits, trajets: affordable.length, '% accessibles': round(100 * affordable.length / total),
    'C aux Passeurs / 100 demandes': round(100 * quotes.reduce((sum, quote) => sum + quote.fare, 0) / total),
    'passages / 100 demandes': round(100 * crossings / total),
    'minutes par voyage financé': quotes.length ? round(quotes.reduce((sum, quote) => sum + quote.minutes, 0) / quotes.length) : null,
  }
})))
console.log('Hypothèse uniforme, chaque paire a le même poids. Demandes finançables exécutées sans attente ni annulation. Aucun débit de Nacre stratégique.')
