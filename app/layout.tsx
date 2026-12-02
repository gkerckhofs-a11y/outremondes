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
export const metadata: Metadata = {
  title: { default: 'Les Complaintes d’Outreciel', template: '%s · Outreciel' },
  description:
    'Un jeu de rôle permanent en ligne et en grandeur nature dans les Maisons de l’Imperium d’Outreciel.',
}
export const dynamic = 'force-dynamic'
export default async function Layout({ children }: { children: ReactNode }) {
  await checkCampaign()
  const a = await session((await cookies()).get('om_session')?.value)
  const nav = (
    <>
      <a href="/decouvrir">Découvrir</a>
      <a href="/bibliotheque">Bibliothèque</a>
      <a href="/maisons">Maisons</a>
      <a href="/atlas">Atlas</a>
      <a href="/rencontres">Rencontres</a>
    </>
  )
  return (
    <html lang="fr">
      <body>
        <a className="skip" href="#contenu">
          Aller au contenu
        </a>
        <header className="mast">
          <div className="wrap mast-inner">
            <a className="brand" href="/" aria-label="Les Complaintes d’Outreciel, accueil">
              <span className="brand-star" aria-hidden="true">
                ✷
              </span>
              <span>
                Les Complaintes<strong>d’Outreciel</strong>
              </span>
            </a>
            <nav className="desktop-nav" aria-label="Navigation principale">
              {nav}
            </nav>
            <a className="account-link" href={a ? '/accueil' : '/connexion'}>
              {a ? 'Mon espace' : 'Se connecter'} <span aria-hidden="true">↗</span>
            </a>
            <details className="mobile-menu">
              <summary>Menu</summary>
              <nav aria-label="Navigation mobile">{nav}</nav>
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
            <nav>
              <a href="/regles">Règles</a>
              <a href="/gazette">Gazette</a>
              <a href="/institutions">Cour impériale</a>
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
