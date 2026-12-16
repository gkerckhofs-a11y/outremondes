import {transportNetwork} from '../lib/marches'
import {suggestedSite,commercialRoutes} from '../lib/shop-plan'
import {randomUUID} from 'node:crypto'
import {pool,rows,type Actor} from '../lib/db'
import {publicWorlds,type AtlasWorld} from '../lib/atlas'
import {armsPath,houseLabel} from '../lib/atlas-heraldry'
import {catalogue} from '../lib/catalogue'
import {storefrontsEnabled,businessPath} from '../lib/comptoirs-business-rules'
import {publicShopfronts} from '../lib/comptoirs-business'
import {comptoirPath,comptoirOfficePath,imperialShops} from '../lib/comptoirs-rules'
import {secretShopArt} from '../lib/secrets-art'
import type {secretStorefront} from '../lib/secrets'
import {nearby,type commercialMap} from '../lib/shop-location'
import {Btn,Form,Input,Panel,Select,type Search} from './shared'

const specialties:Record<string,string>={
 'lame-et-laurier':'Armurerie', 'atelier-des-mondes':'Instruments',
 'grand-grimoire':'Apothicairerie','ecrin-de-la-concorde':'Orfèvrerie et parures',
 'herbier-des-mondes':'Herboristerie','pierres-et-etoiles':'Minerais et cristaux'
}
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,' ')
type Shop={
 id:string;name:string;description:string;specialty:string;href:string
 owner:string;profile?:string;contact?:string;art?:string|null;world?:string;motto?:string
}
type Geo=Awaited<ReturnType<typeof commercialMap>>
function Address({world}:{world:AtlasWorld}){
 const crest=world.holder&&world.houseName&&armsPath(world.holder,world.houseImage,catalogue.houses.some(h=>h.id===world.holder))
 return <div className="shop-address">
   {crest&&<img src={crest} alt="" width="34" height="42"/>}
   <div><a href={'/atlas/'+encodeURIComponent(world.id)}>{world.name}</a> · {world.system}
   {world.houseName&&<div>{houseLabel(world.houseName)}</div>}</div>
 </div>
}

export async function ShopDirectory({a,q,geo,secrets,merchant}:{merchant:boolean;a:Actor;q:Search;geo:Geo;secrets:Awaited<ReturnType<typeof secretStorefront>>}){
 const db=pool()
 const [worlds,independent]=await Promise.all([publicWorlds(db),storefrontsEnabled()?publicShopfronts(db,a):[]])
 const planets=new Map(worlds.map(w=>[w.id,w]))
 const here=geo.position.world&&planets.get(geo.position.world)
 const groups:{id:string;title:string;shops:Shop[]}[]=[
   {id:'imperiales',title:'Boutiques impériales',shops:imperialShops.map(s=>({
     ...s,owner:'Imperium',specialty:specialties[s.id],world:geo.map.get(s.id),href:comptoirPath+'?boutique='+s.id
   }))},
   {id:'independantes',title:'Enseignes indépendantes',shops:independent.map(s=>({
     id:s.id,name:s.name,motto:s.motto,description:s.description,specialty:s.specialty||'Commerce indépendant',
     owner:s.owner_name,profile:'/personnages/'+s.owner,world:s.world_id,
     contact:s.account===a.id?undefined:'/jeu/correspondances?onglet=rediger&destinataire='+s.account,
     href:businessPath+'?vue=enseignes&enseigne='+s.id+'#vitrine'
   }))},
   {id:'echoppes',title:'Échoppes des Secrets',shops:(secrets?.shops??[]).map(s=>({
     id:s.id,name:s.name,motto:s.motto,description:s.specialty,specialty:'Curiosités',owner:s.proprietor,
     art:secretShopArt(s.name),world:geo.map.get(s.id),href:comptoirPath+'?echoppe='+s.id
   }))}
 ]
 const words=fold(q.q||'').trim().split(/\s+/)
 const all=groups.flatMap(g=>g.shops)
 const matches=(s:Shop)=>{
   const world=s.world?planets.get(s.world):undefined
   const haystack=fold([s.name,s.specialty,s.owner,s.description,s.motto,world?.name,world?.system,world?.houseName].join(' '))
   return (!q.monde||world?.id===q.monde)&&(!q.systeme||world?.system===q.systeme)&&
     (!q.specialite||q.specialite===s.specialty)&&words.every(w=>haystack.includes(w))
 }
 const count=all.filter(matches).length
 return <>
  <Panel title="Annuaire commercial">
   <div className="shop-position"><strong>{here?'Vous êtes sur '+here.name:geo.position.enRoute?'Vous êtes en voyage':'Position à établir'}</strong>
    {here&&<a href={comptoirPath+'?monde='+encodeURIComponent(here.id)}>Commerces sur place</a>}
    {merchant&&storefrontsEnabled()&&<a href={businessPath}>Mon enseigne</a>}
    <a href="/jeu/voyages">Ouvrir la carte des voyages</a>
   </div>
   <p>Les enseignes se découvrent depuis tous les mondes. Pour consulter les prix et les stocks d’une boutique établie, rendez-vous sur sa planète.</p>
   {all.some(s=>!s.world)&&<p>Les boutiques en attente d’adresse restent accessibles depuis tous les mondes.</p>}
   <details className="shop-filters"><summary>Filtrer les commerces · {q.monde?planets.get(q.monde)?.name||'Planète':q.q||q.systeme||q.specialite||'Tous les mondes'}</summary>
   <form className="form shop-search" method="get" action={comptoirPath}>
    <Input name="q" label="Enseigne ou propriétaire" value={q.q||''}/>
    <Select name="monde" label="Planète" empty="Toutes" value={q.monde} items={worlds.map(w=>[w.id,w.name])}/>
    <Select name="systeme" label="Système" empty="Tous" value={q.systeme} items={[...new Set(worlds.map(w=>w.system))].sort()}/>
    <Select name="specialite" label="Spécialité" empty="Toutes" value={q.specialite} items={[...new Set(all.map(s=>s.specialty))].sort()}/>
    <Btn>Rechercher</Btn>
   </form></details>
   <p>{count?count+' établissement'+(count===1?'':'s'):'Aucun commerce ne correspond à ces critères.'} · <a href={comptoirPath}>Effacer les filtres</a></p>
  </Panel>
  {groups.map(g=>{
   const shops=g.shops.filter(matches)
   if(!shops.length)return null
   return <Panel key={g.id} id={g.id} title={g.title}>
    <div className="comptoir-shop-grid">{shops.map(s=>{
     const world=s.world&&planets.get(s.world)
     const local=nearby(s.world,geo.position.world)
     return <article className="comptoir-product directory-card" key={s.id}>
      {s.art?<img className="comptoir-shop-art" src={s.art} loading="lazy" alt="" width="1280" height="720"/>:
       <div className="shop-monogram" aria-hidden="true">{s.name.slice(0,1)}</div>}
      <small>{s.specialty}</small><h3>{s.name}</h3>
      {s.motto&&<em>« {s.motto} »</em>}
      {s.description&&<p>{s.description}</p>}
      <p>{s.profile?<a href={s.profile}>{s.owner}</a>:s.owner}</p>
      {world?<Address world={world}/>:<p>{s.world?'Adresse indisponible':'Adresse en attente'}</p>}
      <div className="shop-links">
       {local?<a className="button" href={s.href}>Entrer dans la boutique</a>:world&&
         <a className="button" href={'/jeu/voyages?monde='+encodeURIComponent(world.id)}>Préparer un voyage</a>}
       {s.contact&&<a href={s.contact}>Écrire au propriétaire</a>}
      </div>
     </article>
    })}</div>
   </Panel>
  })}
 </>
}

