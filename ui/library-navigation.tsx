import type { ReactNode } from 'react'

type Entry = { href: string; label: string; current?: boolean }
export function LibraryShelf({
  children,
  entries,
  title = 'Sommaire',
}: {
  children: ReactNode
  entries: Entry[]
  title?: string
}) {
  const links = (
    <nav aria-label={title}>
      <ul>
        {entries.map((e) => (
          <li key={e.href}>
            <a aria-current={e.current ? 'page' : undefined} href={e.href}>
              {e.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
  return (
    <div className="library-layout">
      <aside className="library-index">
        <div className="index-desktop">
          <h2>{title}</h2>
          {links}
        </div>
        <details className="index-mobile">
          <summary>{title}</summary>
          {links}
        </details>
      </aside>
      <div className="library-content">{children}</div>
    </div>
  )
}
const collectionNames = [
  ['mondes', 'Livres du Monde'],
  ['lignages', 'Lignages de l’Imperium'],
  ['articles', 'Articles du Monde'],
  ['complaintes', 'Complaintes'],
] as const
export function collectionEntries(current = '', search = '') {
  const suffix = search ? '?q=' + encodeURIComponent(search) : ''
  return [
    {
      href: '/bibliotheque' + suffix,
      label: 'Toutes les collections',
      current: !current,
    },
    ...collectionNames.map(([key, label]) => ({
      href: '/bibliotheque/' + key + suffix,
      label,
      current: current === key,
    })),
    { href: '/regles', label: 'Règles du jeu', current: current === 'regles' },
    { href: '/bibliotheque/contribuer', label: 'Contribuer' },
  ]
}
