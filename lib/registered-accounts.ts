import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeHouseMemberSql, foundingHouse, houseAdministrationMandate, localMandates, houseCastingMandate, founderMandatesSql } from './house-mandates'
import {staffHouseDecision} from './staff-house-decision'
import { uuid } from './politics'
import {erasureLocked} from './account-erasure'

export const registeredAccountsPath = '/regie/inscrits'
export const houseMandateLabels = {
  recruter: 'Recrutement',
  hommage: 'Hommages',
  conseiller: 'Conseil',
  intendance: 'Intendance',
  héraut: 'Lignage et noblesse',
  [houseCastingMandate]: 'Casting de la Maison',
  [houseAdministrationMandate]: 'Administration de la Maison',
} satisfies Record<(typeof localMandates)[number] | typeof houseCastingMandate | typeof houseAdministrationMandate, string>
const managedMandates = [...localMandates, houseCastingMandate, houseAdministrationMandate] as const
export const registeredAccountsPageSize = 40
type HouseMandate = (typeof managedMandates)[number]
type Registration = {
  id: string; alias: string; email: string; verified: boolean; suspended: boolean; created_at: Date
  house: string | null; house_name: string | null; character_name: string | null
  active_member: boolean; founder_admin:boolean; admin: boolean
  house_roles: { role: HouseMandate; house: string; house_name: string }[]
}

export async function listRegisteredAccounts(db: Db, term: string, view: string, offset: number) {
  return rows<Registration>(db, `SELECT a.id,a.alias,a.email,a.verified,a.suspended,a.created_at,s.house,
    h.name AS house_name,p.sheet->>'nom' AS character_name,
    EXISTS(${activeHouseMemberSql.replace('$1','outer_account.id').replace('$2','outer_account.house')}) AS active_member,
    EXISTS(SELECT FROM (${founderMandatesSql}) founders WHERE founders.account=a.id AND founders.scope=s.house) founder_admin,
    EXISTS(SELECT 1 FROM mandates m WHERE m.account=a.id AND m.role='régie' AND m.scope='') AS admin,
    coalesce((SELECT jsonb_agg(jsonb_build_object('role',m.role,'house',mh.id,'house_name',mh.name) ORDER BY mh.name,m.role)
      FROM mandates m JOIN houses mh ON mh.id=m.scope WHERE m.account=a.id AND m.role=ANY($4::text[])), '[]') AS house_roles
    FROM accounts a LEFT JOIN seats s ON s.account=a.id LEFT JOIN houses h ON h.id=s.house
    LEFT JOIN people p ON p.account=a.id CROSS JOIN LATERAL (SELECT a.id,s.house) outer_account
    WHERE a.kind='player' AND (
      $2='tous' OR ($2='retires' AND a.suspended) OR
      ($2='attente' AND NOT a.suspended AND NOT a.verified) OR ($2='inscrits' AND NOT a.suspended)
    ) AND ($1='' OR strpos(lower(a.alias),lower($1))>0 OR strpos(lower(a.email),lower($1))>0
      OR strpos(lower(p.sheet->>'nom'),lower($1))>0)
    ORDER BY a.created_at DESC,a.id LIMIT ${registeredAccountsPageSize+1} OFFSET $3`, [term,view,offset,managedMandates])
}

export async function registeredAccountAction(db: Db, actor: Actor, form: Fields) {
  await permit(db, actor, 'régie')
  const account = field(form, 'compte', 36)
  const operation = field(form, 'operation', 24)
  const reason = field(form, 'motif', 1000, operation === 'retirer' || operation === 'restaurer')
  requireThat(uuid(account) && account !== actor.id, 'compte', 'Choisissez un autre compte joueur.')
  const target = await one(db, `SELECT a.suspended, EXISTS(
    SELECT 1 FROM mandates m WHERE m.account=a.id AND m.role='régie' AND m.scope=''
  ) AS admin FROM accounts a WHERE a.id=$1 AND a.kind='player' FOR UPDATE`, [account])
  requireThat(target && !target.admin, 'compte', 'Choisissez un compte joueur hors Régie.')

  if (operation === 'retirer' || operation === 'restaurer') {
    const suspended = operation === 'retirer'
    if (suspended) requireThat(form.confirmer === 'oui', 'confirmation', 'Confirmez le retrait du compte.')
    if(!suspended)requireThat(!await erasureLocked(db,account),'effacement','Ce compte est en cours d’effacement.')
    if (target.suspended === suspended) return
    await db.query('UPDATE accounts SET suspended=$2 WHERE id=$1', [account,suspended])
    await db.query('DELETE FROM sessions WHERE account=$1', [account])
    await audit(db, actor.id, 'régie.inscrits.'+operation, account, reason)
    return
  }

  requireThat(operation === 'accorder-mandat' || operation === 'revoquer-mandat',
    'action_inconnue', 'Choisissez une décision.')
  const house = field(form, 'maison', 90)
  const role = field(form, 'role', 30)
  requireThat(managedMandates.some(mandate=>mandate === role) && (role!==houseCastingMandate || foundingHouse(house)), 'mandat', 'Choisissez un mandat de Maison valide.')
  if(role===houseAdministrationMandate) {
    await db.query('SELECT id FROM houses WHERE id=$1 FOR UPDATE',[house])
    if(operation==='accorder-mandat') requireThat(!await one(db,'SELECT 1 FROM mandates WHERE role=$1 AND scope=$2 AND account<>$3',[role,house,account]),
      'mandat','Révoquez la désignation actuelle avant de choisir un nouvel administrateur.')
  }
  return staffHouseDecision(db,actor,account,house,role,operation==='accorder-mandat',reason)
}
