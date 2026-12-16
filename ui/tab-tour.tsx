'use client'
import {atlasTabs} from "../lib/atlas-routes"

import {useRef,useState} from 'react'
import {personalNavigation,personalLink,characterHref} from '../lib/character-routes'
import {palaceTabs,palaceHref} from '../lib/palace-routes'
import {destinations} from '../lib/player-routes'
import {sectionNavigation,type NavFlags} from '../lib/section-navigation'
import {tabExplanation} from '../lib/tab-explanations'

type Entry={label:string;href:string;selected?:boolean}

// Read the rendered menus at opening time, including role-specific tabs and mobile duplicates.
function localMenus(){
 const menus=new Map<string,Entry[]>()
 for(const nav of document.querySelectorAll('.player-content nav.section-tabs, .player-content nav.subnav, .player-content nav.player-local')){
   const menu=nav.getAttribute('aria-label')||'Dans cette rubrique'
   for(const a of nav.querySelectorAll<HTMLAnchorElement>('a[href]')){
     const label=a.dataset.guideLabel||a.textContent?.trim().replace(/\s*\(\d+\)$/,'')
     const href=a.getAttribute('href')
     if(!label||!href||!href.startsWith('/')||a.origin!==location.origin||!tabExplanation(menu,label))continue
     const entries=menus.get(menu)??[]
     if(!entries.some(item=>item.label===label))entries.push({label,href,selected:a.hasAttribute('aria-current')})
     menus.set(menu,entries)
   }
 }
 return Array.from(menus).reverse().sort(([,a],[,b])=>Number(b.some(e=>e.selected))-Number(a.some(e=>e.selected)))
}

function Entries({menu,items,section,flags}:{menu:string;items:Entry[];section?:string;flags?:NavFlags}){
 function children(href:string){
   if(!flags||(section!=='court'&&section!=='books'))return null
   const url=new URL(href,location.origin)
   const plan=sectionNavigation(section,url.pathname,url.searchParams,flags)
   if(!plan?.subItems?.length)return null
   return <details><summary>Voir les sous-onglets</summary><Entries menu={plan.subLabel||''} items={plan.subItems}/></details>
 }
 return <ul>{items.map(({label,href,selected})=><li key={label}>
   {selected?<strong>{label} · Vous êtes ici</strong>:<a href={href}>{label}</a>}
   <p>{tabExplanation(menu,label)}</p>{children(href)}
 </li>)}</ul>
}

function directory(id:string,path:string,flags:NavFlags){
 if(id==='atlas')return {label:'Atlas',items:atlasTabs.map(([,label,href])=>({label,href}))}
 if(id==='person')return {label:'Dans mon personnage',items:personalNavigation.map(([key,label])=>({label,href:personalLink(key)}))}
 if(id==='house')return {label:'Dans ma Maison',items:palaceTabs.map(([key,label])=>({label,href:palaceHref(key)}))}
 return sectionNavigation(id,path,new URLSearchParams(),flags)
}

export function DiscoverTabs(){
 return <button type="button" className="discover-tabs" aria-haspopup="dialog" onClick={()=>document.getElementById('tab-tour-trigger')?.click()}>Découvrir les onglets</button>
}

export function TabTour({current,guide,flags}:{current:string;guide:string;flags:NavFlags}){
 const dialog=useRef<HTMLDialogElement>(null)
 const [menus,setMenus]=useState<ReturnType<typeof localMenus>|null>(null)
 function open(){
   setMenus(localMenus())
   dialog.current?.showModal()
   dialog.current?.scrollTo(0,0)
 }
 return <>
   <button id="tab-tour-trigger" type="button" className="guide-beacon" onClick={open} aria-haspopup="dialog" aria-label="Comprendre les onglets" title="Le Précepteur explique les onglets"><span aria-hidden="true">?</span></button>
   <dialog className="tab-tour" ref={dialog} onClose={()=>setMenus(null)} aria-label="Le Précepteur impérial (tutoriel)">
     <div className="tour-head"><strong>Le Précepteur impérial <small>(tutoriel)</small></strong><button type="button" onClick={()=>dialog.current?.close()}>Fermer</button></div>
     {menus&&<div className="tour-body">
       <a href={guide}>Que puis-je faire ?</a>
       {menus.map(([menu,items])=><section key={menu}><h2>{menu}</h2><Entries menu={menu} items={items}/></section>)}
       <h2>Les six rubriques du Nexus</h2>
       <p>Dépliez une rubrique pour découvrir ses onglets. Sur chaque page, le « ? » vous explique les choix qui s’offrent à vous.</p>
       {destinations.map(({id,href,label})=>{
         const plan=directory(id,href,flags)
         return <details key={id}><summary>{label}{id===current?' · Rubrique actuelle':''}</summary>
           <p>{tabExplanation('',label)}</p><a href={href}>Ouvrir {label}</a>
           {plan&&<Entries menu={plan.label} items={plan.items} section={id} flags={flags}/>}
         </details>
       })}
       <details><summary>Recherche, notifications et menu mobile</summary>
         {['Recherche globale','Notifications','Plus'].map(label=><p key={label}><strong>{label}</strong> · {tabExplanation('',label)}</p>)}
       </details>
     </div>}
   </dialog>
 </>
}
