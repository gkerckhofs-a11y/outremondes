import type { Book } from './catalogue'
import { rows, type Db } from './db'
import { publicRuleEdition } from './rulebook'

export async function publishedBookEditions(db: Db, baseBooks: Book[]) {
  const edits = await rows(db,"SELECT slug,title,body,version,updated_at FROM canon_editions WHERE state='publié'")
  return baseBooks.map(book => {
    const edit = edits.find(e => e.slug===book.slug)
    const edition = edit && (book.category==='guide' ? publicRuleEdition(book,edit.title,edit.body) : edit)
    return edition ? {
      ...book,
      title:edition.title,
      body:edition.body as Book['body'],
      edition:edit.version as number,
      date:new Date(edit.updated_at).toLocaleDateString('fr-BE'),
    } : { ...book, edition:0, date:'01/12/2026' }
  })
}
