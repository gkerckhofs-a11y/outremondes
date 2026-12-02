import type { Book } from './catalogue'
import { glossary, glossaryUrl, searchForm } from './lecture'
import { jobLinks, skillLinks } from './profession-guide'
import { subjectBook } from './world-library'
import { headingLabel } from './rulebook'

// Titles, then headings, then body text. Link directly to the passage in its published edition.
export function findBookPassages(books: Book[], term: string, context: string) {
  const needle = searchForm(term)
  if (!needle) return []
  const reference = subjectBook(needle)
  return books.flatMap((book) => {
    const url = (book.category === 'guide' ? '/regles/' : '/bibliotheque/') + book.slug
    const titleMatch = searchForm(book.title).includes(needle)
    let index = titleMatch ? -1 : book.body.findIndex(
      ([kind, text]) => kind === 'h' && searchForm(text).includes(needle),
    )
    const headingMatch = index >= 0
    if (!titleMatch && !headingMatch) {
      index = book.body.findIndex(([, text]) => searchForm(text).includes(needle))
    }
    if (index < 0 && !titleMatch) return []
    let section = index
    while (section >= 0 && book.body[section][0] !== 'h') section--
    const path = section >= 0 ? '/p' + section : ''
    return [{
      href: url + path + context + (index > section ? '#p' + index : ''),
      title: book.title,
      detail: section >= 0 ? headingLabel(book.body[section][1]) : undefined,
      priority: book.slug === reference ? -1 : titleMatch ? 0 : headingMatch ? 1 : 2,
    }]
  }).sort((a, b) => a.priority - b.priority)
}

export function findLibraryTools(term: string) {
  const needle = searchForm(term)
  if (!needle) return []
  const hits = [
    ...jobLinks.map((entry) => ({ ...entry, kind: 'Métier', names: [entry.label] })),
    ...skillLinks.map((entry) => ({ ...entry, kind: 'Compétence', names: [entry.label] })),
    ...glossary.map((entry) => ({ label: entry.term, href: glossaryUrl(entry.id), kind: 'Lexique', names: [entry.term, ...entry.aliases] })),
  ]
  return hits.flatMap((entry) => {
    const names = entry.names.map(searchForm)
    const exact = names.includes(needle)
    if (!exact && (needle.length < 2 || !names.some((name) => name.includes(needle)))) return []
    return [{ href: entry.href, title: entry.label, detail: entry.kind, exact }]
  }).sort((a, b) => Number(b.exact) - Number(a.exact) || a.title.localeCompare(b.title, 'fr'))
}

// Callers supply fixed column expressions. The reader's query remains a bound SQL parameter.
export function libraryNameMatches(column: string) {
  const folded = `translate(replace(replace(lower(${column}), 'œ', 'oe'), 'æ', 'ae'), 'àâäçéèêëîïôöùûüÿ’''-', 'aaaceeeeiioouuuy   ')`
  return `strpos(${folded}, $1) > 0`
}
