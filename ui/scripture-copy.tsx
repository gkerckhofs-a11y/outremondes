'use client'

export function ScripturePrint() {
  return <button type="button" className="button" onClick={()=>window.print()}>Imprimer l’édition</button>
}
