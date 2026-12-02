import { notFound, redirect } from 'next/navigation'
import { makeReader } from '../lib/lecture'
import { ReadingText } from './glossary'
import { type Rule } from '../lib/rulebook'
import { LibraryShelf, BookNavigation } from './library-navigation'
import type { Book } from '../lib/catalogue'
import { Page } from './shared'
import { BookIllustration } from './book-illustrations'
import type { ReadingIndex } from '../lib/related-readings'
import { RelatedReadings } from './related-readings'
export function RuleRegister({
  rules,
  id,
  jump,
  searchTerm,
  books,
  readings,
}: {
  books: Book[]
  readings: ReadingIndex
  rules: Rule[]
  id?: string
  searchTerm?: string
  jump?: string
}) {
  const url = (n: number) => '/regles/numeros/' + n
  const numbered = (v: string) => /^\d+$/.test(v) && rules.find((r) => r.number === Number(v))
  if (jump && numbered(jump)) redirect(url(Number(jump)))
  const current = id ? numbered(id) : undefined
  if (id && !current) notFound()
  const search = (
    <form className="rule-jump" method="get" action="/regles/numeros">
      <label>
        Aller à la règle n°{' '}
        <input
          name="numero"
          type="number"
          min="1"
          max={rules.at(-1)?.number}
          required
          defaultValue={current ? current.number : undefined}
        />
      </label>
      <button className="button">Ouvrir</button>
    </form>
  )
  const groupOf = (n: number) => Math.floor((n - 1) / 10)
  const groups = Array.from(new Set(rules.map((r) => groupOf(r.number)))).map((group) =>
    rules.filter((r) => groupOf(r.number) === group),
  )
  const nearby = current
    ? groups.find((g) => g.some((r) => r.number === current.number))
    : undefined
  const shelf = (
    <BookNavigation books={books} readingPath={current ? url(current.number) : '/regles/numeros'} />
  )
  if (current) {
    const i = rules.indexOf(current),
      reader = makeReader(),
      back = url(current.number),
      summary = current.summary
    return (
      <Page title={current.title} kicker={'Règle ' + current.number + ' sur ' + rules.length}>
        <LibraryShelf
          reading
          title="Sommaire"
          sectionTitle="Règles voisines"
          bookNavigation={shelf}
          entries={(nearby || []).map((r) => ({
            href: url(r.number),
            label: r.number + ' · ' + r.title,
            current: r.number === current.number,
          }))}
        >
          <nav className="reader-crumb">
            {searchTerm && <a href={'/bibliotheque?q=' + encodeURIComponent(searchTerm)}>← Résultats pour « {searchTerm} »</a>}
            <a href="/regles">Règles du jeu</a>
            <a href="/regles/numeros">Sommaire numérique</a>
          </nav>
          <article className="panel book rule-article">
            {summary && (
              <section className="rule-opening" id="en-clair">
                <h2>En quelques mots</h2>
                <p>
                  <ReadingText tokens={reader.read(summary)} back={back + '#en-clair'} />
                </p>
              </section>
            )}
            <BookIllustration passage={'Règle ' + current.number + '. ' + current.title} />
            {current.body.map(([kind, t], i) => {
              const id = 'p' + i
              if (kind === 'h') {
                reader.newSection()
                return (
                  <h2 id={id} key={i}>
                    {t}
                  </h2>
                )
              }
              return (
                <p key={i} id={id}>
                  <ReadingText tokens={reader.read(t)} back={back + '#' + id} />
                </p>
              )
            })}
            <RelatedReadings links={readings.get(current.number)} />
            {current.source && (
              <a href={'/regles/' + current.source.slug + '/p' + current.source.index}>
                Lire dans le guide thématique · {current.source.title}
              </a>
            )}
          </article>
          <nav className="rule-pager" aria-label="Lecture dans l’ordre">
            {i > 0 && (
              <a rel="prev" href={url(rules[i - 1].number)}>
                ← Règle {rules[i - 1].number} · {rules[i - 1].title}
              </a>
            )}
            {i + 1 < rules.length && (
              <a rel="next" href={url(rules[i + 1].number)}>
                Règle {rules[i + 1].number} · {rules[i + 1].title} →
              </a>
            )}
          </nav>
          {search}
        </LibraryShelf>
      </Page>
    )
  }
  return (
    <Page
      title="Les règles dans l’ordre"
      kicker="Règlement de l’Imperium"
      intro={`${rules.length} règles, de la création du personnage aux affiliations secrètes.`}
    >
      <LibraryShelf
        bookNavigation={shelf}
        sectionTitle="Par numéro"
        entries={groups.map((g) => ({
          href: '#serie-' + g[0].number,
          label: 'Règles ' + g[0].number + ' à ' + g.at(-1)!.number,
        }))}
      >
        <nav className="reader-crumb">
          <a href="/regles">Guides thématiques</a>
          <a href={url(1)}>Commencer à la règle 1 →</a>
        </nav>
        {search}
        {jump && <p role="status">Aucune règle ne correspond à ce numéro.</p>}
        <nav aria-label="Index numérique des règles" className="rule-index">
          {groups.map((items) => {
            return (
              <details
                id={'serie-' + items[0].number}
                key={items[0].number}
                open={items[0].number === 1}
              >
                <summary>
                  Règles {items[0].number} à {items.at(-1)!.number}
                </summary>
                <ol start={items[0].number}>
                  {items.map((r) => (
                    <li key={r.number} value={r.number}>
                      <a href={url(r.number)}>{r.title}</a>
                    </li>
                  ))}
                </ol>
              </details>
            )
          })}
        </nav>
      </LibraryShelf>
    </Page>
  )
}
