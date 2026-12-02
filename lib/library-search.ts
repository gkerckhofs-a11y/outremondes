import type { Book } from './catalogue'
import { searchForm } from './lecture'
import { headingLabel } from './rulebook'

// Titles, then headings, then body text. Link directly to the passage in its published edition.
export function findBookPassages(books: Book[], term: string, context: string) {
  const needle = searchForm(term)
  if (!needle) return []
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
      priority: titleMatch ? 0 : headingMatch ? 1 : 2,
    }]
  }).sort((a, b) => a.priority - b.priority)
}
