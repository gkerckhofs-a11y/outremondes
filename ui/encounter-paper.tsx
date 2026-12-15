import { notFound } from 'next/navigation'
import { pool, rows, one } from '../lib/db'
import type { EventView, GuestActor } from '../lib/encounter-access'
import { clock, eventUrl, formatLabel } from '../lib/encounter-formats'
import { rankLabel } from '../lib/identity'
import { PrintReading } from './professional-print'
import { Emblem, Empty, Panel } from './shared'
import { approvedCeremonies } from '../lib/ceremony-plans'
import { CeremonySheet } from './ceremony-plans'
export async function Stationery({ a, v, kind }: { a: GuestActor; v: EventView; kind: string }) {
  const { e, admitted } = v,
    id = e.event
  if (
    !admitted ||
    !['visite', 'places', 'cérémonie'].includes(kind) ||
    (kind !== 'visite' && !v.power('programme'))
  )
    notFound()
  const db = pool(),
    identity = await one(
      db,
      `SELECT p.sheet->>'formeAdresse' address,h.id,h.name,h.image,EXISTS(SELECT FROM titles WHERE person=p.id AND house=h.id AND ended_at IS NULL) titled FROM people p JOIN houses h ON p.house=h.id WHERE p.id=$1`,
      [a.person]
    )
  if (!identity) notFound()
  const sheets=kind==='cérémonie'?await approvedCeremonies(db,a,v):[]
  const seats =
    kind === 'places'
      ? await rows(
          db,
          `SELECT s.*,p.sheet->>'nom' name FROM gn_seats s JOIN people p ON p.account=s.account WHERE s.event=$1 AND s.public ORDER BY table_name,position`,
          [id]
        )
      : []
  return (
    <>
      <nav className="actions no-print">
        <PrintReading />
        <a href={eventUrl(id, 'programme')}>Retour au programme</a>
      </nav>
      <Panel
        title={
          kind === 'visite'
            ? 'Ma carte de visite'
            : kind === 'places'
            ? 'Marque-places annoncés'
            : 'Feuille de cérémonie'
        }
      >
        {kind === 'visite' && (
          <article className="gn-paper-card">
            <Emblem id={identity.id} name={identity.name} image={identity.image} />
            <h3>{a.name}</h3>
            <p>
              {identity.titled && rankLabel('LORD', identity.address) + ' · '}
              {identity.name}
            </p>
            <small>
              {e.title} · carton {e.revision}
            </small>
          </article>
        )}
        {kind === 'places' &&
          (seats.length ? (
            seats.map((s) => (
              <article className="gn-paper-card" key={s.account}>
                <h3>{s.name}</h3>
                <p>
                  {s.table_name} · place {s.position}
                </p>
                <small>
                  {e.title} · carton {e.revision}
                </small>
              </article>
            ))
          ) : (
            <Empty>Aucune place à afficher pour le moment.</Empty>
          ))}
        {kind === 'cérémonie' && (
          <article className="gn-paper-card">
            <h3>
              {formatLabel(e.kind)} · {e.title}
            </h3>
            <p>{e.invitation}</p>
            <p>
              {clock(e.starts_at)} · {e.public_place}
            </p>
            <ol>
              {(
                await rows(
                  db,
                  'SELECT id,label FROM gn_programme WHERE event=$1 AND NOT withdrawn ORDER BY starts,label',
                  [id]
                )
              ).map((s, i) => (
                <li key={i}>{s.label}{sheets.filter(sheet=>sheet.slot===s.id).map(sheet=><CeremonySheet key={sheet.id} sheet={sheet}/>)}</li>
              ))}
            </ol>
            <small>Programme de la cérémonie · carton {e.revision}</small>
          </article>
        )}
      </Panel>
    </>
  )
}
