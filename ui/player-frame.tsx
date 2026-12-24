'use client'

import { usePathname, useSearchParams, useRouter } from 'next/navigation'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import { OutrecielSignature } from './outreciel-signature'
import { TabTour } from "./tab-tour"
import { helpPath } from '../lib/guide-context'
import { atlasView } from '../lib/atlas-routes'
import { PalaceHeader } from './palace-header'
import { palaceContext, palaceTabs, councilRooms, councilRoom, palaceHref, councilHref } from '../lib/palace-routes'
import { destinations, playerSection } from '../lib/player-routes'
import { sectionNavigation } from '../lib/section-navigation'
import {actionPath,emptyActions,type ActionSummary} from '../lib/nexus-action-summary'
import { SectionHeader } from './section-tabs'

export type PlayerContext = { shops?:boolean; name: string; house: string; houseName:string; motto:string; arms:string|null; actions: ActionSummary; offices: [string, string][]; oracle: boolean; scriptures?: boolean; pilot?: boolean; government?: boolean; palaceField?:string; palaceTrim?:string }
function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}
export function PlayerFrame({
  player,
  actions: initialActions=emptyActions,
  signedIn=false,
  header,
  footer,
  children,
}: {
  player: PlayerContext | null
  actions?:ActionSummary
  signedIn?:boolean
  header: ReactNode
  footer: ReactNode
  children: ReactNode
}) {
  const path = usePathname() || '/'
  const query = useSearchParams()
  const router=useRouter()
  const [actions,setActions]=useState(initialActions)
  const currentActions=useRef(initialActions)
  useEffect(()=>{currentActions.current=initialActions;setActions(initialActions)},[initialActions])
  useEffect(()=>{
    if(!signedIn)return
    let disposed=false,inFlight=false
    const refresh=async()=>{
      if(disposed||inFlight||document.visibilityState!=='visible')return
      inFlight=true
      try{
        const res=await fetch('/api/nexus/actions',{cache:'no-store',credentials:'same-origin'})
        if(disposed)return
        if(res.status===401){currentActions.current=emptyActions;setActions(emptyActions);router.refresh();return}
        if(!res.ok)return
        const next:ActionSummary=await res.json()
        if(disposed)return
        if(Object.keys(next).some(key=>next[key as keyof ActionSummary]!==currentActions.current[key as keyof ActionSummary])){
          currentActions.current=next;setActions(next)
          if(path==='/jeu'&&!query.get('vue')||path==='/jeu/notifications'&&query.get('filtre')==='actions')router.refresh()
        }
      }catch{/* A temporary offline/network failure does not clear a valid count. */}
      finally{inFlight=false}
    }
    const timer=window.setInterval(refresh,120000)
    const visible=()=>{if(document.visibilityState==='visible')void refresh()}
    document.addEventListener('visibilitychange',visible)
    window.addEventListener('pageshow',visible)
    return()=>{disposed=true;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('pageshow',visible)}
  },[signedIn,path,query,router])

  const explorer=useRef<HTMLDialogElement>(null)
  const [full,setFull]=useState(false)
  useEffect(()=>{try{setFull(localStorage.getItem('outreciel-home')==='full')}catch{}},[])
  function toggleHome(){
    setFull(!full)
    try{localStorage.setItem('outreciel-home',full?'compact':'full')}catch{}
    more.current?.close()
  }
  const more = useRef<HTMLDialogElement>(null)
  // Outside Android, some installed web apps support an OS icon badge. Never
  // request notification permission or claim support when the API is absent.
  useEffect(()=>{
    const nav=navigator as Navigator&{setAppBadge?:(count:number)=>Promise<void>;clearAppBadge?:()=>Promise<void>}
    const operation=actions.total>0?nav.setAppBadge?.(actions.total):nav.clearAppBadge?.()
    operation?.catch(()=>{})
  },[actions.total])
  const actionLabel='Actions en attente · '+actions.total
  const badge=(count:number)=>count>0?<b className="action-count" aria-label={count+' actions en attente'}>{count>99?'99+':count}</b>:null
  const bell=(player||signedIn&&actions.total>0)&&<a className="nexus-bell" href={actionPath} aria-label={actionLabel}>
    <Icon path="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3z M10 21h4" />{badge(actions.total)}
  </a>
  if (path === '/jeu/voyages' && query.get('vue') !== 'liste') return <>{bell}{children}</>
  if (path === '/atlas' && atlasView(key => query.getAll(key).length === 1 ? query.get(key) : null) === 'observatoire') return <>{bell}{children}</>
  if (
    !player ||
    path === '/' || path === '/lettre-intention' || path === '/premiers-pas' ||
    path.startsWith('/regie') ||
    [
      '/inscription',
      '/connexion',
      '/confirmer-compte',
      '/mot-de-passe-oublie',
      '/nouveau-mot-de-passe',
    ].includes(path)
  )
    return (
      <>
        {header}{bell}
        {children}
        {footer}
      </>
    )
  const palace=player.house?palaceContext(path,query,player.house):undefined
  const current = !player.house&&path==='/accueil'?'house':query.get('vue')==='sans-maison'?'off':palace?'house':playerSection(path, query.get('vue'), player.house, query.get('origine'))
  const available = player.house?destinations:destinations.filter(d=>d.id!=='court').map(d=>d.id==='house'?{...d,href:'/accueil',label:'Rejoindre une Maison'}:d)
  const highlighted = current==='mail'?'person':current
  const mobileCount = 4
  const navigation = !(!player.house&&current==='house') && !palace && !(path==='/jeu/voyages' && query.get('vue')==='liste') && sectionNavigation(current,path,query,player)
  const section = current==='mail'?{href:'/jeu/correspondances',label:'Correspondances'}:available.find(d=>d.id===highlighted)
  const link = (d: (typeof available)[number], mobile = false) => (
    <a key={d.id} href={d.href} aria-current={d.id === highlighted ? 'location' : undefined}>
      <Icon path={d.icon} />
      {mobile ? (d.id==='today'?'Accueil':d.short) : d.label}{d.id==='house'?badge(actions.house):d.id==='person'?badge(actions.person):d.id==='court'?badge(actions.court):null}
    </a>
  )
  const personal = (
    <>
      <a href={actionPath}>Actions en attente {badge(actions.total)}</a><a href="/jeu/notifications">Toutes les notifications</a>
      <a href="/compte">Mon compte et déconnexion</a>
      <a href="/jeu?vue=guide">Tutoriel et activités</a>
      <a href="/aide">Aide et contact</a>
      <a href="/aide?vue=signalement#retour">Signaler un contenu ou un comportement</a>
      <a href="/jeu/politique?vue=sans-maison">Salon des Sans Maison</a>{player.house&&<a href="/jeu/politique?vue=hrp">Échanges entre membres</a>}
      {player.offices.map(([href, label]) => (
        <a key={href} href={href}>
          {label}
        </a>
      ))}
      <a href="/">Portail public</a>
    </>
  )
  return (
    <div className={full?'player-frame':'player-frame mobile-compact'}>
      <header className="player-head">
        {(path !== '/jeu' || query.size > 0) && (
          <button type="button" className="app-back" aria-label="Retour" onClick={() => {
            const nav = (window as Window & {navigation?: {canGoBack: boolean}}).navigation
            if (nav?.canGoBack ?? (history.length > 1 && document.referrer.startsWith(location.origin + '/'))) {
              history.back()
            } else {
              location.replace(section && (section.href !== path || query.size) ? section.href : '/jeu')
            }
          }}>
            <Icon path="M20 12H4M12 4l-8 8 8 8" />
          </button>
        )}
        <a className="player-brand" href="/jeu" aria-label="Les Complaintes d’Outreciel, accueil">
          <OutrecielSignature />
        </a>
        <div className="player-tools">
          <TabTour current={highlighted} flags={player} guide={helpPath(path,current,palace)}/>
          <a href="/jeu/correspondances" className="action-badge-link" aria-label={'Correspondances · '+actions.mail+' non lues'}><Icon path="M2 5h20v14H2z M2 6l10 8L22 6"/>{badge(actions.mail)}</a>
          <a href="/jeu/recherche" aria-label="Recherche globale">
            <Icon path="M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M15 15l7 7" />
          </a>
          <a href={actionPath} className="action-badge-link" aria-label={actionLabel}>
            <Icon path="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3z M10 21h4" />
            {badge(actions.total)}
          </a>
          <details className="player-account">
            <summary>{player.name}</summary>
            <nav aria-label="Menu personnel">{personal}</nav>
          </details>
        </div>
      </header>
      <aside className="player-rail">
        <nav aria-label="Espace joueur">{available.map((d) => link(d))}</nav>
      </aside>
      <div className={'player-content'+(palace?' palace-content':'')}>
        {palace && <><nav aria-label="Fil d’Ariane" className="player-crumb"><a href="/jeu/ma-maison">Ma Maison</a>{palace!=='accueil'&&<><span>›</span><a href={palaceHref(palace)}>{palaceTabs.find(([id])=>id===palace)?.[1]}</a></>}
          {palace==='conseil' && <><span>›</span><a href={councilHref(councilRoom(path,query))}>{councilRooms.find(([id])=>id===councilRoom(path,query))?.[1]}</a></>}
          {query.get('dossier') && <span>› Dossier</span>}</nav><PalaceHeader player={player} tab={palace} path={path} query={query}/></>}
        {!palace && !navigation && (path !== section?.href || query.size > 0) && path !== '/jeu' && (
          <nav aria-label="Fil d’Ariane" className="player-crumb">
            <a href="/jeu">Aujourd’hui</a>
            <span aria-hidden="true">›</span>
            {section && path !== section.href ? (
              <a href={section.href}>{section.label}</a>
            ) : (
              <span>
                {section?.label ||
                  (path === '/jeu/recherche'
                    ? 'Recherche'
                    : current === 'updates'
                      ? 'Notifications'
                      : 'Espace personnel')}
              </span>
            )}
          </nav>
        )}
        {query.has('recherche') && path !== '/jeu/recherche' && (
          <nav className="player-crumb" aria-label="Retour à la recherche">
            <a href={'/jeu/recherche?q=' + encodeURIComponent((query.get('recherche') || '').slice(0, 120))}>
              ← Revenir aux résultats
            </a>
          </nav>
        )}
        {query.get('palais')==='domaines' && !palace && <nav className="player-crumb" aria-label="Retour à ma Maison"><a href="/jeu/ma-maison?onglet=domaines">← Revenir aux domaines de ma Maison</a></nav>}
        {navigation && <><nav aria-label="Fil d’Ariane" className="player-crumb"><a href="/jeu">Aujourd’hui</a><span aria-hidden="true">›</span><a href={section?.href||'/jeu'}>{navigation.title}</a>{navigation.current!=='accueil'&&<><span aria-hidden="true">›</span><span>{navigation.items.find(entry=>entry.id===navigation.current)?.label}</span></>}{navigation.subCurrent&&<><span aria-hidden="true">›</span><span>{navigation.subItems?.find(entry=>entry.id===navigation.subCurrent)?.label}</span></>}</nav><SectionHeader plan={navigation}/></>}
        {children}
      </div>
      <nav className="player-bottom" aria-label="Navigation du joueur sur mobile">
        {available.slice(0, mobileCount).map(d=>d.id==='atlas'
          ? <button type="button" key={d.id} aria-haspopup="dialog" aria-current={highlighted==='atlas'?'location':undefined} onClick={()=>explorer.current?.showModal()}>
              <Icon path={d.icon}/>Explorer
            </button>
          : link(d,true))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-current={
            section && !available.slice(0, mobileCount).some((d) => d.id === highlighted) ? 'location' : undefined
          }
          onClick={() => more.current?.showModal()}
        >
          <Icon path="M3 6h18M3 12h18M3 18h18" />
          Menu{badge(actions.court)}
        </button>
      </nav>
      <dialog ref={explorer} className="player-more mobile-explore" aria-label="Explorer">
        <form method="dialog"><button autoFocus>Fermer</button></form>
        <h2>Explorer</h2>
        <nav aria-label="Destinations">
          <a href="/atlas"><Icon path={destinations[3].icon}/>Carte 3D</a>
          <a href="/atlas?vue=mondes"><Icon path="M4 5h16M4 12h16M4 19h16"/>Les mondes</a>
          {player.pilot&&<>
            <a href={full?'/jeu/voyages?vue=atlas':'/jeu/voyages?vue=liste'}><Icon path="M3 11 21 3l-8 18-2-8z M11 13 21 3"/>Voyager</a>
            <a href="/jeu/ma-planete"><Icon path="M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M2 17 22 7"/>Ma planète</a>
            <a href="/jeu/exploration"><Icon path="M2 19 9 5l4 8 3-5 6 11z"/>Expéditions</a>
          </>}
          {player.shops&&<a href="/jeu/comptoirs-imperium"><Icon path="M3 10 5 4h14l2 6z M5 10v10h14V10 M10 20v-6h4v6"/>Boutiques</a>}
          <a href="/rencontres"><Icon path="M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4"/>Rencontres</a>
        </nav>
      </dialog>
      <dialog ref={more} className="player-more" aria-label="Plus de rubriques">
        <form method="dialog">
          <button autoFocus>Fermer</button>
        </form>
        <nav aria-label="Autres rubriques">{available.slice(mobileCount).map((d) => link(d))}</nav>
        <button type="button" className="home-switch" onClick={toggleHome}>{full?'Afficher l’interface simplifiée':'Afficher l’interface complète'}</button>
        <h2>Compte et assistance</h2>
        <nav aria-label="Compte et assistance">{personal}</nav>
        <details className="mobile-install">
          <summary>Installer Outreciel</summary>
          <p>Pour jouer sans la barre du navigateur, ouvre cette page dans ton navigateur habituel.</p>
          <p><strong>Android</strong> · Dans Chrome, ouvre le menu ⋮ puis choisis « Ajouter à l’écran d’accueil » et « Installer ».</p>
          <p><strong>iPhone</strong> · Dans Safari, touche « Partager » puis « Sur l’écran d’accueil ». Active « Ouvrir comme app web » si proposé.</p>
          <p>Lance ensuite Outreciel depuis son icône. Une connexion Internet reste nécessaire.</p>
        </details>
      </dialog>
    </div>
  )
}
