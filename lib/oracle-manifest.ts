import { createHash } from 'node:crypto'
import type { Book } from './catalogue'
import { rows, type Db } from './db'
import { endOfSection } from './rulebook'

export const oracleFingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

export function oracleSection(book: Book, heading: string) {
  const index = book.body.findIndex(([kind,text])=>kind==='h' && text===heading)
  if (index<0 || book.body.findLastIndex(([kind,text])=>kind==='h' && text===heading)!==index) return
  const blocks = book.body.slice(index+1,endOfSection(book,index))
  if (!blocks.some(([kind])=>kind==='p')) return
  return { index,blocks,fingerprint:oracleFingerprint([heading,blocks]) }
}

export async function oracleManifest(db: Db) {
  return rows<{slug:string;version:number;heading:string;fingerprint:string}>(db,`
    SELECT m.slug,m.version,m.heading,m.fingerprint
    FROM oracle_book_sections m JOIN canon_editions e USING(slug,version)
    WHERE e.state='publié' AND e.reviewer<>e.author
    ORDER BY m.slug,m.heading
  `)
}
