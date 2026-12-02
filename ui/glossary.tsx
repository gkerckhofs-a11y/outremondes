import { Fragment } from 'react'
import { notFound } from 'next/navigation'
import type { Book } from '../lib/catalogue'
import {
  findTerms,
  glossaryUrl,
  readingReturn,
  searchForm,
  termsById,
  type Token,
} from '../lib/lecture'
import type { Rule } from '../lib/rulebook'
import { BookNavigation, LibraryShelf } from './library-navigation'
import { Page } from './shared'
export function ReadingText({ tokens, back }: { tokens: Token[]; back: string }) {
  return tokens.map((part, i) => {
    if (part.rule)
      return (
        <a className="rule-reference" href={'/regles/numeros/' + part.rule} key={i}>
          {part.text}
        </a>
      )
    if (!part.term) return part.text
    const term = termsById.get(part.term)!
    return (
      <Fragment key={i}>
        <a
          className="lex-word"
          href={glossaryUrl(term.id, back)}
          title={term.term + ' · ' + term.short}
        >
          {part.text}
        </a>
        {part.note && <span className="word-note"> ({part.note})</span>}
      </Fragment>
    )
  })
}
export function Glossary({
  id,
  q = '',
  back: raw,
  books,
  rules,
}: {
  id?: string
  q?: string
  back?: string
  books: Book[]
  rules: Rule[]
}) {
  const back = readingReturn(raw),
    term = id ? termsById.get(id) : undefined
  if (id && !term) notFound()
  const query = q.trim().slice(0, 100),
    found = findTerms(query)
  const base = '/regles/lexique',
    all = base + (back ? '?retour=' + encodeURIComponent(back) : '')
  const indexQuery = new URLSearchParams()
  if (back) indexQuery.set('retour', back)
  if (query) indexQuery.set('q', query)
  const results = base + (indexQuery.size ? '?' + indexQuery.toString() : '')
  const groups = Map.groupBy(found, (t) => searchForm(t.term)[0].toLocaleUpperCase('fr'))
  const ruleName = (num: number) => rules.find((r) => r.number === num)?.title
  const form = (
    <form className="search glossary-search" action={base}>
      <label>
        Rechercher un mot ou une abréviation
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Fief, Érébium, C…"
          maxLength={100}
        />
      </label>
      {back && <input type="hidden" name="retour" value={back} />}
      <button className="button">Rechercher</button>
      {query && <a href={all}>Effacer la recherche</a>}
    </form>
  )
  return (
    <Page
      title={term ? term.term : 'Lexique de l’Imperium'}
      kicker={term ? 'Lexique de l’Imperium' : 'Grande Bibliothèque impériale'}
      intro={
        !term
          ? 'Un mot entendu à la cour ou lu dans un registre ? Retrouvez sa signification et la règle qui l’emploie.'
          : undefined
      }
    >
      <LibraryShelf
        bookNavigation={<BookNavigation books={books} />}
        sectionTitle={term ? 'Dans le lexique' : 'Par lettre'}
        entries={
          term
            ? [
                { href: all, label: 'Tous les mots du lexique' },
                ...term.rules.map((n) => ({
                  href: '/regles/numeros/' + n,
                  label: 'Règle ' + n + ' · ' + ruleName(n),
                })),
              ]
            : [...groups.keys()].map((letter) => ({ href: '#lettre-' + letter, label: letter }))
        }
      >
        <nav className="reader-crumb">
          {back && <a href={back}>← Reprendre ma lecture</a>}
          <a href={term ? results : '/regles'}>
            {term
              ? query
                ? 'Revenir aux résultats'
                : 'Tous les mots du lexique'
              : 'Accueil des règles'}
          </a>
        </nav>
        {term ? (
          <article className="panel gloss-entry">
            <h2>En quelques mots</h2>
            <p className="intro">{term.short[0].toLocaleUpperCase('fr') + term.short.slice(1)}.</p>
            <p>{term.definition}</p>
            {term.id === 'nacre' && (
              <p>
                <strong>Autres noms</strong> · Érébium, Nacre noire, Larmes des Anciens.
              </p>
            )}
            <h2>Dans les règles</h2>
            <ul>
              {term.rules.map((n) => (
                <li key={n}>
                  <a href={'/regles/numeros/' + n}>
                    Règle {n} · {ruleName(n)}
                  </a>
                </li>
              ))}
            </ul>
            {back && (
              <a className="button quiet" href={back}>
                Revenir au passage
              </a>
            )}
          </article>
        ) : (
          <>
            {form}
            {query && (
              <p role="status">
                {found.length === 0
                  ? 'Aucun mot trouvé. Essayez un nom plus court ou une autre orthographe.'
                  : found.length +
                    ' ' +
                    (found.length === 1 ? 'entrée trouvée' : 'entrées trouvées') +
                    '.'}
              </p>
            )}
            {found.length > 0 && (
              <div className="gloss-index">
                {[...groups].map(([letter, items]) => (
                  <section key={letter} id={'lettre-' + letter}>
                    <h2>{letter}</h2>
                    <dl>
                      {items.map((t) => (
                        <div key={t.id}>
                          <dt>
                            <a
                              href={
                                base +
                                '/' +
                                t.id +
                                (indexQuery.size ? '?' + indexQuery.toString() : '')
                              }
                            >
                              {t.term}
                            </a>
                          </dt>
                          <dd>{t.short}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </LibraryShelf>
    </Page>
  )
}
