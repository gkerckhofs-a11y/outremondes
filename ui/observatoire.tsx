'use client'

import { useEffect, useRef, useState } from 'react'
import type { ObservatoryData } from '../lib/observatoire'
import { AtlasTravel } from './atlas-map'

type Props = {
  data: ObservatoryData
  signedIn: boolean
  voyages: boolean
  duchies: string[]
}

export function Observatory({ data, signedIn, voyages, duchies }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const available = data.atlas.some((s) => s.bodies.length > 0)

  useEffect(() => {
    const element = host.current
    if (!element || !available) return
    let disposed = false
    let detach: (() => void) | undefined
    const load = async () => {
      if (!document.createElement('canvas').getContext('2d')) throw Error('canvas')
      const { mountObservatory } = await import('./observatoire-scene')
      if (disposed) return
      const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' })
      detach = mountObservatory(root, data, { signedIn, voyages, duchies })
    }
    load().catch(() => {
      if (!disposed) setFailed(true)
    })
    return () => {
      disposed = true
      detach?.()
    }
  }, [data, signedIn, voyages, duchies, available])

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
      <a href="/atlas?vue=classique">Ouvrir l’Atlas classique</a> ·{' '}
      <a href={signedIn ? '/jeu' : '/'}>Accueil</a>
    </div>
  )
  return (
    <main id="contenu" className="observatory-shell">
      <AtlasTravel immersive />
      {failed ? fallback : <div ref={host}>{fallback}</div>}
    </main>
  )
}
