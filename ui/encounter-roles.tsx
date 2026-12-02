import { one, pool, rows } from '../lib/db'
import type { GuestActor, EventView } from '../lib/encounter-access'
import { stageNames } from '../lib/encounter-roles'
import { Act, options } from './encounter-common'
import { Area, Input, Panel, Select } from './shared'
export async function Distribution({ a, v }: { a: GuestActor; v: EventView }) {
  const db = pool(),
    id = v.e.event
  if (!v.admitted || !v.live || !v.e.current) return null
  const own = await one(
    db,
    "SELECT id,name,brief,state FROM gn_roles WHERE event=$1 AND participant=$2 AND state IN ('proposé','accepté')",
    [id, a.id]
  )
  const names = v.e.begun ? await stageNames(db, id) : []
  if (!v.power('atelier') && !own && !names.length) return null
  return (
    <Panel title="Distribution de la scène">
      {own && (
        <article className="record">
          <h3>{own.name}</h3>
          <p>{own.brief}</p>
          {own.state === 'proposé' && (
            <Act
              event={id}
              view="atelier"
              op="répondre-rôle"
              values={{ role: own.id, choix: 'oui' }}
              label="Prendre ce rôle pour la scène"
            />
          )}
          <Act
            event={id}
            view="atelier"
            op="répondre-rôle"
            values={{ role: own.id, choix: 'retirer' }}
            label="Laisser ce rôle"
          />
        </article>
      )}
      {names.length > 0 && (
        <ul>
          {names.map((n, i) => (
            <li key={i}>
              {n.name} · {n.kind}
            </li>
          ))}
        </ul>
      )}
      {v.power('atelier') && (
        <details className="record">
          <summary>Proposer une carte de rôle</summary>
          <Act event={id} view="atelier" op="proposer-rôle" label="Proposer le rôle personnel">
            <Select
              name="destinataire"
              label="Interprète pressenti"
              items={options(
                await rows(
                  db,
                  `SELECT p.account,p.sheet->>'nom' name FROM people p JOIN social_receptions r ON r.id=$1 WHERE p.account=r.host OR EXISTS(SELECT FROM social_guests g WHERE g.reception=r.id AND g.guest=p.account AND g.reply='accepté') ORDER BY name`,
                  [id]
                ),
                'account'
              )}
              required
            />
            <Select
              name="genre"
              label="Présentation en scène"
              items={['rôle secondaire', 'identité masquée']}
              required
            />
            <Input name="nom" label="Nom de scène" max={100} required />
            <Area name="texte" label="Indication privée pour l’interprète" required />
          </Act>
        </details>
      )}
    </Panel>
  )
}
