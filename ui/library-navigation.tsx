import type { ReactNode } from 'react'
import { MobileLibraryIndex } from './mobile-library-index'
import { armsRegister } from '../lib/figures'
import { jobLinks, skillLinks } from '../lib/profession-guide'
import type { Book } from '../lib/catalogue'

export type ShelfEntry = { href: string; label: string; current?: boolean; children?: ShelfEntry[] }
type BookLink = Pick<Book, 'slug' | 'category' | 'title'>
const bookHref = (b: BookLink) => (b.category === 'guide' ? '/regles/' : '/bibliotheque/') + b.slug

export function BookNavigation({
  books,
  current,
  showSheets = true,
  readingPath,
}: {
  books: BookLink[]
  current?: BookLink
  readingPath?: string
  showSheets?: boolean
}) {
  const shelf = books.filter((b) => b.category === current?.category)
  const position = shelf.findIndex((b) => b.slug === current?.slug)
  return (
    <nav className="book-switcher" aria-label="Changer de livre">
      <h3>Changer de livre</h3>
      <a href="/bibliotheque/wiki">Wiki par compétence</a>
      {current?.category !== 'guide' && <a href={armsRegister}>Armorial illustré</a>}
      <a href="/regles/numeros">Index des règles par numéro</a>
      <a
        href={'/regles/lexique' + (readingPath ? '?retour=' + encodeURIComponent(readingPath) : '')}
      >
        Lexique de l’Imperium
      </a>
      {showSheets &&
        current?.slug === 'regles-iii' &&
        [
          { label: 'Fiches métiers', links: jobLinks },
          { label: 'Fiches compétences', links: skillLinks },
        ].map(({ label, links }) => (
          <details key={label}>
            <summary>{label}</summary>
            <ul>
              {links.map((e) => (
                <li key={e.href}>
                  <a href={e.href}>{e.label}</a>
                </li>
              ))}
            </ul>
          </details>
        ))}
      {current && (
        <div className="book-step">
          {shelf[position - 1] && (
            <a rel="prev" href={bookHref(shelf[position - 1])} title={shelf[position - 1].title}>
              ← Précédent
            </a>
          )}
          {shelf[position + 1] && (
            <a rel="next" href={bookHref(shelf[position + 1])} title={shelf[position + 1].title}>
              Suivant →
            </a>
          )}
        </div>
      )}
      {(['monde', 'guide'] as const).map((category) => (
        <details key={category}>
          <summary>{category === 'monde' ? 'Livres du Monde' : 'Livres des Règles'}</summary>
          <ul>
            {books
              .filter((b) => b.category === category)
              .map((b) => (
                <li key={b.slug}>
                  <a
                    href={bookHref(b)}
                    aria-current={current?.slug === b.slug ? 'page' : undefined}
                  >
                    {b.title}
                  </a>
                </li>
              ))}
          </ul>
        </details>
      ))}
    </nav>
  )
}
function ShelfLinks({ entries }: { entries: ShelfEntry[] }) {
  function containsCurrent(entry: ShelfEntry): boolean {
    return !!entry.current || !!entry.children?.some(containsCurrent)
  }
  return (
    <ul>
      {entries.map((entry) => (
        <li key={entry.href}>
          {entry.children?.length ? (
            <details className="chapter-menu" open={containsCurrent(entry)}>
              <summary>{entry.label}</summary>
              <ShelfLinks entries={[{ href: entry.href, label: 'Lire le chapitre', current: entry.current }, ...entry.children]} />
            </details>
          ) : (
            <a href={entry.href} aria-current={entry.current ? 'page' : undefined}>
              {entry.label}
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}
export function LibraryShelf({
  children,
  entries,
  title = 'Sommaire',
  bookNavigation,
  sectionTitle = 'Dans cet ouvrage',
  reading = false,
}: {
  children: ReactNode
  entries: ShelfEntry[]
  title?: string
  reading?: boolean
  sectionTitle?: string
  bookNavigation?: ReactNode
}) {
  const links = (
    <>
      {!reading && bookNavigation}
      {bookNavigation && <h3>{sectionTitle}</h3>}
      <nav aria-label={title}>
        <ShelfLinks entries={entries} />
      </nav>
      {reading && bookNavigation && (
        <details className="reader-tools">
          <summary>Changer de livre et consulter les index</summary>
          {bookNavigation}
        </details>
      )}
    </>
  )
  return (
    <div className={reading ? 'library-layout library-reader' : 'library-layout'}>
      <aside className="library-index">
        <div className="index-desktop">
          <h2>{title}</h2>
          {links}
        </div>
        <MobileLibraryIndex title={title}>
          {links}
        </MobileLibraryIndex>
      </aside>
      <div className="library-content">{children}</div>
    </div>
  )
}
const collectionNames = [
  ['mondes', 'Livres du Monde'],
  ['lignages', 'Lignages de l’Imperium'],
  ['articles', 'Chroniques et articles'],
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
    { href: '/bibliotheque/wiki' + suffix, label: 'Wiki par compétence', current: current === 'wiki' },
    { href: '/regles', label: 'Règles du jeu', current: current === 'regles' },
    { href: armsRegister, label: 'Armorial illustré' },
    { href: '/atlas', label: 'Atlas interactif' },
    { href: '/regles/lexique', label: 'Lexique de l’Imperium' },
    { href: '/bibliotheque/contribuer', label: 'Contribuer' },
  ]
}
