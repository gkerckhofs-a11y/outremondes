'use client'
import { useEffect, useRef, type ReactNode } from 'react'

export function RememberedGuide({storageKey,title,children}:{storageKey:string;title:string;children:ReactNode}) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(()=>{
    const element = ref.current!
    try { element.open = localStorage.getItem(storageKey) !== 'closed' } catch { /* Stockage privé désactivé */ }
    function remember(){
      try { localStorage.setItem(storageKey,element.open?'open':'closed') } catch { /* Le volet reste utilisable */ }
    }
    element.addEventListener('toggle',remember)
    return ()=>element.removeEventListener('toggle',remember)
  },[storageKey])
  return <details className="record" ref={ref} open><summary>{title}</summary>{children}</details>
}
