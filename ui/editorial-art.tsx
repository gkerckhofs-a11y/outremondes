import type { EditorialArt } from '../lib/editorial-art'

export function EditorialImage({ art, kind='card', alt='', priority=false }: {
  art: EditorialArt; kind?: 'cover'|'card'|'thumb'; alt?: string; priority?: boolean
}) {
  const size=kind==='cover'?[1280,720]:kind==='thumb'?[360,240]:[720,480]
  return <img className={'editorial-image editorial-image-'+kind}
    src={kind==='cover'?art.src:art.thumb??art.src} alt={alt}
    width={size[0]} height={size[1]} loading={priority?'eager':'lazy'}
    fetchPriority={priority?'high':undefined} decoding="async" />
}

export function EditorialCover({ art }: { art: EditorialArt }) {
  return <figure className={'editorial-cover'+(art.caption?' library-hero':'')}>
    <EditorialImage art={art} kind="cover" alt={art.alt} priority/>
    {art.caption && <figcaption>{art.caption}</figcaption>}
  </figure>
}

export function CollectionCard({ href, label, description, art }: {
  href: string; label: string; description: string; art: EditorialArt
}) {
  return <a className="section-collection-card" href={href}>
    <EditorialImage art={art}/><strong>{label}</strong><span>{description}</span>
  </a>
}

export function EditorialListing({ items }: { items: {href:string;title:string;art:EditorialArt;detail?:string}[] }) {
  return <ul className="editorial-directory">
    {items.map(item=><li key={item.href}><a href={item.href}>
      <EditorialImage art={item.art} kind="thumb"/>
      <span>{item.title}{item.detail&&<small>{item.detail}</small>}</span>
    </a></li>)}
  </ul>
}
