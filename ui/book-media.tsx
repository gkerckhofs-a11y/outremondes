import type {CSSProperties,ReactNode} from 'react'

export type BookMediaKind = 'fresco' | 'portrait' | 'landscape' | 'plate'

/** One visual treatment for the reader and its thematic supplements. An image
 * and its visible action form a single link, so there is only one tab stop. */
export function BookMediaFrame({kind,href,label,action,children,caption,className='',width}:{
  kind:BookMediaKind
  href:string
  label:string
  action:string
  children:ReactNode
  caption?:ReactNode
  className?:string
  width?:number
}) {
  const style=width?{'--book-media-source':width+'px'} as CSSProperties:undefined
  return <figure className={(className?className+' ':'')+'book-media book-media-'+kind} style={style}>
    <a href={href} className="book-media-link" aria-label={label}>
      {children}
      <span className="book-media-action" aria-hidden="true">{action}<span className="book-media-arrow"/></span>
    </a>
    {caption&&<figcaption>{caption}</figcaption>}
  </figure>
}
