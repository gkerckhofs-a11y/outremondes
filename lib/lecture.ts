import chapters from '../data/introductions-regles.json'
import plainRules from '../data/regles-en-clair.json'
import terms from '../data/lexique-imperial.json'

export const chapterOpenings: Record<string, Record<string, string>> = chapters
export const plainRule: Record<string, string> = plainRules
export type Term = (typeof terms)[number]
export const glossary = terms.toSorted((a, b) => a.term.localeCompare(b.term, 'fr'))
export const termsById = new Map(glossary.map((t) => [t.id, t]))
const normal = (s: string) => s.toLocaleLowerCase('fr').replaceAll("'", '’').normalize('NFC')
export const searchForm = (s: string) =>
  normal(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('œ', 'oe')
    .replace(/[’\p{Pd}]/gu, ' ')
    .trim()
const aliases = new Map<string, Term>()
for (const term of glossary)
  for (const name of [term.term, ...term.aliases]) aliases.set(normal(name), term)
const resources: Record<string, { id: string; one: string; many: string }> = {
  C: { id: 'credit', one: 'crédit', many: 'crédits' },
  V: { id: 'vivres', one: 'unité de vivres', many: 'unités de vivres' },
  A: { id: 'alliages', one: 'unité d’alliages', many: 'unités d’alliages' },
  N: { id: 'nacre', one: 'unité de Nacre', many: 'unités de Nacre' },
}
const searchable = glossary.map((term) => ({
  term,
  names: [term.term, ...term.aliases].map(searchForm),
  text: searchForm(term.short + ' ' + term.definition),
}))
export function findTerms(query: string) {
  const needle = searchForm(query)
  if (!needle) return glossary
  if (needle.length === 1 && resources[needle.toUpperCase()])
    return [termsById.get(resources[needle.toUpperCase()].id)!]
  const ranked = searchable.map((t) => ({
    term: t.term,
    rank: t.names.includes(needle)
      ? 0
      : t.names.some((n) => n.startsWith(needle))
        ? 1
        : t.names.some((n) => n.includes(needle))
          ? 2
          : t.text.includes(needle)
            ? 3
            : 4,
  }))
  return ranked
    .filter((t) => t.rank < 4)
    .sort((a, b) => a.rank - b.rank)
    .map((t) => t.term)
}
export const glossaryUrl = (id: string, back = '') =>
  '/regles/lexique/' + encodeURIComponent(id) + (back ? '?retour=' + encodeURIComponent(back) : '')
export function readingReturn(raw = '') {
  return /^\/regles(?:\/(?:regles-(?:i|ii|iii|iv|v|vi|vii)(?:\/p\d{1,4})?|numeros(?:\/(?:[1-9]\d?|10\d|11[0-4]))?|(?:metiers|competences)(?:\/[a-z][a-z-]+)?))?(?:#(?:p\d{1,4}|en-clair|texte|role|scene|depart|complement|exemple))?$/.test(
    raw,
  )
    ? raw
    : undefined
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('’', "[’']")
const names = [...aliases.keys()]
  .sort((a, b) => b.length - a.length)
  .map(escape)
  .join('|')
const matcher = new RegExp(
  '(?<![\\p{L}\\p{N}_])(?:' +
    '(?<reference>règles?\\s+\\d{1,3}(?:(?:\\s*,\\s*|\\s+(?:et|ou|à)\\s+)\\d{1,3})*)|' +
    '(?<quantity>\\d+(?:[,.]\\d+)?)\\s+(?<code>[CAVN])|(?<word>' +
    names +
    '))(?![\\p{L}\\p{N}_])',
  'giu',
)
export type Token = { text: string; term?: string; note?: string; rule?: number }
const plainDefinition =
  /^\s*(?:[(=:]|(?:est|sont|désigne(?:nt)?|mesure(?:nt)?|représente(?:nt)?|regroupe(?:nt)?|dure(?:nt)?|signifie(?:nt)?)\b)/iu
function starSystem(text: string, start: number, end: number) {
  if (
    /^\s+(?:de (?:jeu|combat|comptage|points|protection|résolution)|conventionnel|politique|économique|utilise|proposé)/iu.test(
      text.slice(end),
    )
  )
    return false
  return (
    /(?:même|deux|autre|neuf|chaque|du|un|son|ce|des|les|entre|par|dans le|depuis le|au|nouveaux|certains)\s+$/iu.test(
      text.slice(0, start),
    ) || /^\s+(?:de [A-ZÉÀ]|stellaire|voisin|relié|adjacent)/u.test(text.slice(end))
  )
}
// This reader is local to one server render. Opening a chapter directly starts a fresh vocabulary.
export function makeReader() {
  const explained = new Set<string>(),
    linked = new Set<string>()
  function read(text: string, inline = true): Token[] {
    const parts: Token[] = []
    let end = 0,
      notes = 0
    for (const match of text.matchAll(matcher)) {
      const i = match.index!,
        word = match[0],
        after = i + word.length,
        groups = match.groups!
      const tail = text.slice(after)
      if (groups.reference) {
        let refAt = 0
        parts.push({ text: text.slice(end, i) })
        for (const n of word.matchAll(/\d+/g)) {
          const number = Number(n[0]),
            before = word.slice(refAt, n.index)
          if (refAt && before) parts.push({ text: before })
          const label = (refAt ? '' : before) + n[0]
          parts.push(plainRule[number] ? { text: label, rule: number } : { text: label })
          refAt = n.index! + n[0].length
        }
      } else if (groups.quantity) {
        const unit = resources[groups.code]
        if (!unit) continue
        const singular = Number(groups.quantity.replace(',', '.')) <= 1
        const expanded = groups.quantity + ' ' + (singular ? unit.one : unit.many)
        parts.push(
          { text: text.slice(end, i) },
          linked.has(unit.id) ? { text: expanded } : { text: expanded, term: unit.id },
        )
        linked.add(unit.id)
      } else {
        const term = aliases.get(normal(word))!
        if (linked.has(term.id)) continue
        if (term.id === 'systeme' && /^systèmes?$/iu.test(word) && !starSystem(text, i, after))
          continue
        // A lowercase "maison" in an everyday expression or an illustration is not a faction.
        if (term.id === 'maison' && /^maisons?$/u.test(word)) continue
        const note =
          inline && !explained.has(term.id) && notes < 2 && !plainDefinition.test(tail)
            ? term.short
            : undefined
        parts.push({ text: text.slice(end, i) }, { text: word, term: term.id, note })
        if (note) {
          notes++
          explained.add(term.id)
        }
        if (plainDefinition.test(tail)) explained.add(term.id)
        linked.add(term.id)
      }
      end = after
    }
    parts.push({ text: text.slice(end) })
    return parts.filter((p) => p.text)
  }
  return {
    read,
    newSection() {
      linked.clear()
    },
    newChapter() {
      explained.clear()
      linked.clear()
    },
  }
}
