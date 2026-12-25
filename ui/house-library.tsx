import {catalogue} from '../lib/catalogue'
import {publicPeople,publicWorksFor} from '../lib/community'
import {pool,rows,type Actor} from '../lib/db'
import {archiveHref,councilHref,palaceHref} from '../lib/palace-routes'
import {houseSeal} from '../lib/six-seals'
import {HouseSeals,sealChapters} from './six-seals'
import {portraitDirectory} from './portrait-links'
import {LibraryIndex,type Shelf} from './house-library-index'
import {Empty,Panel,type R} from './shared'

export async function HouseLibrary({a,h,room}:{a:Actor;h:R;room?:string}){
 const db=pool(), original=catalogue.houses.find(x=>x.id===h.id)
 const origins=h.state==='reconnu'?h.snapshot?.charter?.origins:null
 const books=[
   ['devise','Devise et armoiries',[h.motto,h.arms,h.colors]],
   ['origines','Aux origines de la Maison',[origins,original?.history,original?.description===h.description?null:h.description]],
   ['traditions','Traditions et vocation',[original?.about,h.preferences?.orientation]]
 ] as const
 const texts=books.map(([key,label,lines])=>({key,label,href:archiveHref('fondation')+'#'+key,
   paragraphs:Array.from(new Set(lines.filter((v):v is string=>typeof v==='string'&&!!v.trim()))) })).filter(b=>b.paragraphs.length)
 const registers=[
  {label:'Registre des actes du Conseil',href:councilHref('actes')},
  {label:'Serments et vassalité',href:palaceHref('vassalite')},
  {label:'Registre des domaines',href:palaceHref('domaines')},
  {label:'Livre des Gloires',href:'/jeu/chroniques-militaires'}
 ]
 if(room==='chroniques')return <HouseSeals a={a}/>
 if(room==='fondation'){
   const {link}=await portraitDirectory()
   return <>{original&&<img className="house-catalog-art" src={'/art/portraits-ducaux/'+original.id+'-768.webp'} alt={'La famille ducale '+h.name}/>}
    {texts.length?texts.map(b=><Panel key={b.key} id={b.key} title={b.label}>{b.paragraphs.map((v,i)=><p className="prose" key={i}>{link(v)}</p>)}</Panel>):<Empty>Aucun texte fondateur n’a encore été déposé.</Empty>}</>
 }
 if(room==='registres')return <Panel title="Actes et registres"><p>Les greffes conservent les originaux. Chaque registre s’ouvre selon vos droits dans la Maison.</p>
   <ul>{registers.map(e=><li key={e.href}><a href={e.href}>{e.label}</a></li>)}</ul></Panel>
 const persons=await rows(db, 'SELECT id,nom,naissance,décès FROM ('+publicPeople+') p WHERE house=$1 ORDER BY naissance NULLS LAST,nom',[h.id])
 const portraits=persons.map(p=>({label:p.nom+(p.naissance?' · '+p.naissance+(p.décès?' – '+p.décès:''):''),href:'/personnages/'+p.id+'?palais=lignage'}))
 if(room==='portraits')return <Panel title="Galerie des portraits">{portraits.length?<ul>{portraits.map(e=><li key={e.href}><a href={e.href}>{e.label}</a></li>)}</ul>:<Empty>Aucun portrait public pour cette Maison.</Empty>}</Panel>
 const articles=await rows(db, 'SELECT id,title FROM ('+publicWorksFor(2)+') w WHERE refs && $1::text[] ORDER BY published_at DESC', [[h.id,...persons.map(p=>p.id)],a.id])
 const works=articles.map(w=>({label:w.title,href:'/bibliotheque/articles/'+w.id}))
 if(room==='oeuvres')return <Panel title="Écrits et Complaintes">{works.length?<ul>{works.map(e=><li key={e.href}><a href={e.href}>{e.label}</a></li>)}</ul>:<Empty>Les publications qui citent la Maison ou ses personnages seront réunies ici.</Empty>}</Panel>
 const seal=await houseSeal(db,a)
 const shelves:Shelf[]=[
  {title:'Textes fondateurs',description:'Devise, armes et récits des origines.',href:archiveHref('fondation'),entries:texts.map(({label,href})=>({label,href}))},
  {title:'Chroniques de Maison',description:seal?.title||'La mémoire confiée aux membres de la Maison.',href:archiveHref('chroniques'),entries:sealChapters(seal?.body).filter(c=>c.level>1).map(c=>({label:c.title,href:archiveHref('chroniques')+'#'+c.id}))},
  {title:'Lignage',description:'Remontez les générations et suivez les unions entre Maisons.',href:archiveHref('lignage'),entries:[{label:'Mes actes de lignage',href:'/jeu/registre'}]},
  {title:'Galerie des portraits',description:'Visages et biographies des figures de la Maison.',href:archiveHref('portraits'),entries:portraits},
  {title:'Écrits et Complaintes',description:'Les œuvres publiées qui citent la Maison ou ses personnages.',href:archiveHref('oeuvres'),entries:works},
  {title:'Actes et registres',description:'Décisions, liens féodaux, domaines et mémoire des campagnes.',href:archiveHref('registres'),entries:registers}
 ]
 return <><h2>Bibliothèque de la Maison {h.name}</h2><LibraryIndex shelves={shelves}/></>
}
