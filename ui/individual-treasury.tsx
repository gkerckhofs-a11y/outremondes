import { randomUUID } from 'node:crypto'
import type { distributionOffice } from '../lib/individual-distribution'
import type { activityPoints } from '../lib/individual-pa'
import { Area, Btn, Empty, Form, Input, Panel, Select } from './shared'

export const argentierDesk = '/jeu/intendance?vue=argentier'

type Office = NonNullable<Awaited<ReturnType<typeof distributionOffice>>>
type Distribution = Office['drafts'][number]
const distributionDate = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' })

export function ActivityBalance({ points }: { points: NonNullable<Awaited<ReturnType<typeof activityPoints>>> }) {
  return (
    <ul className="eco-list">
      <li><span>Points d’activité disponibles</span><b>{points.available} PA</b></li>
      <li><span>Dotation du cycle</span><b>{points.dotation} PA</b></li>
      <li><span>Réservés</span><b>{points.reserved} PA</b></li>
      <li><span>Dépensés</span><b>{points.spent} PA</b></li>
    </ul>
  )
}

function DistributionForm({ office, draft }: { office: Office; draft?: Distribution }) {
  const amounts = new Map(draft?.payments.map(({ person, amount }) => [person, amount]))
  return (
    <Form action="distribution" back={argentierDesk} values={{
      operation: 'préparer', id: draft?.id ?? randomUUID(), cycle: office.cycle,
      ...(draft ? { version: draft.version } : {}),
    }}>
      <Area name="motif" label="Motif des versements" value={draft?.reason} required />
      <fieldset>
        <legend>Crédits par bénéficiaire</legend>
        {office.recipients.map(({ id, name }) => (
          <label key={id}>{name}
            <input name={'montant_' + id} type="number" min="0" step="1" inputMode="numeric" defaultValue={amounts.get(id) ?? 0} />
          </label>
        ))}
      </fieldset>
      <Btn>{draft ? 'Enregistrer la modification' : 'Préparer le brouillon'}</Btn>
    </Form>
  )
}

