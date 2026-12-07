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
    id: 'mail',
    label: 'Correspondances',
    short: 'Missives',
    href: '/jeu/correspondances',
    icon: 'M2 5h20v14H2z M2 6l10 8L22 6',
  },
  {
    id: 'court',
    label: 'Vie impériale',
    short: 'Impérium',
    href: '/jeu/vie-imperiale',
    icon: 'M2 8l10-6 10 6z M5 10v8m5-8v8m4-8v8m5-8v8 M2 21h20',
  },
  {
    id: 'job',
    label: 'Mon métier',
    short: 'Métier',
    href: '/jeu/metier',
    icon: 'M2 7h20v13H2z M8 7V4h8v3 M2 11l10 3 10-3',
  },
  {
    id: 'map',
    label: 'Carte stratégique',
    short: 'Carte',
    href: '/carte',
    icon: 'm2 5 7-2 6 3 7-2v15l-7 2-6-3-7 2z M9 3v15m6-12v15',
  },
  {
    id: 'books',
    label: 'Bibliothèque',
    short: 'Bibliothèque',
    href: '/bibliotheque',
    icon: 'M12 5Q7 2 2 4v15q5-2 10 1 5-3 10-1V4q-5-2-10 1z M12 5v15',
  },
  {
    id: 'events',
    label: 'Rencontres GN',
    short: 'Rencontres',
    href: '/rencontres',
    icon: 'M3 5h18v16H3z M3 10h18 M7 2v6m10-6v6',
  },
] as const

export function playerSection(path: string, view: string | null, ownHouse: string) {
  const [, root, sub, child] = path.split('/')
  if (root === 'jeu') {
    if (!sub) return 'today'
    if (sub === 'recherche') return 'search'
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
        metier: 'job',
        'ma-maison': 'house',
        'vie-imperiale': 'court',
        notifications: 'updates',
        rencontres: 'events',
      }[sub]
    if (['professions', 'ateliers', 'sante', 'exploration', 'illustrations-militaires'].includes(sub))
      return 'job'
    if (
      ['table-de-guerre', 'armees', 'flottilles', 'alliances-militaires', 'chroniques-militaires'].includes(
        sub,
      )
    )
      return 'map'
    if (['registre', 'intendance', 'pass', 'fiscalite', 'convois'].includes(sub)) return 'house'
    if (['rumeurs', 'encheres'].includes(sub)) return 'court'
    return 'person'
  }
  if (root === 'maisons' && sub === ownHouse && (!child || child === 'lignage')) return 'house'
  if (['personnage', 'personnages'].includes(root)) return 'person'
  if (['maisons', 'recrutement', 'fondation'].includes(root)) return 'house'
  if (['institutions', 'gazette', 'actualite'].includes(root)) return 'court'
  if (root === 'carte') return 'map'
  if (root === 'rencontres') return 'events'
  if (['atlas', 'regles', 'bibliotheque'].includes(root)) return 'books'
  return 'off'
}
