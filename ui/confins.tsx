import {Flagship} from './flagship'
import {BookMediaFrame} from './book-media'
import {notFound} from 'next/navigation'
import {figures,confinsPath} from '../lib/confins'
import {Page} from './shared'

import { ReturnReadings } from './world-supplements'

export function Confins({slug}:{slug?:string}){
  if(!slug)return <Page title="Les figures des Confins" kicker="Grande Bibliothèque impériale · Les Livres du Monde"
    intro="Sur les quais, on reconnaît un corsaire à son pavillon. Dans les salons, mieux vaut connaître son visage.">
    <ReturnReadings/>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,235px),1fr))',gap:20}}>
      {figures.map(c=><a key={c.id} href={c.href} style={{position:'relative',display:'block',overflow:'hidden',borderRadius:12,border:'1px solid #ad8b59',background:c.color}}>
        <img alt="" src={c.portrait} width={672} height={896} loading="lazy" decoding="async" style={{width:'100%',display:'block',aspectRatio:'3/4',objectFit:'cover'}}/>
        <span style={{position:'absolute',inset:'auto 0 0',padding:'3rem 1rem 1rem',background:'linear-gradient(transparent,#07101ee8 43%,#07101e)',color:'#ffe5ae'}}>
          <strong style={{fontFamily:'Georgia,serif',fontSize:'1.4rem'}}>{c.captain}</strong><br/>{c.name}<br/><em>{c.ship}</em>
        </span>
      </a>)}
    </div>
  </Page>
  const i=figures.findIndex(c=>c.id===slug)
  if(i<0)notFound()
  const c=figures[i],previous=figures[(i+figures.length-1)%figures.length],next=figures[(i+1)%figures.length]
  return <Page title={c.captain} kicker={'Les figures des Confins · '+c.epithet}>
    <nav className="actions"><a href={confinsPath}>Les douze portraits</a></nav><ReturnReadings/>
    <article className="panel confins-biography" style={{borderTop:'4px solid '+c.color}}>
      <BookMediaFrame kind="portrait" className="confins-portrait" href={c.portrait}
        label={'Voir le portrait en grand · '+c.captain} action="Agrandir" width={672}>
        <img src={c.portrait} alt={'Portrait de '+c.captain} width={672} height={896} loading="lazy" decoding="async"/>
      </BookMediaFrame>
      <div className="confins-biography-copy">
        <h2>{c.name}</h2><p>Bâtiment amiral · <em>{c.ship}</em></p><p>{c.life}</p>
        <aside style={{borderLeft:'2px solid #b68b50',paddingLeft:18}}><h3>Bruits de quai</h3><p><em>{c.rumour}</em></p></aside>
      </div>
    </article>
    <Flagship {...c} library/>
    <nav className="actions" aria-label="Autres capitaines"><a rel="prev" href={previous.href}>← {previous.captain}</a><a rel="next" href={next.href}>{next.captain} →</a></nav>
  </Page>
}
