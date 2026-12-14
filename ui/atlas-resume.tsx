'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { atlasHome, atlasResumeHref } from '../lib/atlas-routes'

const lastView = 'atlas-derniere-vue-3d'

export function rememberAtlasView() {
  try {
    const path = atlasResumeHref(location.search)
    if (path === atlasHome) sessionStorage.removeItem(lastView)
    else sessionStorage.setItem(lastView, path.slice(atlasHome.length))
  } catch {
    // La carte fonctionne aussi en navigation privée sans stockage de session.
  }
}

export function AtlasResume({ className, children, current }: {
  className?: string
  children: ReactNode
  current?: 'location' | 'page'
}) {
  const [href, setHref] = useState<string>(atlasHome)
  useEffect(() => {
    try {
      setHref(atlasResumeHref(sessionStorage.getItem(lastView) ?? ''))
    } catch {
      setHref(atlasHome)
    }
  }, [])
  return <a className={className} href={href} aria-current={current}>{children}</a>
}
