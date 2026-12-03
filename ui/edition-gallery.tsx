import { Fragment } from 'react'
import type { EditionImage } from '../lib/edition-images'
export function imageUrl(work: string, version: number, position: number) {
  return '/illustrations/' + work + '/' + version + '/' + position
}
export function EditionGallery({ work, version, images }: { work: string; version: number; images?: EditionImage[] }) {
  if (!images?.length) return null
  return <div className="edition-gallery">{images.map(i => <figure key={i.position}>
    <a href={imageUrl(work,version,i.position)} aria-label={'Voir l’illustration en grand · ' + i.caption}>
      <img src={imageUrl(work,version,i.position)} alt={i.alt} loading="lazy" decoding="async"/>
    </a><figcaption>{i.caption}<small>Crédit · {i.credit}</small>
      {i.illustratorName && <small>Fresque signée par {i.illustratorName}</small>}
    </figcaption>
  </figure>)}</div>
}
export function IllustratedText({ work, version, text, images = [] }: {
  work: string; version: number; text: string; images?: EditionImage[]
}) {
  if (!images.length) return <div className="prose">{text}</div>
  const paragraphs = text.trim().split(/\r?\n\s*\r?\n/)
  return <div>{paragraphs.map((p,i) => <Fragment key={i}>
    <p className="prose">{p}</p>
    <EditionGallery work={work} version={version} images={images.filter(img => img.afterParagraph === i + 1)}/>
  </Fragment>)}
    <EditionGallery work={work} version={version} images={images.filter(img => !img.afterParagraph || img.afterParagraph > paragraphs.length)}/>
  </div>
}
