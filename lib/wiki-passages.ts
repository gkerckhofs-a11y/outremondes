import passages from '../data/wiki-passages.json'
import { books, type Book } from './catalogue'
import { one, requireThat, type Db } from './db'
import { wikiSections } from './wiki'

export const wikiPassages = passages.map(p => ({
  ...p, section: wikiSections.find(s => s.id === p.skill)!,
}))
type Passage = typeof wikiPassages[number]
export function locatePassage(book: Book, p: Passage) {
  if (book.slug !== p.book) return -1
  const heading = book.body.findIndex(([k,t]) => k === 'h' && t === p.heading)
  if (heading < 0) return -1
  const i = heading + p.offset
  return book.body[i]?.[0] === 'p' && book.body[i][1] === p.original ? i : -1
}
export async function activePassage(db: Db, p: Passage) {
  const base = (await books()).find(b => b.slug === p.book)!
  const edited = await one(db, "SELECT body,title FROM canon_editions WHERE slug=$1 AND state='publié'", [p.book])
  const book = edited ? { ...base, title: String(edited.title), body: edited.body as Book['body'] } : base
  const index = locatePassage(book, p)
  return index < 0 ? null : { title: book.title, index }
}
export async function checkPassage(db: Db, p: Passage) {
  requireThat(await activePassage(db, p), 'source_modifiée', 'Le passage de référence a changé. Consultez la nouvelle édition du livre.')
}
