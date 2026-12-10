import catalogue from '../data/catalogue.json'

// Proper names in the Atlas use the elided form in French, including Halys.
export const ofPlace = (name: string) =>
  (/^(?:[aàâäeéèêëiîïoôöuûüyœæ]|Halys$)/iu.test(name) ? 'd’' : 'de ') + name

export const systems = catalogue.systems
export const systemById = new Map(systems.map((system) => [system.id, system]))
const systemByName = new Map(systems.map((system) => [system.name, system]))
export const gateId = (a: string, b: string) => [a, b].sort().join('|')

// A published correspondence can be read from either end. Keep one edge per pair.
const pairs = new Map<string, { key: string; a: string; b: string }>()
for (const system of systems) {
  for (const name of system.links) {
    const other = systemByName.get(name)
    if (!other || other.id === system.id) continue
    const key = gateId(system.name, other.name)
    if (!pairs.has(key)) {
      const [a, b] = [system, other].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      pairs.set(key, { key, a: a.id, b: b.id })
    }
  }
}
export const gates = [...pairs.values()]
export const neighbours = new Map(systems.map((s) => [s.id, [] as string[]]))
for (const { a, b } of gates) {
  neighbours.get(a)!.push(b)
  neighbours.get(b)!.push(a)
}
for (const ids of neighbours.values()) {
  ids.sort((a, b) => systemById.get(a)!.name.localeCompare(systemById.get(b)!.name, 'fr'))
}

export function shortestRoutes(from: string, to: string): string[][] {
  if (!systemById.has(from) || !systemById.has(to)) return []
  const distance = new Map([[to, 0]])
  const queue = [to]
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]
    for (const next of neighbours.get(here)!) {
      if (distance.has(next)) continue
      distance.set(next, distance.get(here)! + 1)
      queue.push(next)
    }
  }
  if (!distance.has(from)) return []
  function paths(here: string): string[][] {
    if (here === to) return [[to]]
    return neighbours
      .get(here)!
      .filter((next) => distance.get(next) === distance.get(here)! - 1)
      .flatMap((next) => paths(next).map((suffix) => [here, ...suffix]))
  }
  return paths(from)
}

export function networkUrl(from = '', to = '') {
  const query = new URLSearchParams()
  if (systemById.has(from)) query.set('depart', from)
  if (systemById.has(to)) query.set('arrivee', to)
  return '/atlas/reseau' + (query.size ? '?' + query.toString() : '')
}
