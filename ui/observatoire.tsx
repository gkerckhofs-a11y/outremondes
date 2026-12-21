'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { TravelMapState } from '../lib/civil-travel'
import type { ObservatoryData } from '../lib/observatoire'
import { AtlasTravel } from './atlas-map'

type Props = {
  data: ObservatoryData
  signedIn: boolean
  voyages: boolean
  duchies: string[]
  travel?: TravelMapState
  initialWorld?: string
  fallback?: ReactNode
  mobileTravelDefault?: boolean
}

export function Observatory({ data, signedIn, voyages, duchies, travel, initialWorld, fallback: accessibleFallback, mobileTravelDefault }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const available = data.atlas.some((s) => s.bodies.length > 0)

  useEffect(() => {
    let full = false
    try { full = localStorage.getItem('outreciel-home') === 'full' } catch {}
    if (mobileTravelDefault && !full && window.matchMedia('(max-width: 900px)').matches) {
      const url = new URL(window.location.href)
      url.searchParams.set('vue', 'liste')
      window.location.replace(url.href)
      return
    }
    const element = host.current
    if (!element || !available) return
    let disposed = false
    let detach: (() => void) | undefined
    const load = async () => {
      if (!document.createElement('canvas').getContext('2d')) throw Error('canvas')
      const { mountObservatory } = await import('./observatoire-scene')
      if (disposed) return
      const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' })
      detach = mountObservatory(root, data, {
        signedIn,
        voyages,
        duchies,
        travel: signedIn ? travel : undefined,
        initialWorld,
      })
    }
    load().catch(() => {
      if (!disposed) setFailed(true)
    })
    return () => {
      disposed = true
      detach?.()
    }
  }, [data, signedIn, voyages, duchies, travel, initialWorld, available, mobileTravelDefault])

  const fallback = (
    <div className="observatory-loading">
      <h1>L’Observatoire impérial</h1>
      <p>
        {!available
          ? 'Les registres stellaires sont encore vierges.'
          : failed
            ? 'La projection ne peut pas s’ouvrir sur cet appareil.'
            : 'La voûte étoilée se déploie…'}
      </p>
      {signedIn && travel ? (
        <a href="/personnage?onglet=nexus">Retour à Mon Nexus</a>
      ) : (
        <a href="/atlas?vue=classique">Ouvrir l’Atlas classique</a>
      )}{' '}
      · <a href={signedIn ? '/jeu' : '/'}>Accueil</a>
    </div>
  )
  return (
    <main id="contenu" className="observatory-shell">
      {!travel && <AtlasTravel immersive />}
      {(failed || !available) ? (accessibleFallback ?? fallback) : <div ref={host}>{fallback}</div>}
    </main>
  )
}
