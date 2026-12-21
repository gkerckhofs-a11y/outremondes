import { EditorialImage } from './editorial-art'
import { volumeArt } from '../lib/editorial-art'
import frescoes from '../data/fresques-du-monde.json'
import { illustrationFor, type Illustration } from '../lib/world-book-art'
import { BookLandscape } from './book-landscape'
import { BookMediaFrame } from './book-media'
import type { Book } from '../lib/catalogue'
import { ruleHeading } from '../lib/rulebook'
import type { Reading } from '../lib/related-readings'
import { RelatedReadings } from './related-readings'

const art = '/art/fresques/'
export { illustrationFor } from '../lib/world-book-art'

export function BookIllustration({
  passage,
  scene = illustrationFor(passage),
  links,
  compact = false,
}: {
  passage: string
  scene?: Illustration
  links?: Reading[]
  compact?: boolean
}) {
  if (!scene) return <RelatedReadings links={links} compact={compact} />
  const base = art + scene.file
  const portrait = scene.height > scene.width
  const original = scene.src ?? base + '.webp'
  const variants = [
    ...(scene.width > 360 ? [base + '-vignette.webp 360w'] : []),
    ...(scene.width > 960 ? [base + '-lecture.webp 800w'] : []),
    base + '.webp ' + scene.width + 'w',
  ]
  const rule = passage.startsWith('monde-') && scene.passages?.map(ruleHeading).find(Boolean)
  const ruleUrl = rule && '/regles/numeros/' + rule[1]
  const ruleLink = ruleUrl && links?.find((link) => link.href === ruleUrl)
  return (
    <>
      <BookMediaFrame
        className={'world-fresco' + (portrait ? ' fresco-portrait' : '')}
        kind={scene.planet?'landscape':portrait?'portrait':'fresco'}
        width={scene.width}
        href={scene.planet ? '/atlas/' + scene.planet : original}
        label={scene.planet ? 'Ouvrir la notice · ' + (scene.caption||scene.alt) : 'Voir l’illustration en grand · ' + (scene.caption || scene.alt)}
        action={scene.planet?'Voir dans l’Atlas':'Agrandir'}
        caption={(scene.caption || ruleLink) ? <>
          {scene.caption}
          {ruleLink && <a className="fresco-rule" href={ruleLink.href}>{ruleLink.label}</a>}
        </> : undefined}
      >
          {scene.planet ? (
            <BookLandscape planet={scene.planet} src={original} width={scene.width} height={scene.height}
              alt={scene.alt} loading="lazy" decoding="async" />
          ) : (
            <img
              src={scene.readingSrc ?? scene.src ?? base + (scene.width > 960 ? '-lecture.webp' : '.webp')}
              srcSet={scene.src ? undefined : variants.join(', ')}
              sizes={scene.src ? undefined : portrait
                ? '(max-width: 550px) 14rem, 19rem'
                : '(max-width: 760px) 86vw, (max-width: 1100px) 60vw, 43rem'}
              width={scene.width} height={scene.height} alt={scene.alt}
              loading="lazy" decoding="async"
            />
          )}
      </BookMediaFrame>
      <RelatedReadings
        links={ruleLink ? links?.filter((link) => link !== ruleLink) : links}
        compact={compact}
      />
    </>
  )
}

export function IllustratedWorldBooks({ books }: { books: Book[] }) {
  return (
    <ul className="world-volumes">
      {books.map((book) => {
        const url = (book.category === 'guide' ? '/regles/' : '/bibliotheque/') + book.slug
        const sections = new Map(
          book.body.flatMap(([kind, title], index) =>
            kind === 'h' ? [[title, index] as const] : [],
          ),
        )
        const fresco = frescoes.find((f) => f.book === book.slug && sections.has(f.heading))
        const heading = fresco?.heading ?? sections.keys().next().value
        const scene = fresco ?? (heading && illustrationFor(book.slug + '/' + heading))
        const cover = volumeArt[book.slug]
        return (
          <li key={book.slug}>
            {cover && (
              <a className="volume-thumbnail" href={url} aria-hidden="true" tabIndex={-1}>
                <EditorialImage art={cover} kind="thumb"/>
              </a>
            )}
            <div>
              <a className="volume-title" href={url}>
                {book.title}
              </a>
              {scene && book.category === 'monde' && (
                <a className="volume-passage" href={url + '/p' + sections.get(heading!)}>
                  {heading} <span aria-hidden="true">↗</span>
                </a>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
