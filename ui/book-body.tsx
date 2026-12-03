import { Fragment, type ReactNode } from 'react'
import { worldHeadingLevel } from '../lib/world-library'
import { catalogue, type Book } from '../lib/catalogue'
import type { EditionImage } from '../lib/edition-images'
import { DucalPlate } from './imperial-armorial'
import { Emblem } from './shared'
import { chapterOpenings, makeReader, plainRule } from '../lib/lecture'
import { chapterHeading, headingLabel, ruleHeading } from '../lib/rulebook'
import { jobNotes, entryUrl } from '../lib/profession-guide'
import { ReadingText } from './glossary'
import { JobPortrait } from './job-portrait'
import { BookIllustration, illustrationFor } from './book-illustrations'
import { IllustratedText } from './edition-gallery'
import { RelatedReadings } from './related-readings'
import { readingKey, type ReadingIndex } from '../lib/related-readings'
const jobForHeading = new Map(Object.entries(jobNotes).map(([id, [label]]) => [label, id]))
type WikiPassage = {
  work: string
  href: string
  label: string
  images?: EditionImage[]
  body?: string
  version?: number
  authors?: string[]
  article?: string
  edit?: string
}
export function BookBody({
  book,
  chapter,
  reviewed,
  until,
  url,
  readings,
  wiki = {},
}: {
  book: Book
  wiki?: Record<number, WikiPassage>
  reviewed: boolean
  chapter: number | null
  until: number
  url: string
  readings: ReadingIndex
}) {
  const guide = book.category === 'guide',
    reader = makeReader(),
    page = url + (chapter !== null ? '/p' + chapter : '')
  const shown = new Set<string>()
  function illustration(passage: string, start: number) {
    const scene = illustrationFor(passage)
    const links = readings.get(readingKey(passage))
    const compact = chapter !== start
    if (!scene || shown.has(scene.file)) return <RelatedReadings links={links} compact={compact} />
    shown.add(scene.file)
    return <BookIllustration passage={passage} scene={scene} links={links} compact={compact} />
  }
  function block(i: number, vocabulary = reader, withReadings = true) {
    const [kind, t] = book.body[i]
    const id = 'p' + i,
      back = page + '#' + id
    const linked = (text: string, definitions = true) => (
      <ReadingText tokens={vocabulary.read(text, definitions)} back={back} />
    )
    if (!guide) {
      if (kind !== 'h') {
        const passage = wiki[i]
        const description =
          ['monde-1', 'monde-2'].includes(book.slug) &&
          /^Armes : (une )?tour noire surmontée d’une étoile d’argent,? sur champ rouge\. Couleurs : rouge sombre, noir et argent\. Berceau : Veyr\.$/.test(
            t,
          )
            ? t.replace(
                'tour noire surmontée d’une étoile d’argent',
                'tour d’argent surmontée d’une étoile du même métal',
              )
            : t
        return (
          <Fragment key={id}>
            {passage?.body && passage.version ? (
              <div id={id}>
                <IllustratedText work={passage.work} version={passage.version} text={passage.body} images={passage.images} />
              </div>
            ) : (
              <p id={id}>{description}</p>
            )}
            {passage && (
              <aside className="reader-crumb" aria-label="Édition du passage">
                {!!passage.authors?.length && <span>Signé par {passage.authors.join(', ')}</span>}
                <a href={passage.href}>Wiki · {passage.label}</a>
                {passage.article && <a href={passage.article}>Édition {passage.version} et sources</a>}
                {passage.edit && <a href={passage.edit}>Proposer une révision du passage</a>}
              </aside>
            )}
            {withReadings && book.body[i - 1]?.[0] === 'h' &&
              illustration(book.slug + '/' + book.body[i - 1][1], i - 1)}
          </Fragment>
        )
      }
      const house =
        ['monde-1', 'monde-2'].includes(book.slug) &&
        catalogue.houses.find((h) => t.startsWith('Maison ' + h.name + ' —'))
      const level = worldHeadingLevel(book.slug, t)
      const Heading = level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4'
      const passage = book.slug + '/' + t
      const worldLinks = book.slug === 'monde-1'
        ? readings.get(passage)?.filter((item) => item.group === 'monde' && !item.href.startsWith(url + '/'))
        : undefined
      const reference = worldLinks?.find((item) => item.label.replace(/^[IVX]+(?: bis)?\. /u, '') === t) || worldLinks?.[0]
      return (
        <Fragment key={id}>
          {chapter === i ? <span id={id} className="reading-start" /> : <Heading id={id}>{t}</Heading>}
          {reference && <p className="reference-reading"><a href={reference.href}>Lire dans « {reference.source} »</a></p>}
          {book.body[i+1]?.[0] !== 'p' && illustration(passage, i)}
          {house && (
            <figure className="book-banner">
              <a href={'/maisons/' + house.id}>
                <Emblem id={house.id} name={house.name} />
              </a>
              <figcaption>
                {house.emblem} · <a href={'/maisons/' + house.id}>Maison {house.name}</a>
              </figcaption>
            </figure>
          )}
          {book.slug === 'monde-2' && t === 'II. Les six bannières ducales' && <DucalPlate />}
        </Fragment>
      )
    }
    if (kind === 'p') {
      if (i === 0 && t.startsWith('Édition joueurs'))
        return (
          <p className="edition-credit" key={id} id={id}>
            {t}
          </p>
        )
      if (i === 3 && /nobl|bouclier|lame/i.test(t))
        return (
          <details className="reading-note" key={id} id={id}>
            <summary>Précisions sur la noblesse et l’équipement</summary>
            <p>
              <ReadingText tokens={makeReader().read(t, false)} back={back} />
            </p>
          </details>
        )
      return (
        <Fragment key={id}>
          <p id={id}>{linked(t)}</p>
          {book.body[i - 1]?.[0] === 'h' &&
            illustration(book.slug + '/' + book.body[i - 1][1], i - 1)}
        </Fragment>
      )
    }
    const ch = chapterHeading(t),
      rule = ruleHeading(t)
    if (ch) {
      reader.newChapter()
      const intro = chapterOpenings[book.slug]?.[ch[1]]
      return (
        <Fragment key={id}>
          {chapter === i ? (
            <span id={id} className="reading-start">
              {ch[1] === '1 bis' && <span id="noblesse" />}
            </span>
          ) : (
            <h2 id={id}>
              {book.slug === 'regles-ii' && ch[1] === '1 bis' ? (
                <span id="noblesse">{headingLabel(t)}</span>
              ) : (
                headingLabel(t)
              )}
            </h2>
          )}
          {intro && <p className="chapter-opening">{linked(intro)}</p>}
        </Fragment>
      )
    }
    if (rule) {
      reader.newSection()
      return (
        <Fragment key={id}>
          <h3 id={id} className="book-rule">
            <a href={'/regles/numeros/' + rule[1]}>Règle {rule[1]}</a>
            {rule[2]}
          </h3>
          {reviewed && plainRule[rule[1]] && (
            <p className="book-summary">{linked(plainRule[rule[1]])}</p>
          )}
          {illustration(t, i)}
        </Fragment>
      )
    }
    if (t === 'Titres et usages dans l’Imperium d’Outreciel') {
      reader.newChapter()
      return (
        <Fragment key={id}>
          <h2 id={id}>{t}</h2>
          <p className="chapter-opening">
            {linked(
              'À la cour, une forme d’adresse sert à accueillir la personne qui porte un titre. Retrouvez ici les usages du registre avant de présenter un personnage ou de rédiger une invitation.',
            )}
          </p>
        </Fragment>
      )
    }
    const job = book.slug === 'regles-iii' && jobForHeading.get(t)
    return job ? (
      <div className="job-in-book" key={id}>
        <a href={entryUrl('metiers', job)} aria-label={'Voir la fiche de ' + t}>
          <JobPortrait id={job} small />
        </a>
        <div>
          <h3 id={id}>{t}</h3>
          <a className="sheet-link" href={entryUrl('metiers', job)}>
            Fiche métier ↗
          </a>
        </div>
      </div>
    ) : (
      <h3 key={id} id={id}>
        {t}
      </h3>
    )
  }
  const blocks: ReactNode[] = []
  for (let i = chapter ?? 0; i < until; i++) {
    const previous = book.body[i - 1]
    if (book.slug === 'monde-1' && previous?.[0] === 'h' && previous[1].startsWith('Maison ') &&
        book.body[i][1].startsWith('Armes :') && book.body[i + 1]?.[0] === 'p' && book.body[i + 1][1].startsWith('«')) {
      blocks.push(
        <Fragment key={'arms-' + i}>
          <details className="reading-note">
            <summary>Armes et devise</summary>
            {block(i, reader, false)}{block(i + 1, reader, false)}
          </details>
          {illustration(book.slug + '/' + previous[1], i - 1)}
        </Fragment>,
      )
      i++
      continue
    }
    blocks.push(block(i))
    const [kind, t] = book.body[i],
      rule = guide && kind === 'h' && ruleHeading(t)
    if (
      !rule ||
      !reviewed ||
      !plainRule[rule[1]] ||
      (Number(rule[1]) >= 86 && Number(rule[1]) <= 93)
    )
      continue
    let j = i + 1
    while (j < until && book.body[j][0] === 'p') j++
    if (j === i + 1) continue
    const details: ReactNode[] = [],
      detailReader = makeReader()
    for (let n = i + 1; n < j; n++) details.push(block(n, detailReader))
    blocks.push(
      <details className="rule-detail" key={'detail-' + i} open={chapter === i}>
        <summary>Lire le détail de la règle {rule[1]}</summary>
        {details}
      </details>,
    )
    i = j - 1
  }
  return blocks
}
