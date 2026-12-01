import ceremonies from '../data/illustrations-ceremonies.json'
import military from '../data/illustrations-combats.json'
import otherReadings from '../data/lectures-croisees.json'
import type { Book } from './catalogue'
import { entryUrl, jobLinks, jobNotes, skillLinks } from './profession-guide'
import { headingLabel, ruleHeading, type Rule } from './rulebook'

export type ReadingKey = string | number
export type Reading = {
  group: 'monde' | 'regles' | 'fiches'
  label: string
  source?: string
  href: string
}
export type ReadingIndex = Map<ReadingKey, Reading[]>

export function readingKey(passage: ReadingKey): ReadingKey {
  const rule = typeof passage === 'string' && ruleHeading(passage)
  return rule ? Number(rule[1]) : passage
}

export const readingTopics = [
  ...otherReadings,
  ...ceremonies.map((scene) => [...scene.passages, ...scene.lectures]),
  ...military.map((scene) => scene.passages),
].map((topic) => topic.map(readingKey))
const needed = new Set(readingTopics.flat())

export function relatedReadings(books: Book[], rules: Rule[]): ReadingIndex {
  const pages = new Map<ReadingKey, Reading>()
  for (const book of books) {
    const world = book.category === 'monde'
    const ambiguous = new Set<string>()
    book.body.forEach(([kind, heading], index) => {
      const key = book.slug + '/' + heading
      if (kind !== 'h' || !needed.has(key)) return
      if (pages.has(key)) ambiguous.add(key)
      pages.set(key, {
        group: world ? 'monde' : 'regles',
        label: world ? heading : headingLabel(heading),
        source: book.title,
        href: (world ? '/bibliotheque/' : '/regles/') + book.slug + '/p' + index,
      })
    })
    for (const key of ambiguous) pages.delete(key)
  }
  for (const rule of rules)
    pages.set(rule.number, {
      group: 'regles',
      label: 'Règle ' + rule.number + ' · ' + rule.title,
      href: '/regles/numeros/' + rule.number,
    })
  for (const [source, entries] of [
    ['Métier', jobLinks],
    ['Compétence', skillLinks],
  ] as const)
    for (const entry of entries) pages.set(entry.href, { ...entry, group: 'fiches', source })

  const related: ReadingIndex = new Map()
  for (const topic of readingTopics) {
    for (const key of topic) {
      const here = pages.get(key)
      if (!here) continue
      const links = related.get(key) ?? []
      for (const destination of topic) {
        const page = pages.get(destination)
        if (!page || page === here || (here.group === 'fiches' && page.group === 'fiches')) continue
        if (!links.includes(page)) links.push(page)
      }
      related.set(key, links)
    }
  }
  for (const [id, [heading]] of Object.entries(jobNotes)) {
    const links = related.get(entryUrl('metiers', id))
    if (!links) continue
    const key = 'regles-iii/' + heading
    const merged = new Set([...(related.get(key) ?? []), ...links])
    const current = pages.get(key)
    if (current) merged.delete(current)
    related.set(key, [...merged])
  }
  return related
}
