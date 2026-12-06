'use client'

import { usePathname } from 'next/navigation'

const publicLinks = [
  ['/decouvrir', 'Découvrir'], ['/bibliotheque', 'Bibliothèque'], ['/maisons', 'Maisons'],
  ['/institutions', 'Impérium'], ['/atlas', 'Atlas'], ['/carte', 'Carte stratégique'], ['/rencontres', 'Rencontres'],
]
const gameLinks = [
  ['/jeu', 'Aujourd’hui'], ['/personnage', 'Mon personnage'], ['/jeu/ma-maison', 'Ma Maison'],
  ['/jeu/politique', 'Vie politique'], ['/jeu/notifications', 'Notifications'],
]

export function CourtLinks({ game = false }: { game?: boolean }) {
  const path = usePathname() || '/'
  return (game ? gameLinks : publicLinks).map(([href, label]) => {
    const current = path === href || (href !== '/jeu' && path.startsWith(href + '/')) ||
      (href === '/bibliotheque' && (path === '/regles' || path.startsWith('/regles/'))) ||
      (href === '/personnage' && path === '/jeu/personnage') ||
      (href === '/jeu/ma-maison' && path === '/jeu/intendance')
    return <a key={href} href={href} aria-current={current ? (path === href ? 'page' : 'location') : undefined}>{label}</a>
  })
}
