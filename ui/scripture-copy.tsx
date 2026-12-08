'use client'
import { useState } from 'react'

export function ScriptureCopy({ id }: { id:string }) {
  const [copied,setCopied]=useState(false)
  return <button type="button" className="button quiet" onClick={async()=>{
    try { await navigator.clipboard.writeText(location.origin+'/bibliotheque/ecritures#'+id);setCopied(true) }
    catch { setCopied(false) }
  }}>{copied?'Lien copié':'Copier le lien de citation'}</button>
}

export function ScripturePrint() {
  return <button type="button" className="button" onClick={()=>window.print()}>Imprimer l’édition</button>
}
