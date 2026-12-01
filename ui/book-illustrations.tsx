import frescoes from '../data/fresques-du-monde.json'
import military from '../data/illustrations-combats.json'
import type { Book } from '../lib/catalogue'
import { ruleHeading } from '../lib/rulebook'

const art = '/art/fresques/'
type Illustration = Pick<
  (typeof frescoes)[number],
  'file' | 'width' | 'height' | 'alt' | 'caption'
> & {
  passages?: string[]
}
const illustrations = new Map<string, Illustration>(
  frescoes.map((scene) => [scene.book + '/' + scene.heading, scene]),
)
for (const scene of military)
  for (const passage of scene.passages) illustrations.set(passage, scene)

export function BookIllustration({ passage }: { passage: string }) {
  const scene = illustrations.get(passage)
  if (!scene) return null
  const base = art + scene.file
  const portrait = scene.height > scene.width
  const variants = [
    ...(scene.width > 360 ? [base + '-vignette.webp 360w'] : []),
    ...(scene.width > 960 ? [base + '-lecture.webp 800w'] : []),
    base + '.webp ' + scene.width + 'w',
  ]
  const rule = passage.startsWith('monde-') && scene.passages?.map(ruleHeading).find(Boolean)
  return (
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
        {rule && (
          <a className="fresco-rule" href={'/regles/numeros/' + rule[1]}>
            Règle {rule[1]} · {rule[2]}
          </a>
        )}
      </figcaption>
    </figure>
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
  )
}