export async function AddressOffice(){
 const db=pool()
 const [worlds,secret,addresses,network]=await Promise.all([
   publicWorlds(db),rows<{id:string;name:string;location:string}>(db,'SELECT id,name,location FROM secrets_shops ORDER BY name,id'),
   rows<{shop:string;world:string;revision:number}>(db,'SELECT * FROM comptoir_addresses'),
   transportNetwork(db)
 ])
 const routes=commercialRoutes(network)
 const reachable=worlds.filter(w=>routes.has(w.system))
 const shops=[...imperialShops,...secret]
 const count=shops.filter(shop=>addresses.some(a=>a.shop===shop.id)).length
 return <Panel title="Adresses des Comptoirs" id="adresses">
   <p><strong>{count} sur {shops.length} établissements localisés</strong> · {imperialShops.length} boutiques impériales et {secret.length} échoppes importées.</p>
   <p>Les propositions restent sans effet jusqu’à confirmation. Une adresse réserve immédiatement la consultation du stock et les achats aux personnages présents sur ce monde. Sans adresse, le commerce reste ouvert à distance.</p>
   <p>Seuls les mondes publiés reliés à Solance peuvent être choisis. Le trajet indiqué est un repère géographique. Il ne garantit ni départ ni tarif.</p>
   {shops.map(shop=>{
     const current=addresses.find(row=>row.shop===shop.id)
     const assigned=worlds.find(w=>w.id===current?.world)
     const plan=suggestedSite(shop)
     const proposed=worlds.find(w=>w.id===plan?.world)
     const route=proposed&&routes.get(proposed.system)
     const duplicate=secret.filter(s=>s.name===shop.name).length>1
     const suggestion=proposed&&route&&!duplicate?proposed:undefined
     const initial=current?assigned&&routes.has(assigned.system)?assigned.id:'':suggestion?.id
     return <details className="record" key={shop.id}>
       <summary>{shop.name} · {current?'Adresse enregistrée — '+(assigned?.name||'monde indisponible'):suggestion?'Proposition — '+suggestion.name+' · '+suggestion.system:'À localiser'}</summary>
       {'location' in shop&&<p>Adresse du récit d’origine · {shop.location}</p>}
       {current&&(!assigned||!routes.has(assigned.system))&&<p>Adresse hors du réseau accessible. Choisissez un autre monde ou vérifiez les Portes.</p>}
       {duplicate&&<p>Plusieurs échoppes portent ce nom. Vérifiez leur adresse avant tout choix.</p>}
       {proposed&&plan&&<div className="shop-proposal">
         <strong>Implantation proposée · <a href={'/atlas/'+encodeURIComponent(proposed.id)}>{proposed.name}</a></strong>
         <p>{plan.reason}</p>
         <p>{route?route.length===1?'Système de Solance · aucune Porte intersystème':route.join(' → ')+' · '+(route.length-1)+(route.length===2?' Porte':' Portes'):'Aucune route ouverte depuis Solance.'}</p>
       </div>}
       {plan&&!proposed&&<p>Le monde envisagé est absent de l’Atlas public. Aucune adresse de remplacement automatique.</p>}
       <Form action="comptoirs-v60" back={comptoirOfficePath+'#adresses'} values={{operation:'adresse',reference:randomUUID(),boutique:shop.id,revision:current?.revision??0}}>
         <Select name="monde" label="Planète d’établissement" required items={reachable.map(w=>[w.id,w.name+' · '+w.system])} value={initial}/>
         <label className="check"><input type="checkbox" required name="confirmation" value="oui"/>Je confirme l’adresse et la restriction des achats à cette planète.</label>
         <Btn>Enregistrer l’adresse</Btn>
       </Form>
     </details>
   })}
 </Panel>
}
