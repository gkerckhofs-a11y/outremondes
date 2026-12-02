import { worldShelves } from '../lib/world-library'
import frescoes from '../data/fresques-du-monde.json'
import military from '../data/illustrations-combats.json'
import ceremonies from '../data/illustrations-ceremonies.json'
import type { Book } from '../lib/catalogue'
import { ruleHeading } from '../lib/rulebook'
import { readingKey, type Reading, type ReadingKey } from '../lib/related-readings'
import { RelatedReadings } from './related-readings'

const art = '/art/fresques/'
type Illustration = Pick<
  (typeof frescoes)[number],
  'file' | 'width' | 'height' | 'alt' | 'caption'
> & {
  passages?: string[]
}
const illustrations = new Map<ReadingKey, Illustration>(
  frescoes.map((scene) => [scene.book + '/' + scene.heading, scene]),
)
for (const scene of [...military, ...ceremonies])
  for (const passage of scene.passages) illustrations.set(readingKey(passage), scene)

export function illustrationFor(passage: string) {
  return illustrations.get(readingKey(passage))
}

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
      <figure
        className={'world-fresco' + (portrait ? ' fresco-portrait' : '')}
        style={{ width: 'min(100%, ' + scene.width + 'px)' }}
      >
        <a href={base + '.webp'} aria-label={'Voir la fresque en grand · ' + scene.caption}>
          <img
            src={base + (scene.width > 960 ? '-lecture.webp' : '.webp')}
            srcSet={variants.join(', ')}
            sizes={
              portrait
                ? '(max-width: 500px) 86vw, 25rem'
                : '(max-width: 760px) 86vw, (max-width: 1100px) 60vw, 43rem'
            }
            width={scene.width}
            height={scene.height}
            alt={scene.alt}
            loading="lazy"
            decoding="async"
          />
        </a>
        <figcaption>
          {scene.caption}
          {ruleLink && (
            <a className="fresco-rule" href={ruleLink.href}>
              {ruleLink.label}
            </a>
          )}
        </figcaption>
      </figure>
      <RelatedReadings
        links={ruleLink ? links?.filter((link) => link !== ruleLink) : links}
        compact={compact}
      />
    </>
  )
}

export function IllustratedWorldBooks({ books }: { books: Book[] }) {
  const bySlug = new Map(books.map((book) => [book.slug, book]))
  return worldShelves.map((shelf) => (
    <section className="volume-shelf" key={shelf.title}>
      <h2>{shelf.title}</h2>
      <ul className="world-volumes">
        {shelf.books.map(([slug, purpose]) => {
          const book = bySlug.get(slug)
          if (!book) return null
          const url = '/bibliotheque/' + book.slug
          const sections = new Map(
            book.body.flatMap(([kind, title], index) =>
              kind === 'h' ? [[title, index] as const] : [],
            ),
          )
          const scene = frescoes.find((f) => f.book === book.slug && sections.has(f.heading))
          return (
            <li key={book.slug}>
              {scene && (
                <a className="volume-thumbnail" href={url} aria-hidden="true" tabIndex={-1}>
                  <img
                    src={art + scene.file + '-vignette.webp'}
                    alt=""
                    width={scene.width}
                    height={scene.height}
                    loading="lazy"
                    decoding="async"
                  />
                </a>
              )}
              <div>
                <a className="volume-title" href={url}>
                  {book.title}
                </a>
                <p>{purpose}</p>
                {scene && (
                  <a className="volume-passage" href={url + '/p' + sections.get(scene.heading)}>
                    {scene.heading} <span aria-hidden="true">↗</span>
                  </a>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  ))
}
