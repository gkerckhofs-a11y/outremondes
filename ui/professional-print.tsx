'use client'
export function PrintReading() {
  return <button className="button secondary" type="button" onClick={() => window.print()}>Imprimer ma fiche</button>
}
