import type { ReactNode } from 'react'
import type { latestCycle } from '../lib/economy-ledger'
import { warRooms } from '../lib/palace-routes'
import { WarNavigation } from './palace-header'

type HeaderProps = {
  current: (typeof warRooms)[number][0]
  cycle: Awaited<ReturnType<typeof latestCycle>> | null
  operations: boolean
}

export function WarDeckHeader({ current, cycle, operations }: HeaderProps) {
  const title = warRooms.find(([id]) => id === current)![1]
  return (
    <>
      <section className="war-cycle-briefing">
        <div>
          <small>SALLE DE GUERRE · {cycle ? 'CYCLE ' + cycle.number : 'INTERCYCLE'}</small>
          <h1>{title}</h1>
        </div>
        <div>
          <strong>{operations && cycle?.trading ? 'Ordres ouverts' : 'Consultation'}</strong>
          <p>
            {cycle
              ? cycle.state +
                ' · Clôture ' +
                new Intl.DateTimeFormat('fr-BE', {
                  dateStyle: 'long',
                  timeStyle: 'short',
                  timeZone: 'Europe/Brussels',
                }).format(cycle.ends)
              : 'Aucun cycle ouvert'}
            {!operations && ' · Opérations indisponibles.'}
          </p>
        </div>
      </section>
      <WarNavigation current={current} />
    </>
  )
}

export function WarOfficePage({ children, ...header }: HeaderProps & { children: ReactNode }) {
  return (
    <main className="wrap page war-desk" id="contenu">
      <div className="war-deck">
        <WarDeckHeader {...header} />
        <div className="war-office">{children}</div>
      </div>
    </main>
  )
}
