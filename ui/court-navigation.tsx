'use client'

import { portalLinks } from '../lib/portal-access'
import { usePathname } from 'next/navigation'

const publicLinks = [
  ['/', 'Accueil'], ['/bibliotheque', 'Bibliothèque'], ['/maisons', 'Maisons'],
  ['/institutions', 'Imperium'], ['/atlas', 'Atlas'], ['/carte', 'Carte stratégique'], ['/rencontres', 'Rencontres'],
]
export function CourtLinks({signedIn=false,mobile=false}:{signedIn?:boolean;mobile?:boolean}) {
  const path = usePathname() || '/'
  const links = signedIn ? publicLinks : mobile ? [...portalLinks, ['/connexion', 'Se connecter'] as const] : portalLinks
  return links.map(([href, label]) => {
    const current = path === href || (href !== '/' && path.startsWith(href + '/')) ||
      (!signedIn && href === '/premiers-pas' && path === '/decouvrir') ||
      (href === '/bibliotheque' && (path === '/regles' || path.startsWith('/regles/'))) ||
      (href === '/bibliotheque/mondes' && /^\/bibliotheque\/monde-[1-9](?:\/|$)/.test(path))
    return <a key={href} href={href} aria-current={current ? (path === href ? 'page' : 'location') : undefined}>{label}</a>
  })
}
