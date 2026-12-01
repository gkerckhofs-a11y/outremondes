import type { Metadata } from 'next'
import { origin } from './auth'
import { books, catalogue } from './catalogue'
import { publicPeople, publicWorks } from './community'
import { one, pool } from './db'

const sections: Record<string, string> = {
  '': 'Les Complaintes d’Outreciel',
  decouvrir: 'Découvrir l’Imperium',
  maisons: 'Les Maisons de l’Imperium',
  atlas: 'L’Atlas d’Outreciel',
  gazette: 'La Gazette impériale',
  rencontres: 'Les rencontres',
  bibliotheque: 'Grande Bibliothèque impériale',
  regles: 'Les règles du jeu',
  offres: 'Jouer gratuitement',
}
export async function shareMetadata(path: string[]): Promise<Metadata> {
  const [section = '', id, sub] = path
  const privateView = {
    title: 'Les Complaintes d’Outreciel',
    robots: { index: false, follow: false },
  }
  if (!Object.hasOwn(sections, section) && section !== 'personnages') return privateView
  let title = sections[section],
    description =
      'Un jeu de rôle permanent en ligne et en grandeur nature dans les Maisons de l’Imperium d’Outreciel.'
  if (section === 'maisons' && id) {
    const h = await one(
      pool(),
      "SELECT name,motto,description FROM houses WHERE id=$1 AND listed AND state IN ('historique','reconnu','projet','correction','soumis')",
      [id],
    )
    if (!h) return privateView
    title = (sub === 'lignage' ? 'Lignage de la Maison ' : 'Maison ') + h.name
    description = h.motto + ' · ' + h.description
  } else if (section === 'personnages' && id) {
    const p = await one(pool(), publicPeople + ' AND p.id::text=$1', [id])
    if (!p) return privateView
    title = p.nom
    description = p.présentation
  } else if (section === 'atlas' && id) {
    const entity =
      id === 'systemes'
        ? catalogue.systems.find((x) => x.id === sub)
        : catalogue.planets.find((x) => x.id === id) ||
          (await one(
            pool(),
            "SELECT coalesce(nullif(e.name,''),f.name) name FROM fiefs f JOIN world_editions e ON e.fief=f.id WHERE f.id=$1 AND e.status='publié'",
            [id],
          ))
    if (!entity) return privateView
    title = entity.name + ' · Atlas d’Outreciel'
  } else if ((section === 'regles' || section === 'bibliotheque') && id) {
    if (id === 'articles' && sub) {
      const w = await one(pool(), publicWorks + ' AND w.id::text=$1', [sub])
      if (!w) return privateView
      title = w.title
    } else if (id === 'lignages' && sub) return shareMetadata(['maisons', sub, 'lignage'])
    else if (!['mondes', 'articles', 'complaintes', 'lignages'].includes(id)) {
      const b = (await books()).find(
        (b) => b.slug === id && b.category === (section === 'regles' ? 'guide' : 'monde'),
      )
      if (!b) return privateView
      const current = await one(
        pool(),
        "SELECT title FROM canon_editions WHERE slug=$1 AND state='publié'",
        [id],
      )
      title = current?.title || b.title
    }
  }
  if (!title) return privateView
  const url = new URL('/' + path.map(encodeURIComponent).join('/'), origin()).toString()
  return {
    title,
    description: description.slice(0, 220),
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      title,
      description: description.slice(0, 220),
      url,
      images: [new URL('/art/cour.webp', origin()).toString()],
    },
  }
}
