import { atlasSection } from './atlas-routes'
import { characterContext } from './character-routes'

export const destinations = [
  {
    id: 'today',
    label: 'Aujourd’hui',
    short: 'Aujourd’hui',
    href: '/jeu',
    icon: 'M3 11 12 3l9 8 M5 10v11h5v-7h4v7h5V10',
  },
  {
    id: 'person',
    label: 'Mon personnage',
    short: 'Personnage',
    href: '/personnage',
    icon: 'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M4 21a8 8 0 0 1 16 0',
  },
  {
    id: 'house',
    label: 'Ma Maison',
    short: 'Maison',
    href: '/jeu/ma-maison',
    icon: 'M4 3h16v8c0 5-4 8-8 11-4-3-8-6-8-11z',
  },
  {
    id: 'atlas',
    label: 'Atlas',
    short: 'Atlas',
    href: '/atlas',
    icon: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-9 9 0 18 9-9 0-18',
  },
  {
    id: 'court',
    label: 'Vie impériale',
    short: 'Imperium',
    href: '/jeu/vie-imperiale',
    icon: 'M2 8l10-6 10 6z M5 10v8m5-8v8m4-8v8m5-8v8 M2 21h20',
  },
  {
    id: 'books',
    label: 'Bibliothèque impériale',
    short: 'Bibliothèque',
    href: '/bibliotheque',
    icon: 'M12 5Q7 2 2 4v15q5-2 10 1 5-3 10-1V4q-5-2-10 1z M12 5v15',
  },
] as const

export function playerSection(path: string, view: string | null, ownHouse: string, origin?: string | null) {
  if (atlasSection(path, view)) return 'atlas'
  if (characterContext(path, view, origin)) return 'person'
  const [, root, sub, child] = path.split('/')
  if (root === 'jeu') {
    if (!sub) return 'today'
    if (sub === 'recherche') return 'search'
    if (sub === 'oracle') return 'books'
    if (sub === 'politique') {
      if (view === 'lettre') return 'mail'
      if (view === 'hrp') return 'off'
      if (!view || view === 'conseil') return 'house'
      return 'court'
    }
    if (
      ['correspondances', 'metier', 'ma-maison', 'vie-imperiale', 'notifications', 'rencontres'].includes(sub)
    )
      return {
        correspondances: 'mail',
        metier: 'person',
        'ma-maison': 'house',
        'vie-imperiale': 'court',
        notifications: 'updates',
        rencontres: 'court',
      }[sub] ?? 'off'
    if (sub === 'illustrations-militaires') return 'house'
    if (['professions', 'ateliers', 'sante', 'exploration', 'voyages', 'ma-planete', 'patrimoine'].includes(sub)) return 'person'
    if (sub === 'casting') return 'court'
    if (sub === 'lignages') return 'house'
    if (sub === 'comptoirs') return 'house'
    if (
      ['table-de-guerre', 'armees', 'flottilles', 'alliances-militaires', 'chroniques-militaires'].includes(
        sub,
      )
    )
      return 'house'
    if(sub==='intendance' && view==='personnel') return 'person'
    if (['registre', 'intendance', 'pass', 'fiscalite', 'convois'].includes(sub)) return 'house'
    if (['rumeurs', 'encheres'].includes(sub)) return 'court'
    return 'person'
  }
  if (['personnage', 'personnages'].includes(root)) return 'person'
  if (root === 'maisons' && child === 'lignage') return 'books'
  if (root === 'maisons' || root === 'casting') return 'court'
  if (['recrutement', 'fondation'].includes(root)) return 'house'
  if (['institutions', 'gazette', 'actualite'].includes(root)) return 'court'
  if (root === 'carte' || root === 'decouvrir' && sub === 'campagne-de-ronce') return 'house'
  if (root === 'rencontres' || root === 'contact' && view === 'proposer') return 'court'
  if (['atlas', 'regles', 'bibliotheque'].includes(root)) return 'books'
  return 'off'
}
