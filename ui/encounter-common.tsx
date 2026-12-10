import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { Area, Btn, Form, Input, Select, type R } from './shared'
import { eventUrl, fieldDesk, fieldOffice, formatChoices } from '../lib/encounter-formats'
import { origin } from '../lib/auth'
import { qrDrawing } from '../lib/encounter-qr'
export type Choices = [string, string][]
export const options = (xs: R[], k = 'id', l = 'name'): Choices => xs.map((x) => [x[k], x[l]])
export function Act({
  event,
  op,
  label,
  view = 'accueil',
  staff = false,
  values = {},
  children,
}: {
  event?: string
  op: string
  label: string
  view?: string
  staff?: boolean
  values?: Record<string, string | number>
  children?: ReactNode
}) {
  return (
    <Form
      action={staff ? 'régie-rencontre' : 'rencontre'}
      back={
        staff
          ? fieldOffice + (event ? '?rencontre=' + event : '')
          : event
          ? eventUrl(event, view)
          : fieldDesk
      }
      values={{
        operation: op,
        requete: randomUUID(),
        ...(event ? { rencontre: event } : {}),
        ...values,
      }}
    >
      {children}
      <Btn>{label}</Btn>
    </Form>
  )
}
export function Tick({
  name,
  label,
  checked = false,
}: {
  name: string
  label: string
  checked?: boolean
}) {
  return (
    <label className="pro-check">
      <input type="checkbox" name={name} value="oui" defaultChecked={checked} />
      {label}
    </label>
  )
}
export function localTime(d: Date | string | undefined) {
  if (!d) return ''
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('fr-BE', {
      timeZone: 'Europe/Brussels',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(d))
      .map((x) => [x.type, x.value])
  )
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute
}
export function EventFields({ e = {}, signers }: { e?: R; signers: Choices }) {
  return (
    <>
      <Select
        label="Format de la rencontre"
        name="format"
        items={formatChoices}
        value={e.kind || 'Bal'}
        required
      />
      <Input label="Nom de la rencontre" name="titre" value={e.title} max={140} required />
      <Area label="Texte du carton" name="texte" value={e.invitation} required />
      <div className="gn-pair">
        <Input
          type="datetime-local"
          label="Début à Bruxelles"
          name="debut"
          value={localTime(e.starts_at)}
          required
        />
        <Input
          type="datetime-local"
          label="Fin à Bruxelles"
          name="fin"
          value={localTime(e.ends_at)}
          required
        />
      </div>
      <Input name="lieu" label="Localité annoncée sur le carton" value={e.public_place} max={160} />
      <Area
        name="pratique"
        label="Adresse exacte et instructions des invités confirmés"
        value={e.practical}
      />
      <div className="gn-pair">
        <Select
          name="portee"
          label="Destinataires"
          value={e.audience || 'cartons'}
          items={[
            ['cartons', 'Sur carton personnel'],
            ['maison', 'Ma Maison'],
            ['ouverte', 'Tous les personnages actifs'],
          ]}
          required
        />
        <Select
          name="admission"
          label="Admission"
          value={e.admission || 'directe'}
          items={[
            ['directe', 'Confirmation directe'],
            ['sur demande', 'Sur demande à l’accueil'],
          ]}
          required
        />
      </div>
      <Input
        type="number"
        label="Nombre de places (laissez vide si le nombre est libre)"
        name="jauge"
        value={e.capacity?.toString()}
      />
      <details className="record">
        <summary>Signature et informations pratiques</summary>
        <Select
          name="signature"
          label="Signataire du carton"
          items={signers}
          value={e.signature || 'personnelle'}
        />
        <Input name="contact" label="Contact des invités confirmés" max={200} value={e.contact} />
        <Area name="acces" label="Accessibilité et modalités de participation" value={e.access_notes} />
        <Input name="frais" label="Frais éventuels annoncés avant la réponse" max={200} value={e.fees} />
      </details>
    </>
  )
}
export function QRCard({ code }: { code: string }) {
  const url = origin() + fieldDesk + '?code=' + code,
    { size, path } = qrDrawing(url)
  return (
    <figure className="gn-qr">
      <svg
        role="img"
        aria-label="Code QR du support"
        viewBox={'0 0 ' + size + ' ' + size}
        shapeRendering="crispEdges"
      >
        <rect width={size} height={size} fill="white" />
        <path d={path} fill="#111" />
      </svg>
      <figcaption>
        <a href={url}>{code}</a>
      </figcaption>
    </figure>
  )
}
