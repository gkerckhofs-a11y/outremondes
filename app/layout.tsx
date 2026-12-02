import { CourtLinks } from '../ui/court-navigation'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { apercu } from '../lib/apercu'
import { cookies } from 'next/headers'
import { checkCampaign } from '../lib/db'
import { session } from '../lib/auth'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/latin-600.css'
import './style.css'
import './court.css'
export const metadata: Metadata = {
  title: { default: 'Les Complaintes d’Outreciel', template: '%s · Outreciel' },
  description:
    'Un jeu de rôle permanent en ligne et en grandeur nature dans les Maisons de l’Imperium d’Outreciel.',
}
export const dynamic = 'force-dynamic'
export default async function Layout({ children }: { children: ReactNode }) {
  await checkCampaign()
  const a = await session((await cookies()).get('om_session')?.value)
  return (
    <html lang="fr">
      <body>
        <a className="skip" href="#contenu">
          Aller au contenu
        </a>
        <header className="mast">
          <div className="wrap mast-inner">
            <a className="brand" href="/" aria-label="Les Complaintes d’Outreciel, accueil">
              <img className="brand-arms" src="/art/heraldique/ecu-imperial.webp" alt="" width="43" height="51" />
              <span>
                Les Complaintes<strong>d’Outreciel</strong>
              </span>
            </a>
            <nav className="desktop-nav" aria-label="Navigation principale">
              <CourtLinks />
            </nav>
            <a className="account-link" href={a ? '/accueil' : '/connexion'}>
              {a ? 'Mon espace' : 'Se connecter'} <span aria-hidden="true" className="link-arrow" />
            </a>
            <details className="mobile-menu">
              <summary>Menu</summary>
              <nav aria-label="Navigation mobile"><CourtLinks /></nav>
            </details>
          </div>
        </header>
        {apercu() && <aside className="preview-note"><div className="wrap">Campagne d’essai · Données temporaires <a href="/apercu">Essayer le jeu</a></div></aside>}
        {children}
        <footer className="foot">
          <div className="wrap">
            <a className="foot-title" href="/">
              Les Complaintes d’Outreciel
            </a>
            <span>Un jeu de rôle du Ludificateur</span>
            <nav aria-label="Pied de page">
              <a href="/regles">Règles</a>
              <a href="/gazette">Gazette</a>
              <a href="/institutions">Impérium</a>
              <a href="/offres">Offres</a>
              <a href="/aide">Aide</a>
              <a href="/conditions">Conditions</a>
              <a href="/confidentialite">Confidentialité</a>
              <a href="/securite">Sécurité</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  )
}
