import { randomUUID } from 'node:crypto'
import { field, one, rows, requireThat, type Db, type Fields } from './db'
import { member } from './politics'
import { uuid } from './professional'
import { accepted } from './encounter-events'
import { eventUrl } from './encounter-formats'
import type { GuestActor, EventView } from './encounter-access'

export async function sceneRole(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const id = v.e.event
  requireThat(v.live && v.e.current && v.admitted, 'distribution', 'Cette distribution est fermée.')
  if (f.operation === 'proposer-rôle') {
    const who = uuid(f.destinataire)
    requireThat(
      v.power('atelier') &&
        (await accepted(db, id, who)) &&
        (await member(db, who)) &&
        ['rôle secondaire', 'identité masquée'].includes(f.genre),
      'distribution',
      'L’atelier propose un rôle à un participant confirmé.'
    )
    requireThat(
      !(await one(
        db,
        "SELECT FROM gn_roles WHERE event=$1 AND participant=$2 AND state IN ('proposé','accepté')",
        [id, who]
      )),
      'rôle',
      'Ce participant a déjà une proposition ou un rôle en cours.'
    )
    await db.query(
      'INSERT INTO gn_roles(id,event,participant,author,kind,name,brief) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [randomUUID(), id, who, a.id, f.genre, field(f, 'nom', 100), field(f, 'texte', 700)]
    )
  } else {
    const r = await one(db, 'SELECT * FROM gn_roles WHERE id=$1 AND event=$2 AND participant=$3', [
      uuid(f.role),
      id,
      a.id,
    ])
    requireThat(
      r && ['proposé', 'accepté'].includes(r.state),
      'rôle',
      'Cette carte de rôle est indisponible.'
    )
    const yes = f.choix === 'oui'
    requireThat(yes ? r.state === 'proposé' : f.choix === 'retirer', 'rôle', 'Choisissez votre réponse.')
    await db.query('UPDATE gn_roles SET state=$2 WHERE id=$1', [r.id, yes ? 'accepté' : 'retiré'])
  }
  return eventUrl(id, 'atelier')
}
export const stageNames = (db: Db, id: string) =>
  rows(db, "SELECT name,kind FROM gn_roles WHERE event=$1 AND state='accepté' ORDER BY name,id", [id])
