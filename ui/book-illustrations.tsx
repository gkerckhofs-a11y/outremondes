import frescoes from '../data/fresques-du-monde.json'
import { illustrationFor, type Illustration } from '../lib/world-book-art'
import { BookLandscape } from './book-landscape'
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
      <figure
        className={'world-fresco' + (portrait ? ' fresco-portrait' : '')}
        style={{ width: 'min(100%, ' + scene.width + 'px)' }}
      >
        <a href={scene.planet ? '/atlas/' + scene.planet : original}
          aria-label={scene.planet ? 'Ouvrir la notice · ' + scene.caption : 'Voir la fresque en grand · ' + (scene.caption || scene.alt)}>
          {scene.planet ? (
            <BookLandscape planet={scene.planet} src={original} width={scene.width} height={scene.height}
              alt={scene.alt} loading="lazy" decoding="async" />
          ) : (
            <img
              src={scene.src ?? base + (scene.width > 960 ? '-lecture.webp' : '.webp')}
              srcSet={scene.src ? undefined : variants.join(', ')}
              sizes={scene.src ? undefined : portrait
                ? '(max-width: 500px) 86vw, 25rem'
                : '(max-width: 760px) 86vw, (max-width: 1100px) 60vw, 43rem'}
              width={scene.width} height={scene.height} alt={scene.alt}
              loading="lazy" decoding="async"
            />
          )}
        </a>
        {(scene.caption || ruleLink) && <figcaption>
          {scene.caption}
          {ruleLink && <a className="fresco-rule" href={ruleLink.href}>{ruleLink.label}</a>}
        </figcaption>}
      </figure>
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
        const url = '/bibliotheque/' + book.slug
        const sections = new Map(
          book.body.flatMap(([kind, title], index) =>
            kind === 'h' ? [[title, index] as const] : [],
          ),
        )
        const fresco = frescoes.find((f) => f.book === book.slug && sections.has(f.heading))
        const heading = fresco?.heading ?? sections.keys().next().value
        const scene = fresco ?? (heading && illustrationFor(book.slug + '/' + heading))
        return (
          <li key={book.slug}>
            {scene && (
              <a className="volume-thumbnail" href={url} aria-hidden="true" tabIndex={-1}>
                <img
                  src={('src' in scene && scene.src) || art + scene.file + '-vignette.webp'}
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
              {scene && (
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
