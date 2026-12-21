import { one, rows, requireThat, type Db, type Actor } from './db'
import { activePlayer } from './politics'
import { economyTest } from './economy-ledger'
export type GuestActor = Actor & {
  person: string
  house: string|null
  name: string
}
export async function activeGuest(db: Db, a: Actor): Promise<GuestActor> {
  requireThat(await economyTest(db), 'campagne', 'Cette rencontre appartient à la campagne d’essai.')
  const m = await activePlayer(db, a.id)
  requireThat(m, 'personnage', 'Un personnage actif est nécessaire.')
  return { ...a, person: m.person, house: m.house, name: m.name }
}
export const eventRecord = (db: Db, id: string) =>
  one(
    db,
    `SELECT r.*,e.*,p.sheet->>'nom' AS host_name,p.sheet->>'formeAdresse' AS address,EXISTS(SELECT FROM titles t WHERE t.person=p.id AND t.house=h.id AND t.ended_at IS NULL) AS titled,h.id AS host_house,h.name AS house_name,h.image,
  e.ends_at>statement_timestamp() AS current,r.starts_at<=statement_timestamp() AS begun,
  EXISTS(SELECT FROM rp_event_editions_v51 v WHERE v.event=e.event) AS managed_rp
  FROM gn_events e JOIN social_receptions r ON r.id=e.event JOIN people p ON p.account=r.host JOIN houses h ON h.id=e.house_scope WHERE r.id=$1`,
    [id]
  )
export async function eventAccess(db: Db, a: GuestActor, id: string) {
  const e = await eventRecord(db, id)
  if (!e) return
  if (e.managed_rp && !await one(db, 'SELECT 1 FROM rp_adult_attestations_v51 WHERE account=$1', [a.id])) return
  const host = e.host === a.id
  const reply = (
    await one(db, 'SELECT reply FROM social_guests WHERE reception=$1 AND guest=$2', [id, a.id])
  )?.reply as string | undefined
  const powers = await rows(
    db,
    'SELECT scope FROM gn_delegations WHERE event=$1 AND account=$2 AND active AND until_at>now()',
    [id, a.id]
  )
  const scopes = new Set<string>(powers.map((x) => x.scope))
  const admitted = host || reply === 'accepté'
  const inHouse = Boolean(a.house && e.host_house === a.house)
  if (
    (e.state === 'brouillon' && !host) ||
    (!host &&
      !reply &&
      !(
        ((e.state === 'publié' && e.current) || (e.managed_rp && (
          (e.state==='clos' || (e.state==='publié' && !e.current)) && e.audience==='ouverte' ||
          e.state==='annulé' && await one(db,'SELECT 1 FROM rp_event_interests_v51 WHERE event=$1 AND person=$2',[id,a.person])
        ))) &&
        (e.audience === 'ouverte' || (e.audience === 'maison' && inHouse))
      ))
  )
    return
  const live = e.state === 'publié' && !e.cancelled
  const power = (scope: string) => host || (admitted && scopes.has(scope))
  return { e, host, reply, admitted, live, power, scopes }
}
export async function access(db: Db, a: GuestActor, id: string) {
  const v = await eventAccess(db, a, id)
  requireThat(v, 'rencontre', 'Rencontre indisponible.')
  return v
}
export type EventView = Awaited<ReturnType<typeof access>>
export function version(want: string, actual: number) {
  requireThat(
    Number(want) === actual,
    'version',
    'Cette fiche a changé. Rechargez-la avant de confirmer.'
  )
}
export function whole(s: string | undefined, min: number, max: number) {
  const n = Number(s)
  requireThat(
    s !== undefined && /^\d+$/.test(s) && Number.isSafeInteger(n) && n >= min && n <= max,
    'nombre',
    'Nombre hors des limites annoncées.'
  )
  return n
}
export async function instant(db: Db, s: string) {
  requireThat(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s || ''),
    'horaire',
    'Choisissez une date et une heure de Bruxelles.'
  )
  const x = new Date(s + ':00Z')
  requireThat(
    Number.isFinite(x.getTime()) && x.toISOString().slice(0, 16) === s,
    'horaire',
    'Date ou heure invalide.'
  )
  const r = await one(
    db,
    `SELECT t, to_char(t AT TIME ZONE 'Europe/Brussels','YYYY-MM-DD"T"HH24:MI')=$1::text AND to_char((t-interval '1 hour') AT TIME ZONE 'Europe/Brussels','YYYY-MM-DD"T"HH24:MI')<>$1::text AS matches FROM
    (SELECT $1::text::timestamp AT TIME ZONE 'Europe/Brussels' AS t) x`,
    [s]
  )
  requireThat(
    r?.matches,
    'horaire',
    'Cette heure de Bruxelles est absente ou répétée lors du changement d’heure. Choisissez un autre horaire.'
  )
  return r.t as Date
}
