import {WorkFormFeedback} from '../ui/work-form-feedback'
import './work-forms.css'
import './nexus-inbox.css'
import {badge,dailyDigest} from '../lib/nexus-inbox'
import {after} from 'next/server'
import {recruitmentTick} from '../lib/recruitment-mail'
import {storyMembership} from '../lib/destinees'
import { effectiveMandatesSql } from "../lib/house-mandates"
import { opening } from '../lib/prelaunch'
import { canRecruitHouse } from '../lib/recruit'
import './imperial-calendar.css'
import './secrets.css'
import { catalogue } from '../lib/catalogue'
import { OutrecielSignature } from '../ui/outreciel-signature'
import { CourtLinks } from '../ui/court-navigation'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { checkCampaign, one, pool, rows } from '../lib/db'
import { session } from '../lib/auth'
import { legalRecipe } from '../lib/legal-access'
import { oracleReader } from '../lib/oracle-recipe'
import { economyTest } from '../lib/economy-ledger'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/latin-600.css'
import { activePlayer } from '../lib/politics'
import { houseRoom } from '../lib/court'
import { PlayerFrame, type PlayerContext } from '../ui/player-frame'
import './player.css'
import './character.css'
import './nexus.css'
import './comptoirs.css'
import './planete.css'
import './style.css'
import './court.css'
import './guerres.css'
import './rencontres.css'
import './portal.css'
import './souffle.css'
import './navigation.css'
import './atlas.css'
import './observatoire.css'
import './astrolabe.css'
import './war-headquarters.css'
import './war-deck.css'
import './war-ronce.css'
import './war-replay-3d.css'
import './iconographie.css'
import './palace-v63.css'
import './brand.css'
import './page-headings.css'
import './library-media.css'
import './guide.css'
import './oracle.css'
import './escales.css'
import './regie.css'
import './mobile-install.css'
import './mobile-home.css'
import './today-welcome.css'
import './mobile-character.css'
import './mobile-house.css'
import './mobile-messages.css'
import './mobile-travel.css'
import './mobile-guide.css'
import '../ui/galactic-market.css'
import '../ui/argentier.css'
import '../ui/career-office.css'
import {comptoirEnabled} from '../lib/comptoirs-rules'
export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  icons: { apple: '/outreciel-180.png' },
  appleWebApp: { capable: true, title: 'Outreciel' },
  title: { default: 'Les Complaintes d’Outreciel', template: '%s · Outreciel' },
  description:
    'Dans l’Imperium, vos alliances se nouent au fil des rencontres et se poursuivent par missives dans le Nexus.',
}
export const dynamic = 'force-dynamic'
export default async function Layout({ children }: { children: ReactNode }) {
  await checkCampaign()
  after(async()=>{await recruitmentTick();await dailyDigest()})
  const a = await session((await cookies()).get('om_session')?.value)
  const db = pool()
  const gates=await opening(db)
  const person = a && (await activePlayer(db, a.id))
  const pending: string[]=[]
  const pendingScopes:{id:string;actionable:boolean}[]=[]
  if(a){
    const inbox=await rows(db,`SELECT h.id,h.name,count(*)::int n,bool_and(x.state='envoyée') actionable FROM applications x JOIN houses h ON h.id=x.house
      WHERE NOT x.recruiter_offer AND (x.state='envoyée' OR (x.state='proposée' AND x.expires>now()))
      AND EXISTS(SELECT FROM ${effectiveMandatesSql} m WHERE m.scope=h.id AND m.account=$1 AND m.role IN ('recruter','administration-maison'))
      GROUP BY h.id,h.name`,[a.id])
    for(const entry of inbox) if(await canRecruitHouse(db,a,entry.id)) {
      pending.push(entry.name+' · '+entry.n+(entry.n===1?' candidature':' candidatures'))
      pendingScopes.push({id:entry.id,actionable:entry.actionable})
    }
  }
  let player: PlayerContext | null = null
  if (a && person) {
    const [notifications, roles, heraldry, oracle, pilot, palaceRoom] = await Promise.all([
      badge(db,a.id),
      rows(db, `SELECT role,scope FROM ${effectiveMandatesSql} rights WHERE account=$1`, [a.id]),
      one(db,'SELECT name,motto,image FROM houses WHERE id=$1',[person.house]),
      oracleReader(db,a), economyTest(db),person.house?houseRoom(db,person.house):null,
    ])
    const offices: [string, string][] = []
    if (
      roles.some(
        (r) =>
          r.role === 'éditer' ||
          (a.elevated && !r.scope && ['régie', 'support', 'modération', 'comptes','canon','finance','assistance-achats','catalogue-marchand'].includes(r.role)),
      )
    )
      offices.push(['/regie', 'Régie impériale'])
    else if(await one(db,storyMembership,[a.id])) offices.push(['/regie','Régie impériale'])
    if (roles.some((r) => r.role === 'héraut')) offices.push(['/regie/noblesse', 'Greffe de noblesse'])
    player = { shops:comptoirEnabled(), name: person.name, house: person.house??'', houseName:heraldry?.name??'Sans Maison', motto:heraldry?.motto??'', arms:catalogue.houses.some(h=>h.id===person.house)?'/art/'+person.house+'.png':heraldry?.image?'/media/'+heraldry.image:null, unread: notifications!.n, offices, oracle:Boolean(oracle), scriptures:process.env.OUTRECIEL_V51_EDITORIAL==='1', pilot:Boolean(pilot),palaceField:palaceRoom?.field,palaceTrim:palaceRoom?.trim }
  }
  const header = (
    <><header className={a ? 'mast' : 'mast mast--public'}>
      <div className="wrap mast-inner">
        <a className="brand" href="/" aria-label="Les Complaintes d’Outreciel, accueil">
          <OutrecielSignature />
        </a>
        <nav className="desktop-nav" aria-label="Navigation principale">
          <CourtLinks signedIn={!!a} />
        </nav>
        <div className="portal-account"><a className="account-link" href={a ? '/accueil' : '/connexion'}>
          {a ? 'Mon espace' : 'Se connecter'} <span aria-hidden="true" className="link-arrow" />
        </a>{!a && <a className="portal-signup" href="/inscription">S’inscrire</a>}</div>
        <details className="mobile-menu">
          <summary aria-label="Menu">
            <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h16"/>
            </svg>
            <span className="portal-menu-label">Menu</span>
          </summary>
          <nav aria-label="Navigation mobile">
            <CourtLinks signedIn={!!a} mobile />
          </nav>
        </details>
      </div>
    </header>
          {gates.active&&<details className="notice"><summary>Les Premières Maisons · Prélancement — invitations personnelles uniquement</summary><p>Invitez vos proches et réservez les publications sur les réseaux sociaux au lancement officiel. Vos retours sont les bienvenus. L’économie, les forces militaires, les territoires, les découvertes et l’Aura pourront être rééquilibrés.</p><a href="/aide">Aide et retours</a></details>}</>
  )
  const footer = (
    <footer className="foot">
      <div className="wrap">
        <a className="foot-title" href="/">
          <OutrecielSignature />
        </a>
        <span>Une création du Ludificateur</span>
        <nav aria-label="Pied de page">
          {a?<><a href="/regles">Règles</a><a href="/gazette">Gazette</a><a href="/institutions">Imperium</a><a href="/aide">Aide</a></>:<><a href="/premiers-pas">Premiers pas</a><a href="/bibliotheque/mondes">Le Monde</a><a href="/regles">Règles</a><a href="/contact">Contact</a></>}
          {a && legalRecipe() && <a href="/contact">Contact</a>}
          <a href="/offres">Gratuité</a>
          <a href="/conditions">Conditions d’utilisation</a>
          <a href="/confidentialite">Confidentialité</a>
          <a href="/aide?vue=signalement#retour">Signalement</a>
          <a href="/aide?vue=donnees#retour">Suppression de compte</a>
          <a href="/securite">Sécurité</a>
          <a href="/regie">Régie</a>
        </nav>
      </div>
    </footer>
  )
  return (
    <html lang="fr">
      <body className={a ? undefined : 'public-portal'}>
        <a className="skip" href="#contenu">
          Aller au contenu
        </a>
        {a&&<WorkFormFeedback/>}
        <PlayerFrame player={player} header={header} footer={footer}>

          {pending.length>0&&<aside className="notice" aria-label="Recrutement" data-house-only={pendingScopes.length===1&&pendingScopes[0].id===person?.house&&pendingScopes[0].actionable?'true':undefined}><a className="button" href="/recrutement">{pending.join(' • ')} → Traiter les demandes</a></aside>}
          {children}
        </PlayerFrame>
      </body>
    </html>
  )
}
