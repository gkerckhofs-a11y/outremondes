import { IllustratedText } from './edition-gallery'
import type { EditionImage } from '../lib/edition-images'
import { Fragment, type ReactNode } from 'react'
import { catalogue, type Book } from '../lib/catalogue'
import { bookInstitution } from '../lib/book-institutions'
import { BookInstitutionHeading } from './book-institution'
import { DucalPlate } from './imperial-armorial'
import { Emblem } from './shared'
import { chapterOpenings, makeReader, plainRule } from '../lib/lecture'
import { chapterHeading, headingLabel, ruleHeading } from '../lib/rulebook'
import { jobNotes, entryUrl } from '../lib/profession-guide'
import { ReadingText } from './glossary'
import { JobPortrait } from './job-portrait'
import { BookIllustration } from './book-illustrations'
import {illustrationForBookHeading} from '../lib/world-book-art'
import {bookIllustrationPlan,illustrationAsset} from '../lib/book-illustration-plan'
import { supplements } from './world-supplements'
import { RelatedReadings } from './related-readings'
import { readingKey, type ReadingIndex } from '../lib/related-readings'
const jobForHeading = new Map(Object.entries(jobNotes).map(([id, [label]]) => [label, id]))
export function BookBody({
  book,
  chapter,
  reviewed,
  until,
  url,
  readings,
  wiki = {},
  signedIn = false,
}: {
  book: Book
  signedIn?: boolean
  wiki?: Record<number, { work: string; images?: EditionImage[]; body?: string; version?: number; authors?: string[]; article?: string; href: string; label: string; edit?: string }>
  reviewed: boolean
  chapter: number | null
  until: number
  url: string
  readings: ReadingIndex
}) {
  const guide = book.category === 'guide',
    reader = makeReader(),
    page = url + (chapter !== null ? '/p' + chapter : '')
  const plan=bookIllustrationPlan(book,chapter??0,until)
  const shown = new Set<string>()
  function illustration(passage: string, start: number) {
    const scene = illustrationForBookHeading(book,start,passage)
    const combined = [...(readings.get(readingKey(passage)) || []), ...(supplements[passage] || [])]
    const links = combined.filter((link,i)=>combined.findIndex(other=>other.href===link.href)===i)
    const compact = chapter !== start
    if (!scene) return <RelatedReadings links={links} compact={compact} />
    const asset=illustrationAsset(scene), placement=plan.get(asset)
    if (!placement || placement.index!==start || placement.passage!==passage || shown.has(asset))
      return <RelatedReadings links={links} compact={compact} />
    shown.add(asset)
    return <BookIllustration passage={passage} scene={scene} links={links} compact={compact} />
  }
  function block(i: number, vocabulary = reader) {
    const [kind, t] = book.body[i]
    const id = 'p' + i,
      back = page + '#' + id
    const institution = kind === 'h' ? bookInstitution(book.slug,t) : undefined
    const linked = (text: string, definitions = true) => (
      <ReadingText tokens={vocabulary.read(text, definitions)} back={back} />
    )
    if (kind === 's') return <h3 id={id} key={id}>{t}</h3>
    if (!guide) {
      if (kind !== 'h') {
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
            {wiki[i]?.body && wiki[i]?.version ? <div id={id}>
              <IllustratedText work={wiki[i].work} version={wiki[i].version!} text={wiki[i].body!} images={wiki[i].images}/>
            </div> : <p id={id}>{description}</p>}
            {wiki[i] && <aside className="reader-crumb" aria-label="Édition du passage">
              {!!wiki[i].authors?.length && <span>Signé par {wiki[i].authors!.join(', ')}</span>}
              <a href={wiki[i].href}>Encyclopédie · {wiki[i].label}</a>
              {wiki[i].article && <a href={wiki[i].article}>Édition {wiki[i].version} et sources</a>}
              {wiki[i].edit && <a href={wiki[i].edit}>Proposer une révision du passage</a>}
            </aside>}
            {book.body[i - 1]?.[0] === 'h' &&
              illustration(book.slug + '/' + book.body[i - 1][1], i - 1)}
          </Fragment>
        )
      }
      const house =
        ['monde-1', 'monde-2'].includes(book.slug) &&
        catalogue.houses.find((h) => t.startsWith('Maison ' + h.name + ' —'))
      return (
        <Fragment key={id}>
          {institution ? <BookInstitutionHeading institution={institution} anchor={id} heading={t} signedIn={signedIn}/> : <h2 id={id}>{t}</h2>}
          {house && (
            <figure className="book-banner">
              <a href={'/maisons/' + house.id}>
                <Emblem id={house.id} name={house.name} loading="lazy" />
              </a>
              <figcaption>
                {house.emblem} · <a href={'/maisons/' + house.id}>Maison {house.name}</a>
              </figcaption>
            </figure>
          )}
          {book.slug === 'monde-2' && t === 'II. Les six bannières ducales' && <DucalPlate />}
          {book.category === 'monde' && book.body[i + 1]?.[0] !== 'p' && illustration(book.slug + '/' + t, i)}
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
    if(institution) return <BookInstitutionHeading key={id} institution={institution} anchor={id} heading={t} level={3} signedIn={signedIn}/>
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
