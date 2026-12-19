'use client'
import { useEffect, useState, type ReactNode } from 'react'
export function PrintCard({ children }: { children: ReactNode }) {
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={(e) => {
          const slip = e.currentTarget.nextElementSibling!.cloneNode(true) as HTMLElement
          slip.id = 'only-card'
          document.body.append(slip)
          window.addEventListener('afterprint', () => slip.remove(), { once: true })
          window.print()
        }}
      >
        {'Imprimer cette carte'}
      </button>
      {children}
    </>
  )
}
export type Bureau = [string, string]
export type Group = [string, Bureau[]]
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
export function Directory({ groups, current }: { groups: Group[]; current: string }) {
  const [term, search] = useState(''),
    [domain, choose] = useState('')
  useEffect(() => {
    if (!current && location.hash) {
      const route = groups.flatMap((g) => g[1]).find((b) => b[0].endsWith(location.hash))
      if (route) location.replace(route[0])
    }
  }, [current, groups])
  const filtered = groups.flatMap(([label, links]) => {
    if (domain && label !== domain) return []
    const visible = links.filter(([path, name]) => fold(label + ' ' + name + ' ' + path).includes(fold(term)))
    return visible.length
      ? [
          <section key={label}>
            <h3>{label}</h3>
            {visible.map(([href, name]) => (
              <a key={href} href={href}>
                {name}
              </a>
            ))}
          </section>,
        ]
      : []
  })
  const directory = (
    <div className="rg-index">
      <div className="rg-search">
        <input
          type="search"
          aria-label="Rechercher un outil"
          placeholder="Rechercher un outil, un métier, un registre…"
          value={term}
          onChange={(e) => {
            search(e.target.value)
            choose('')
          }}
        />
        <select
          aria-label="Filtrer par domaine"
          value={domain}
          onChange={(e) => {
            choose(e.target.value)
            search('')
          }}
        >
          <option value="">Tous les domaines</option>
          {groups.map(([label]) => (
            <option key={label}>{label}</option>
          ))}
        </select>
      </div>
      <div className="rg-groups">
        {filtered.length ? (
          filtered
        ) : (
          <p>
            Aucun outil trouvé. <button onClick={() => search('')}>Effacer la recherche</button>
          </p>
        )}
      </div>
    </div>
  )
  if (!current) return directory
  const title =
    groups.flatMap((g) => g[1]).find((b) => b[0] === '/regie/' + current)?.[1] ||
    (
      {
        campagne: 'Campagne',
        joueurs: 'Joueurs',
        maisons: 'Maisons',
        technique: 'Accès',
        support: 'Assistance',
        archives: 'Archives',
      } as Record<string, string>
    )[current]
  return (
    <nav className="wrap rg-bar" aria-label="Navigation de la Régie">
      <a href="/regie">← Régie</a>
      <span>{title}</span>
      <details>
        <summary>Changer de bureau</summary>
        {directory}
      </details>
    </nav>
  )
}