export function DistributionDesk({ office, account }: { office: Office; account: string }) {
  const holder = office.role === 'titulaire'
  const argentiers = office.recipients.filter(({ profession }) => profession === 'BANQUIER_COURTIER')
  const memberNames = new Map(office.recipients.map(({ id, name }) => [id, name]))
  return (
    <>
      <Panel title={'Trésor de la Maison ' + office.houseName}>
        <p>Cycle {office.cycle} · {holder ? 'Titulaire de la Maison' : 'Mandat de redistribution'}</p>
        <ul className="eco-list">
          <li><span>Revenu reçu ce cycle</span><b>{office.revenue} C</b></li>
          <li><span>Déjà versés aux membres</span><b>{office.distributed} C</b></li>
          <li><span>Fonds réservés</span><b>{office.reserved} C</b></li>
          <li><span>Engagements prioritaires</span><b>{office.priorityCharges} C</b></li>
          <li><span>Disponibles au trésor</span><b>{office.available} C</b></li>
          <li><span>Disponibles à la distribution</span><b>{office.distributable} C</b></li>
          {office.mandateRemaining !== null && <li><span>Plafond restant du mandat</span><b>{office.mandateRemaining} C</b></li>}
        </ul>
        {office.recipients.length > 0 && (
          <details className="record">
            <summary>Préparer une distribution</summary>
            <DistributionForm office={office} />
          </details>
        )}
      </Panel>
      <Panel title="Distributions de la Maison">
        {office.drafts.length === 0 && <Empty>Aucune distribution enregistrée.</Empty>}
        {office.drafts.map(draft => {
          const current = draft.state === 'brouillon' && draft.cycle === office.cycle
          const mayManage = current && (holder || draft.author === account)
          const values = { id: draft.id, cycle: draft.cycle, version: draft.version }
          const remainder = office.distributable - draft.total
          const fitsMandate = office.mandateRemaining === null || draft.total <= office.mandateRemaining
          return (
            <details className="record" key={draft.id} open={current}>
              <summary>{draft.total} C · {draft.state === 'brouillon' ? 'Brouillon' : draft.state === 'versée' ? 'Versés' : 'Annulés'} · Cycle {draft.cycle}</summary>
              <p>{draft.reason} · {draft.authorName}</p>
              {draft.executedAt && draft.executedByName && <p>Versé par {draft.executedByName} le {distributionDate.format(new Date(draft.executedAt))}.</p>}
              <ul className="eco-list">
                {draft.payments.map(payment => <li key={payment.person}><span>{payment.name}</span><b>{payment.amount} C</b></li>)}
              </ul>
              {mayManage && (
                <>
                  <p>{remainder >= 0 ? `Disponibles à la distribution après le versement · ${remainder} C` : 'Fonds insuffisants pour ce brouillon.'}</p>
                  {!fitsMandate && <p>Le total dépasse le plafond restant de votre mandat.</p>}
                  {remainder >= 0 && fitsMandate && <Form action="distribution" back={argentierDesk} values={{ ...values, operation: 'confirmer' }}><Btn>Confirmer le versement de {draft.total} C</Btn></Form>}
                  {draft.author === account && (
                    <details className="record">
                      <summary>Modifier le brouillon</summary>
                      <DistributionForm office={office} draft={draft} />
                    </details>
                  )}
                  <details className="record">
                    <summary>Enregistrer les versements comme modèle</summary>
                    <Form action="distribution" back={argentierDesk} values={{ ...values, operation: 'enregistrer-modèle', modele: randomUUID() }}>
                      <Input name="nom" label="Nom du nouveau modèle" max={80} required />
                      <Btn>Créer le modèle</Btn>
                    </Form>
                    {office.templates.map(template => (
                      <Form key={template.id} action="distribution" back={argentierDesk} values={{
                        ...values, operation: 'enregistrer-modèle', modele: template.id, version_modele: template.version,
                      }}>
                        <Input name="nom" label={`Nom du modèle « ${template.name} »`} value={template.name} max={80} required />
                        <Btn quiet>Remplacer le modèle « {template.name} » par ce brouillon</Btn>
                      </Form>
                    ))}
                  </details>
                  <Form action="distribution" back={argentierDesk} values={{ ...values, operation: 'annuler' }}><Btn quiet>Annuler le brouillon</Btn></Form>
                </>
              )}
            </details>
          )
        })}
      </Panel>
      {office.templates.length > 0 && (
        <Panel title="Modèles de distribution">
          {office.templates.map(template => {
            const values = { cycle: office.cycle, modele: template.id, version_modele: template.version }
            return (
              <details className="record" key={template.id}>
                <summary>{template.name} · {template.total} C</summary>
                <p>{template.reason}</p>
                <ul className="eco-list">
                  {template.payments.map(payment => <li key={payment.person}><span>{memberNames.get(payment.person) || 'Membre indisponible'}</span><b>{payment.amount} C</b></li>)}
                </ul>
                <Form action="distribution" back={argentierDesk} values={{ ...values, operation: 'charger-modèle', id: randomUUID() }}>
                  <Btn>Charger en brouillon</Btn>
                </Form>
                <Form action="distribution" back={argentierDesk} values={{ ...values, operation: 'retirer-modèle' }}>
                  <Btn quiet>Retirer le modèle</Btn>
                </Form>
              </details>
            )
          })}
        </Panel>
      )}
      {holder && (
        <Panel title="Mandats de redistribution">
          {office.delegates.filter(({ active }) => active).map(({ person, name, limit }) => (
            <details className="record" key={person}>
              <summary>{name} · Plafond de {limit} C par cycle</summary>
              <Form action="distribution" back={argentierDesk} values={{ operation: 'révoquer', cycle: office.cycle, personne: person }}>
                <Area name="motif" label="Motif du retrait" required />
                <Btn quiet>Révoquer le mandat</Btn>
              </Form>
            </details>
          ))}
          {argentiers.length > 0 && (
            <details className="record">
              <summary>Mandater un Argentier</summary>
              <Form action="distribution" back={argentierDesk} values={{ operation: 'déléguer', cycle: office.cycle }}>
                <Select name="personne" label="Argentier de la Maison" items={argentiers.map(({ id, name }) => [id, name])} required />
                <label>Plafond par cycle en crédits<input type="number" name="plafond" min="1" step="1" required /></label>
                <Area name="motif" label="Motif du mandat" required />
                <Btn>Enregistrer le mandat</Btn>
              </Form>
            </details>
          )}
        </Panel>
      )}
    </>
  )
}
