import { randomUUID } from 'node:crypto'
import { origin } from '../lib/auth'
import { qrDrawing } from '../lib/encounter-qr'
import type { creditLetterDesk } from '../lib/individual-credit'
import { argentierDesk } from './individual-treasury'
import { Btn, Empty, Form, Input, Panel, Select } from './shared'

type Desk = NonNullable<Awaited<ReturnType<typeof creditLetterDesk>>>
const brusselsDate = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Brussels' })

function LetterForm({ desk }: { desk: Desk }) {
  const people: [string, string][] = desk.parties.map(({ id, name }) => [id, name])
  return (
    <details className="record">
      <summary>Préparer une lettre de crédit</summary>
      <Form action="lettre-credit" back={argentierDesk} values={{ operation: 'proposer', cycle: desk.cycle, id: randomUUID() }}>
        <Select name="bénéficiaire" label="Bénéficiaire" items={people} required />
        <Select name="vérificateur" label="Vérificateur de l’opération" items={people} required />
        <Input name="référence" label="Référence de l’opération" max={160} required />
        <label>Montant de l’opération en crédits<input name="montant" type="number" min="1" step="1" inputMode="numeric" required /></label>
        <label>Conditions et garanties convenues<textarea name="conditions" rows={3} maxLength={1400} required /></label>
        <Input name="échéance" label="Échéance (heure de Bruxelles)" type="datetime-local" required />
        <fieldset>
          <legend>Financement</legend>
          <Select name="financeur1" label="Financeur 1" items={people} required />
          <label>Part du financeur 1 en crédits<input name="part1" type="number" min="1" step="1" inputMode="numeric" required /></label>
          <details className="record"><summary>Ajouter d’autres financeurs</summary>
            {[2, 3].map(n => (
              <div key={n}>
                <Select name={'financeur' + n} label={'Financeur ' + n} items={people} />
                <label>Part du financeur {n} en crédits<input name={'part' + n} type="number" min="1" step="1" inputMode="numeric" /></label>
              </div>
            ))}
          </details>
        </fieldset>
        <p>Choisissez un vérificateur distinct des autres parties. Chaque financeur accepte sa part avant l’émission.</p>
        <Btn>Préparer la lettre</Btn>
      </Form>
    </details>
  )
}

export function CreditLetters({ desk }: { desk: Desk }) {
  return (
    <Panel title="Lettres de crédit">
      {desk.isArgentier && desk.cycle > 0 && desk.parties.length > 0 && <LetterForm desk={desk} />}
      {!desk.letters.length && <Empty>Aucune lettre ne vous concerne pour le moment.</Empty>}
      {desk.letters.map(letter => {
        const path = letter.token ? '/jeu/lettre-credit/' + letter.token : undefined
        const qr = path ? qrDrawing(origin() + path) : undefined
        const values = { id: letter.id, cycle: desk.cycle }
        const actions = [
          { allowed: letter.canConsent, id: 'consentir', label: 'Donner mon accord' },
          { allowed: letter.canWithdraw, id: 'retirer-consentement', label: 'Retirer mon accord' },
          { allowed: letter.canIssue, id: 'émettre', label: 'Émettre la lettre' },
          { allowed: letter.canRevoke, id: 'révoquer', label: 'Révoquer la lettre' },
        ]
        return (
          <article className="article" key={letter.id}>
            <h3>{letter.reference} · {letter.state}</h3>
            <p>{letter.issuerName} · Bénéficiaire {letter.beneficiaryName} · Vérification par {letter.verifierName}</p>
            <p>Montant de l’opération · {letter.amount} C · Échéance le {brusselsDate.format(new Date(letter.expiry))}.</p>
            {letter.terms && <p>Conditions · {letter.terms}</p>}
            {letter.ownPart !== null && <p>Votre part · {letter.ownPart} C</p>}
            {path && qr && (
              <figure>
                <a href={path} aria-label="Ouvrir la vérification">
                  <svg role="img" aria-label="QR de vérification de la lettre de crédit" viewBox={`0 0 ${qr.size} ${qr.size}`} width="148" height="148">
                    <rect width={qr.size} height={qr.size} fill="#fff" />
                    <path d={qr.path} fill="#000" />
                  </svg>
                </a>
                <figcaption>Présentez ce QR au vérificateur désigné. La lecture ne déclenche aucun versement.</figcaption>
              </figure>
            )}
            {actions.filter(action => action.allowed).map(action => (
              <Form key={action.id} action="lettre-credit" back={argentierDesk} values={{ ...values, operation: action.id }}>
                <Btn quiet={action.id.startsWith('retirer') || action.id === 'révoquer'}>{action.label}</Btn>
              </Form>
            ))}
          </article>
        )
      })}
    </Panel>
  )
}
