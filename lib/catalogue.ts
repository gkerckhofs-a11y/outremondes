import data from '../data/catalogue.json'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
export const catalogue = data
// La fiche historique et les compétences des Gardes restent consultables.
export const startingJobs = catalogue.jobs.filter(j=>j.id!=='GARDE')
export const skills = new Map(data.skills.map((s) => [s.id, s]))
export type Book = {
  slug: string
  category: 'guide' | 'monde'
  title: string
  body: [string, string][]
}
let cached: Promise<Book[]> | undefined
export async function books(): Promise<Book[]> {
  const catalogueBooks = await (cached ??= (async () => {
    const dir = join(process.cwd(), 'data', 'books')
    const names = (await readdir(dir)).filter((n) =>
      /^(?:monde-(?:[1-9]|10|11)|regles-(?:i|ii|iii|iv|v|vi|vii))\.json$/.test(n),
    )
    const list: Book[] = await Promise.all(
      names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8'))),
    )
    const order = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii']
    return list.sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        (a.category === 'guide'
          ? order.indexOf(a.slug.slice(7)) - order.indexOf(b.slug.slice(7))
          : Number(a.slug.slice(6)) - Number(b.slug.slice(6))),
    )
  })())
  return catalogueBooks.filter(book=> (book.slug!=='monde-10'||process.env.OUTRECIEL_V51_EDITORIAL==='1') && (book.slug!=='monde-11'||process.env.OUTRECIEL_COMPTOIRS_V60==='1'&&process.env.OUTRECIEL_COMPTOIRS_EDITORIAL==='1'))
}
