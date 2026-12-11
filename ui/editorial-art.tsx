import { uniformologyForJob, type EditorialArt } from '../lib/editorial-art'

export function EditorialImage({ art, kind='card', alt='', priority=false }: {
  art: EditorialArt; kind?: 'cover'|'card'|'thumb'; alt?: string; priority?: boolean
}) {
  const useThumb=kind!=='cover' && Boolean(art.thumb)
  const size=art.fit==='contain' ? [useThumb?art.thumbWidth??art.width??1122:art.width??1122,useThumb?art.thumbHeight??art.height??1402:art.height??1402] :
    kind==='cover'?[1280,720]:kind==='thumb'?[360,240]:[720,480]
  return <img className={'editorial-image editorial-image-'+kind+(art.fit==='contain'?' editorial-image-contain':'')}
    src={useThumb?art.thumb:art.src} alt={alt}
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


// Les planches sont des études de costume et non des uniformes imposés.
export function UniformologyGallery({ job }: {job:string}) {
  const sheets=uniformologyForJob(job)
  if(!sheets.length)return null
  return <section className="uniformology-gallery" id="uniformologie" aria-labelledby="titre-uniformologie">
    <h2 id="titre-uniformologie">Planches d’uniformologie</h2>
    <p>Inspirations vestimentaires : les couleurs, galons et motifs proposés ne constituent pas un armorial officiel ni un règlement des uniformes. Chaque Maison conserve sa propre identité. Les planches ne définissent pas l’uniforme de la légion impériale.</p>
    {sheets.map(sheet=><figure key={sheet.src} className="uniformology-sheet">
      <a href={sheet.src} aria-label={'Agrandir · '+sheet.caption}>
        <img src={sheet.src} width={sheet.width} height={sheet.height} alt={sheet.alt}
          loading="lazy" decoding="async" className="uniformology-image"/>
      </a>
      <figcaption>{sheet.caption} · <a href={sheet.src}>Voir la planche en entier</a></figcaption>
    </figure>)}
  </section>
}
