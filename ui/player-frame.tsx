'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useRef, type ReactNode } from 'react'
import { OutrecielSignature } from './outreciel-signature'
import { TabTour } from "./tab-tour"
import { helpPath } from '../lib/guide-context'
import { atlasView } from '../lib/atlas-routes'
import { PalaceHeader } from './palace-header'
import { palaceContext, palaceTabs, councilRooms, councilRoom, palaceHref, councilHref } from '../lib/palace-routes'
import { destinations, playerSection } from '../lib/player-routes'
import { sectionNavigation } from '../lib/section-navigation'
import { SectionHeader } from './section-tabs'

export type PlayerContext = { name: string; house: string; houseName:string; motto:string; arms:string|null; unread: number; offices: [string, string][]; oracle: boolean; scriptures?: boolean; pilot?: boolean; government?: boolean; palaceField?:string; palaceTrim?:string }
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
  header,
  footer,
  children,
}: {
  player: PlayerContext | null
  header: ReactNode
  footer: ReactNode
  children: ReactNode
}) {
  const path = usePathname() || '/'
  const query = useSearchParams()
  const more = useRef<HTMLDialogElement>(null)
  const bell=player&&<a className="nexus-bell" href="/jeu/notifications" aria-label={'Notifications · '+player.unread+' non lues'}>
    <Icon path="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3z M10 21h4" />{player.unread>0&&<b>{player.unread}</b>}
  </a>
  if (path === '/jeu/voyages') return <>{bell}{children}</>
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
  const palace=palaceContext(path,query,player.house)
  const current = palace?'house':playerSection(path, query.get('vue'), player.house, query.get('origine'))
  const available = destinations
  const highlighted = current==='mail'?'person':current
  const mobileCount = 4
  const navigation = !palace && sectionNavigation(current,path,query,player)
  const section = current==='mail'?{href:'/jeu/correspondances',label:'Correspondances'}:available.find(d=>d.id===highlighted)
  const link = (d: (typeof available)[number], mobile = false) => (
    <a key={d.id} href={d.href} aria-current={d.id === highlighted ? 'location' : undefined}>
      <Icon path={d.icon} />
      {mobile ? d.short : d.label}
    </a>
  )
  const personal = (
    <>
      <a href="/jeu/notifications">Notifications</a>
      <a href="/compte">Mon compte et déconnexion</a>
      <a href="/aide">Aide et contact</a>
      <a href="/jeu/politique?vue=hrp">Échanges entre membres</a>
      {player.offices.map(([href, label]) => (
        <a key={href} href={href}>
          {label}
        </a>
      ))}
      <a href="/">Portail public</a>
    </>
  )
  return (
    <div className="player-frame">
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
          <a href="/jeu/correspondances" aria-label="Correspondances"><Icon path="M2 5h20v14H2z M2 6l10 8L22 6"/></a>
          <a href="/jeu/recherche" aria-label="Recherche globale">
            <Icon path="M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M15 15l7 7" />
          </a>
          <a href="/jeu/notifications" aria-label={'Notifications · ' + player.unread + ' non lues'}>
            <Icon path="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3z M10 21h4" />
            {player.unread > 0 && <b>{player.unread}</b>}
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
        {available.slice(0, mobileCount).map((d) => link(d, true))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-current={
            section && !available.slice(0, mobileCount).some((d) => d.id === highlighted) ? 'location' : undefined
          }
          onClick={() => more.current?.showModal()}
        >
          <Icon path="M3 6h18M3 12h18M3 18h18" />
          Plus
        </button>
      </nav>
      <dialog ref={more} className="player-more" aria-label="Plus de rubriques">
        <form method="dialog">
          <button autoFocus>Fermer</button>
        </form>
        <nav aria-label="Autres rubriques">{available.slice(mobileCount).map((d) => link(d))}</nav>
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
