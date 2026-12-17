import { allowed, one, requireThat, type Actor, type Db } from './db'
import { activeHouseMemberSql, foundingHouse, houseAdministrationMandate, launchEnabled } from './feudal-v54'
import { ducalRefs } from './dynasty-import'

import { houseCastingMandate } from './house-mandates'
export { houseCastingMandate }
// Références de l’édition 612 : maison impériale immédiate et personnages réservés à la Cour.
const imperialRefs = new Set(['AE1','AE3','AE4','AE5','AE6','VA2','SE2','KR2'])
export function castingOfficeKind(ref: string, titleHolder = false) {
  if (titleHolder || ducalRefs.has(ref)) return 'ducal'
  return imperialRefs.has(ref) ? 'imperial' : 'maison'
}

export async function canManageHouseCasting(db: Db, actor: Actor, house: string) {
  return foundingHouse(house) && await launchEnabled(db) &&
    (await allowed(db,actor,houseCastingMandate,house) || await allowed(db,actor,houseAdministrationMandate,house)) &&
    Boolean(await one(db,activeHouseMemberSql,[actor.id,house]))
}

export async function lockCastingEmail(db: Db, email: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('casting-canonique/'||$1,0))", [email])
}

export function pendingCanonicalInvitation(db: Db, account: string) {
  return one<{id:string; name:string; house_name:string; preapproved:boolean; canonical_accepted_at:Date|null}>(db, `
    SELECT i.id,p.sheet->>'nom' name,h.name house_name,i.canonical_approved_by IS NOT NULL preapproved,i.canonical_accepted_at
    FROM accounts a JOIN invitations i ON i.email=a.email
    JOIN dynasty_roles d ON d.candidate=i.canonical_role
    JOIN people p ON p.id=d.person JOIN houses h ON h.id=i.house
    WHERE a.id=$1 AND i.used_by IS NULL AND NOT i.revoked AND i.expires>now()`, [account])
}

export async function requireNoCanonicalReservation(db: Db, account: string) {
  const identity = await one<{email:string}>(db, 'SELECT email FROM accounts WHERE id=$1 FOR UPDATE', [account])
  if (!identity) return
  await lockCastingEmail(db, identity.email)
  requireThat(!await pendingCanonicalInvitation(db, account), 'casting',
    'Un personnage canonique vous est réservé. Retrouvez votre invitation dans votre parcours.')
}
