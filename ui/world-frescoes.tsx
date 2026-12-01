import frescoes from '../data/fresques-du-monde.json'
import type { Book } from '../lib/catalogue'

const art = '/art/fresques/'

export function WorldFresco({ book, heading }: { book: string; heading: string }) {
  const scene = frescoes.find((f) => f.book === book && f.heading === heading)
  if (!scene) return null
  const base = art + scene.file
  const portrait = scene.height > scene.width
  return (
    <figure className={'world-fresco' + (portrait ? ' fresco-portrait' : '')}>
      <a href={base + '.webp'} aria-label={'Voir la fresque en grand · ' + scene.caption}>
        <img
          src={base + '-lecture.webp'}
          srcSet={`${base}-vignette.webp 360w, ${base}-lecture.webp 800w, ${base}.webp ${scene.width}w`}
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
      <figcaption>{scene.caption}</figcaption>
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
