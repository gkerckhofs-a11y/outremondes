import { createHash } from 'node:crypto'
import { plainRule } from './lecture'
import register from '../data/regles-complements.json'
import worldRevisions from '../data/versions-monde.json'
import { worldHeadingLevel } from './world-library'
import revisions from '../data/versions-regles.json'
import type { Book } from './catalogue'

export const privateReference =
  /outre[\s\p{Pd}]*terre|\bh[\s.\p{Pd}]*r[\s.\p{Pd}]*p\b|\bhors[\s\p{Pd}]+(?:(?:du|de)\s+)?(?:jeu|r[oô]le(?:[\s\p{Pd}]*play)?|personnage)\b/iu
const fingerprints: Record<string, Record<string, number>> = revisions
export function publicRuleEdition(base: Book, title: string, body: Book['body']) {
  return publicEdition(base, title, body, fingerprints)
}
export function publicBookEdition(base: Book, title: string, body: Book['body']) {
  if (base.category === 'guide') return publicRuleEdition(base, title, body)
  return publicEdition(base, title, body, worldRevisions)
}
function publicEdition(base: Book, title: string, body: Book['body'], versions: Record<string, Record<string, number>>) {
  const known = versions[base.slug] || {}
  const updated = body.map(([kind, text]): [string, string] => {
    const index = known[createHash('sha256').update(text).digest('hex')]
    return index === undefined ? [kind, text] : [kind, base.body[index][1]]
  })
  if (base.category === 'guide' && (privateReference.test(title) || updated.some(([, p]) => privateReference.test(p)))) return null
  return { title, body: updated }
}
const subheads: Record<string, string[]> = register.intertitres
export const ruleHeading = (title: string) => /^Règle (\d+)\. (.+)$/u.exec(title)
export const chapterHeading = (title: string) => /^(\d+(?: bis)?)\. (.+)$/u.exec(title)
export function headingLabel(title: string) {
  const chapter = chapterHeading(title)
  return chapter ? `Chapitre ${chapter[1]} — ${chapter[2]}` : title
}
export function endOfSection(book: Book, start: number) {
  if (book.slug === 'monde-8' && start === 0 && book.body[0][1].startsWith('Première partie —')) return book.body.length
  const heading = book.body[start][1],
    level = book.category === 'monde' ? worldHeadingLevel(book.slug, heading) : undefined,
    rule = ruleHeading(heading),
    isChapter = book.category === 'guide' && chapterHeading(heading)
  for (let i = start + 1; i < book.body.length; i++) {
    const [kind, t] = book.body[i]
    if (kind !== 'h') continue
    if (level && worldHeadingLevel(book.slug, t) > level) continue
    if (isChapter && !chapterHeading(t) && t !== 'Titres et usages dans l’Imperium d’Outreciel')
      continue
    if (rule && subheads[rule[1]]?.includes(t)) continue
    return i
  }
  return book.body.length
}
export type Rule = {
  number: number
  summary?: string
  title: string
  body: Book['body']
  source?: { slug: string; index: number; title: string }
}
export function orderedRules(books: Book[]): Rule[] {
  const rules = new Map<number, Rule>(
    register.complements.map((r) => [r.number, { ...r, body: r.body.map((t) => ['p', t]) }]),
  )
  for (const book of books.filter((b) => b.category === 'guide')) {
    book.body.forEach(([kind, t], index) => {
      const heading = kind === 'h' && ruleHeading(t)
      if (!heading) return
      const number = Number(heading[1])
      if (rules.has(number)) return
      rules.set(number, {
        number,
        title: heading[2],
        body: book.body.slice(index + 1, endOfSection(book, index)),
        source: { slug: book.slug, index, title: book.title },
      })
    })
  }
  return [...rules.values()].sort((a, b) => a.number - b.number)
}

export function currentRules(reference: Book[], published: Book[]): Rule[] {
  const baseline = new Map(orderedRules(reference).map((rule) => [rule.number, rule]))
  const effective = new Map(orderedRules(published).map((rule) => [rule.number, rule]))
  for (const [number, rule] of effective) if (!baseline.has(number)) baseline.set(number, rule)
  return [...baseline.values()]
    .map((original) => {
      const current = effective.get(original.number) ?? original
      const reviewed =
        current.title === original.title &&
        JSON.stringify(current.body) === JSON.stringify(original.body)
      return { ...current, summary: reviewed ? plainRule[current.number] : undefined }
    })
    .sort((a, b) => a.number - b.number)
}
