import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { origin, session } from '../../../../lib/auth'
import { pool } from '../../../../lib/db'
import { qrDrawing } from '../../../../lib/encounter-qr'
import { readPossessionQr } from '../../../../lib/possession-qr'
import { Page, Panel } from '../../../../ui/shared'
import { PrintLabel } from './print-label'
import './print.css'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const metadata: Metadata = {
  title: 'Registre des possessions',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

type Props = {
  params: Promise<{ token: string }>
  searchParams: Promise<{ imprimer?: string }>
}

const unavailable = {
  revoked: 'Cette étiquette a été révoquée.',
  consumed: 'Cette possession a été consommée.',
  destroyed: 'Cette possession a été détruite.',
}

export default async function PossessionLabel({ params, searchParams }: Props) {
  const [{ token }, { imprimer }, jar] = await Promise.all([params, searchParams, cookies()])
  const actor = await session(jar.get('om_session')?.value)
  const result = await readPossessionQr(pool(), token, actor)
  if (!result) notFound()
  const path = '/possessions/q/' + token
  if (imprimer === 'oui') {
    if (result.status !== 'active' || !result.canPrint) notFound()
    const url = origin() + path
    const qr = qrDrawing(url)
    return (
      <main className="possession-qr-print" id="contenu">
        <div className="possession-qr-print-actions">
          <a href={path}>Relire le cartel</a>
          <PrintLabel />
        </div>
        <article className="possession-qr-label">
          <p>Les Complaintes d’Outreciel</p>
          <h1>{result.designation || result.card.name}</h1>
          <svg
            role="img"
            aria-label="QR de consultation de la possession"
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            width={222}
            height={222}
            shapeRendering="crispEdges"
          >
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          <p className="possession-qr-url">{url}</p>
        </article>
      </main>
    )
  }
  if (result.status !== 'active')
    return <Page title="Registre des possessions"><Panel><p>{unavailable[result.status]}</p></Panel></Page>

  const { card } = result
  return (
    <Page title={card.name} kicker="Registre des possessions">
      <Panel>
        {card.image && <img className="possession-qr-art" src={card.image} alt={card.name} referrerPolicy="no-referrer" />}
        {(card.category || card.rarity) && <p className="meta">{[card.category, card.rarity].filter(Boolean).join(' · ')}</p>}
        {card.description && <p className="prose">{card.description}</p>}
        {result.estimate && (
          <p>Estimation · {result.estimate.amount} C · {result.estimate.source} · {
            new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels' }).format(new Date(result.estimate.asOf))
          }</p>
        )}
        {result.canPrint && <a className="button" href={path + '?imprimer=oui'}>Préparer l’étiquette A4</a>}
      </Panel>
    </Page>
  )
}
