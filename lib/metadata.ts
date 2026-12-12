import { gallery, societies } from './court'
import portal from '../data/portail-public.json'
import { termsById } from './lecture'
import { chartedWorlds } from './atlas'
import type { Metadata } from 'next'
import { origin } from './auth'
import { jobLinks, skillLinks } from './profession-guide'
import { chapterHeading, headingLabel, orderedRules, publicRuleEdition } from './rulebook'
import { books, catalogue } from './catalogue'
import { publicPeople, publicWorks } from './community'
import { one, pool } from './db'

const sections: Record<string, string> = {
  '': 'Les Complaintes d’Outreciel',
  decouvrir: 'Découvrir Outreciel',
  'premiers-pas': 'Premiers pas dans Outreciel',
  'lettre-intention': portal.letter.title,
  maisons: 'Les Maisons de l’Imperium',
  atlas: 'L’Atlas d’Outreciel',
  contact: 'Contacter l’organisation',
  carte: 'Carte stratégique de l’Imperium',
  institutions: 'Imperium',
  gazette: 'La Gazette impériale',
  rencontres: 'Les rencontres',
  bibliotheque: 'Grande Bibliothèque impériale',
  regles: 'Les règles du jeu',
  offres: 'Jouer gratuitement', abonnements: 'Les abonnements', actualite: 'Le crépuscule de la Concorde',
}
export async function shareMetadata(path: string[]): Promise<Metadata> {
  const [section = '', id, sub] = path
  const privateView = {
    title: 'Les Complaintes d’Outreciel',
    robots: { index: false, follow: false },
  }
  if (!Object.hasOwn(sections, section) && section !== 'personnages') return privateView
  let socialImage=section==='carte'?'/art/atlas-ciel.webp':gallery
  let title = sections[section],
    description =
      'Dans l’Imperium, vos alliances se nouent au fil des rencontres et se poursuivent par missives dans le Nexus.'
  if (!section) {
    description = portal.description
    socialImage = portal.hero.image
  }
  if (section === 'premiers-pas') {
    if (id) return privateView
    description = 'Comprendre Outreciel en quelques minutes : univers, Aura, rencontres, Nexus, création de Maison et jeu de stratégie. Inscription gratuite, dès 18 ans.'
    socialImage = '/art/v53/portail/appel-aventure.webp'
  }
  if (section === 'lettre-intention') description = portal.letter.subtitle
  if (section === 'carte' && !id) description = 'Carte officielle des systèmes, des possessions des Maisons et des territoires disputés d’Outreciel.'
  if(section==='carte' && id==='manoeuvres'){
    title='Manœuvres des trois Maisons'
    description='Une simulation de la Table de guerre. Suivez les légions et les flottilles de Valdrenn, Ordan et Sereïm avant et après la manœuvre.'
  }
  if (section === 'institutions' && id) {
    if (sub || !Object.hasOwn(societies, id)) return privateView
    title = societies[id].name
    description = societies[id].motto
  } else if (section === 'maisons' && id) {
    const h = await one(
      pool(),
      "SELECT name,motto,description FROM houses WHERE id=$1 AND listed AND state IN ('historique','reconnu','projet','correction','soumis')",
      [id],
    )
    if (!h) return privateView
    title = (sub === 'lignage' ? 'Lignage de la Maison ' : 'Maison ') + h.name
    const original = catalogue.houses.find(house => house.id === id)
    if (original) socialImage = '/art/' + id + '.png'
    description = [h.motto, original && h.description === original.description ? original.history : h.description].filter(Boolean).join(' · ')
  } else if (section === 'personnages' && id) {
    const p = await one(pool(), publicPeople + ' AND p.id::text=$1', [id])
    if (!p) return privateView
    title = p.nom
    description = p.présentation
  } else if (section === 'atlas' && id === 'reseau' && !sub) {
    title = 'Le réseau des Portes du Ciel'
  } else if (section === 'atlas' && id) {
    const entity =
      id === 'systemes'
        ? catalogue.systems.find((x) => x.id === sub)
        : (await chartedWorlds(pool(), id))[0]
    if (!entity) return privateView
    title = entity.name + ' · Atlas d’Outreciel'
    if('sheet' in entity) { socialImage=entity.sheet.landscape; description=entity.record.geography || entity.sheet.resources }
  } else if (section === 'bibliotheque' && id === 'armorial') {
    if (path.length > 3 || (sub && sub !== 'atelier')) return privateView
    title = sub ? 'L’atelier du blason' : 'L’Armorial de l’Imperium'
  } else if (section === 'regles' && id === 'lexique') {
    const term = sub && termsById.get(sub)
    if (sub && !term) return privateView
    title = term ? term.term + ' · Lexique de l’Imperium' : 'Lexique de l’Imperium'
    if (term) description = term.definition
  } else if (section === 'regles' && (id === 'metiers' || id === 'competences')) {
    const links = id === 'metiers' ? jobLinks : skillLinks
    const entry = links.find((e) => e.href === '/regles/' + id + '/' + sub)
    if (sub && !entry) return privateView
    title =
      entry?.label ||
      (id === 'metiers' ? 'Les métiers de l’Imperium' : 'Les compétences de l’Imperium')
  } else if (section === 'regles' && id === 'numeros') {
    const rule = sub && orderedRules(await books()).find((r) => String(r.number) === sub)
    if (sub && !rule) return privateView
    title = rule ? `Règle ${rule.number} · ${rule.title}` : 'Les règles dans l’ordre'
  } else if ((section === 'regles' || section === 'bibliotheque') && id) {
    if (id === 'articles' && sub) {
      const w = await one(pool(), publicWorks + ' AND w.id::text=$1', [sub])
      if (!w) return privateView
      title = w.title
    } else if (id === 'lignages' && sub) return shareMetadata(['maisons', sub, 'lignage'])
    else if (id === 'lignages') title = 'Lignages de l’Imperium'
    else if (id === 'mondes') title = 'Les Livres du Monde'
    else if (!['mondes', 'articles', 'complaintes', 'lignages'].includes(id)) {
      const b = (await books()).find(
        (b) => b.slug === id && b.category === (section === 'regles' ? 'guide' : 'monde'),
      )
      if (!b) return privateView
      const current = await one(
        pool(),
        "SELECT title,body FROM canon_editions WHERE slug=$1 AND state='publié'",
        [id],
      )
      const edited =
        current &&
        (b.category === 'guide' ? publicRuleEdition(b, current.title, current.body) : current)
      title = edited?.title || b.title
      if (section === 'regles' && sub && /^p\d+$/.test(sub)) {
        const part = (edited?.body || b.body)[Number(sub.slice(1))]
        if (part?.[0] === 'h' && chapterHeading(part[1]))
          title = headingLabel(part[1]) + ' · ' + title
      }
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
      images: [new URL(socialImage,origin()).toString()],
    },
  }
}
