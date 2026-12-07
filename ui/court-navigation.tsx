'use client'

import { usePathname } from 'next/navigation'

const publicLinks = [
  ['/', 'Découvrir'], ['/bibliotheque', 'Bibliothèque'], ['/maisons', 'Maisons'],
  ['/institutions', 'Impérium'], ['/atlas', 'Atlas'], ['/carte', 'Carte stratégique'], ['/rencontres', 'Rencontres'],
]
export function CourtLinks() {
  const path = usePathname() || '/'
  return publicLinks.map(([href, label]) => {
    const current = path === href || (href !== '/' && path.startsWith(href + '/')) ||
      (href === '/bibliotheque' && (path === '/regles' || path.startsWith('/regles/')))
    return <a key={href} href={href} aria-current={current ? (path === href ? 'page' : 'location') : undefined}>{label}</a>
  })
}
