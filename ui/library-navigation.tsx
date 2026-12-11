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
  publicReader = false,
}: {
  publicReader?: boolean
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
      {!publicReader && <a href="/bibliotheque/wiki">Encyclopédie des compétences</a>}
      {!publicReader && current?.category !== 'guide' && <a href={armsRegister}>Armorial illustré</a>}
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
export function LibraryShelf({
  children,
  entries,
  title = 'Sommaire',
  bookNavigation,
  sectionTitle = 'Dans cet ouvrage',
  reading = false,
  catalogue = false,
}: {
  children: ReactNode
  entries: ShelfEntry[]
  title?: string
  reading?: boolean
  catalogue?: boolean
  sectionTitle?: string
  bookNavigation?: ReactNode
}) {
  const links = (
    <>
      {!reading && bookNavigation}
      {bookNavigation && <h3>{sectionTitle}</h3>}
      <nav aria-label={title}>
        <ul>
          {entries.map((e) => (
            <li key={e.href}>
              {e.children?.length ? (
                <details
                  className="chapter-menu"
                  open={e.current || e.children.some((s) => s.current)}
                >
                  <summary>{e.label}</summary>
                  <ul>
                    <li>
                      <a href={e.href} aria-current={e.current ? 'page' : undefined}>
                        Lire le chapitre
                      </a>
                    </li>
                    {e.children.map((s) => (
                      <li key={s.href}>
                        <a href={s.href} aria-current={s.current ? 'page' : undefined}>
                          {s.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <a aria-current={e.current ? 'page' : undefined} href={e.href}>
                  {e.label}
                </a>
              )}
            </li>
          ))}
        </ul>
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
    <div className={'library-layout' + (reading ? ' library-reader' : '') + (catalogue ? ' library-catalogue' : '')}>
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
  ['articles', 'Articles du Monde'],
  ['complaintes', 'Complaintes'],
] as const
export function collectionEntries(current = '', search = '', publicReader = false) {
  const suffix = search ? '?q=' + encodeURIComponent(search) : ''
  if(publicReader)return [
    { href:'/bibliotheque/mondes'+suffix, label:'Livres du Monde', current:current==='mondes' },
    { href:'/regles', label:'Règles du jeu', current:current==='regles' },
    { href:'/regles/metiers', label:'Métiers de l’Imperium' },
    { href:'/regles/competences', label:'Compétences' },
    { href:'/regles/numeros', label:'Index des règles' },
    { href:'/regles/lexique', label:'Lexique de l’Imperium' },
  ]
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
    { href: '/bibliotheque/wiki' + suffix, label: 'Encyclopédie des compétences', current: current === 'wiki' },
    { href: '/regles', label: 'Règles du jeu', current: current === 'regles' },
    { href: armsRegister, label: 'Armorial illustré' },
    { href: '/regles/lexique', label: 'Lexique de l’Imperium' },
    { href: '/bibliotheque/contribuer', label: 'Contribuer' },
  ]
}
