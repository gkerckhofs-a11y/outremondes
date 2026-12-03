'use client'

export function PrintLabel() {
  return <button type="button" className="button" onClick={() => window.print()}>Imprimer l’étiquette</button>
}
