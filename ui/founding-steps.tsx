'use client'
import { useState, type ReactNode } from 'react'
const steps = ['Identité', 'Allégeance', 'Lignage', 'Compagnons', 'Hommage', 'Investiture']
export function FirstSteps({
  identity,
  allegiance,
}: {
  identity: ReactNode
  allegiance: ReactNode
}) {
  const [step, set] = useState(1)
  return (
    <>
      <p className="eyebrow">
        Étape {step} sur 6 · {steps[step - 1]}
      </p>
      <div hidden={step !== 1}>{identity}</div>
      <div hidden={step !== 2}>{allegiance}</div>
      {step === 1 ? (
        <button
          type="button"
          className="button"
          onClick={(e) => {
            const inputs = e.currentTarget.form?.querySelectorAll<
              HTMLInputElement | HTMLTextAreaElement
            >('input[required],textarea[required]')
            if (inputs && [...inputs].every((x) => x.reportValidity())) set(2)
          }}
        >
          Continuer vers l’allégeance
        </button>
      ) : (
        <>
          <button type="button" className="button secondary" onClick={() => set(1)}>
            Revoir l’identité
          </button>
          <button className="button">Ouvrir le projet de Maison</button>
        </>
      )}
    </>
  )
}
