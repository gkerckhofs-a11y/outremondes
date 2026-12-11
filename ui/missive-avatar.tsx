'use client'

import { useState } from 'react'
import { missivePortraitPath } from '../lib/missive-directory'

// Decorative miniature: its associated name/link supplies the accessible name.
// A missing, private or unavailable portrait always uses a neutral silhouette.
export function MissiveAvatar({portrait}:{portrait?:string|null}) {
  const src=missivePortraitPath(portrait)
  const [failed,setFailed]=useState<string|null>(null)
  return <span className="missive-avatar" aria-hidden="true">
    {src && failed!==src
      ? <img src={src} alt="" width={64} height={64} loading="lazy" decoding="async" onError={()=>setFailed(src)}/>
      : <svg viewBox="0 0 64 64" focusable="false" aria-hidden="true">
        <circle cx="32" cy="22" r="11" fill="currentColor"/>
        <path d="M10 56c0-15 9-22 22-22s22 7 22 22v2H10z" fill="currentColor"/>
      </svg>}
  </span>
}
