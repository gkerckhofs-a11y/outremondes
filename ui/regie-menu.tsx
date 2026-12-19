'use client'
import { useState, useRef, useEffect } from 'react'

export type Section = { name: string; links: [string, string, string?][] }
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

export function Offices({ sections }: { sections: Section[] }) {
  const [term, set] = useState('')
  const words = normalize(term).split(/\s+/)
  const results = sections
    .map(({ name, links }) => ({
      name,
      links: links.filter(([label, , keywords]) => {
        const index = normalize([name, label, keywords].join(' '))
        return words.every((w) => index.includes(w))
      }),
    }))
    .filter((s) => s.links.length)
  const input = useRef<HTMLInputElement>(null)
  return (
    <section className="ri-tools" aria-label="Bureaux de la Régie">
      <div className="ri-search">
        <label htmlFor="ri-find">Les bureaux</label>
        <div>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            id="ri-find"
            aria-label="Rechercher un outil"
            ref={input}
            type="search"
            autoComplete="off"
            placeholder="Rechercher un outil…"
            value={term}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results.length === 1 && results[0].links.length === 1)
                location.assign(results[0].links[0][1])
            }}
          />
        </div>
      </div>
      <div role="status">
        {!results.length && (
          <>
            Aucun outil trouvé.{' '}
            <button
              onClick={() => {
                set('')
                input.current?.focus()
              }}
            >
              Effacer la recherche
            </button>
          </>
        )}
      </div>
      <nav className="ri-directory" aria-label="Domaines de gestion">
        {results.map((s) => (
          <section key={s.name}>
            <h3>{s.name}</h3>
            {s.links.map(([label, href]) => (
              <a aria-label={label} href={href} key={href}>
                {label}
              </a>
            ))}
          </section>
        ))}
      </nav>
    </section>
  )
}

export function Switcher({ sections }: { sections: Section[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        type="button"
        onClick={() => {
          dialog.current?.showModal()
          dialog.current?.querySelector('input')?.focus()
        }}
      >
        Tous les bureaux
      </button>
      <dialog className="ri-dialog" ref={dialog} aria-label="Changer de bureau">
        <form method="dialog">
          <button>Fermer ×</button>
        </form>
        <Offices sections={sections} />
      </dialog>
    </>
  )
}

// Preserve links from notifications written before the dashboard was split into sections.
export function OldSection() {
  useEffect(() => {
    const anchors: Record<string, string> = {
      fiches: 'joueurs',
      comptes: 'joueurs',
      fondations: 'maisons',
      fiefs: 'maisons',
      familles: 'maisons',
      'campagne-v54': 'campagne',
      mandats: 'technique',
      actes: 'archives',
      journal: 'archives',
      aide: 'support',
    }
    const key = location.hash.slice(1)
    if (Object.hasOwn(anchors, key)) {
      const url = new URL(location.href)
      url.searchParams.set('vue', anchors[key])
      location.replace(url)
    }
  }, [])
  return null
}

export function PrintSlips() {
  return (
    <button type="button" className="button secondary" onClick={() => window.print()}>
      Imprimer les cartes QR
    </button>
  )
}
