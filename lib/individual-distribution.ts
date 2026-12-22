import {activeHouseMemberSql} from './house-mandates'
import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, houseAccount, personalAccount, post } from './economy-ledger'
import { individualModule, requireIndividualModule } from './individual-modules'
import { amount, uuid } from './professional'

const maximumCredits = 2_147_483_647
const argentier = 'BANQUIER_COURTIER'

type OfficeHolder = { person: string; house: string; houseName: string } & (
  { role: 'titulaire'; limit: null } | { role: 'argentier'; limit: number }
)
type Payment = { person: string; amount: number }
type Proposal = { reason: string; payments: Payment[]; total: number }
type TemplateView = Proposal & { id: string; name: string; version: number; updatedAt: Date }
type Template = TemplateView & { house: string; active: boolean }
type Distribution = {
  id: string
  cycle: number
  version: number
  state: 'brouillon' | 'versée' | 'annulée'
  author: string
  reason: string
  total: number
  executed_by: string | null
}
type DraftView = Omit<Distribution, 'executed_by'> & {
  authorName: string
  executedByName: string | null
  executedAt: Date | null
  payments: (Payment & { name: string })[]
}

async function holder(db: Db, a: Actor): Promise<OfficeHolder | null> {
  const member = await one<{ person: string; house: string; houseName: string; titular: boolean; cycle_cap: number | null }>(
    db,
    `SELECT p.id AS person,p.house,h.name AS "houseName",
       EXISTS(SELECT 1 FROM titles t WHERE t.house=p.house AND t.person=p.id AND t.ended_at IS NULL) titular,
       d.cycle_cap
     FROM pro_players p JOIN houses h ON h.id=p.house
     LEFT JOIN individual_distribution_delegations d
       ON d.house=p.house AND d.person=p.id AND d.active AND p.profession=$2
     WHERE p.account=$1`,
    [a.id, argentier],
  )
  if (!member||!await one(db,activeHouseMemberSql,[a.id,member.house])) return null
  const { person, house, houseName, titular, cycle_cap } = member
  if (titular) return { person, house, houseName, role: 'titulaire', limit: null }
  return cycle_cap === null ? null : { person, house, houseName, role: 'argentier', limit: cycle_cap }
}

export async function administrationDue(db: Db, cycle: number, house?: string) {
  return rows<{ fief: string; house: string }>(db, `SELECT detail->>'fief' fief,detail->>'house' house
    FROM eco_operations WHERE kind='production' AND cycle=$1 AND detail->>'profile'='Stratégique stérile'
    AND detail->>'reference'='false' AND detail->>'occupied'='false' AND ($2::text IS NULL OR detail->>'house'=$2)
    ORDER BY fief`, [cycle, house ?? null])
}

async function creditOverview(db: Db, house: string, cycle: number) {
  const owner = houseAccount(house)
  const balance = await available(db, owner, 'C')
  // Each escrow funded by a treasury has one payer. Its balance is already outside the treasury.
  const escrow = await one<{ reserved: string }>(db, `SELECT coalesce(sum(b.total),0)::text AS reserved FROM eco_balances b
    WHERE b.resource='C' AND b.owner LIKE 'séquestre:%' AND b.total>0 AND EXISTS(
      SELECT 1 FROM eco_moves m WHERE m.resource='C' AND m.debit=$1 AND m.credit=b.owner
    )`, [owner])
  const operations = await one<{ revenue: string }>(db, `SELECT
      coalesce(sum(CASE WHEN m.credit=$1 THEN m.quantity::bigint WHEN m.debit=$1 THEN -m.quantity::bigint END),0)::text AS revenue
    FROM eco_operations o JOIN eco_moves m ON m.operation=o.id AND m.resource='C'
      AND (m.credit=$1 OR m.debit=$1)
    WHERE o.cycle=$2 AND o.kind IN ('production','aide-accueil','impôt-féodal','contribution-impériale','tribut')`, [owner, cycle])
  const priorityCharges = (await administrationDue(db, cycle, house)).length
  return {
    available: balance,
    reserved: Number(escrow?.reserved ?? 0),
    revenue: Number(operations?.revenue ?? 0),
    priorityCharges,
    distributable: Math.max(0, balance - priorityCharges),
  }
}

async function paid(db: Db, house: string, cycle: number, delegate: string | null) {
  const total = await one<{ total: string }>(db, `SELECT coalesce(sum(total),0)::text AS total
    FROM individual_distributions WHERE house=$1 AND cycle=$2 AND state='versée'
    AND ($3::uuid IS NULL OR (executed_by=$3 AND executed_role='argentier'))`, [house, cycle, delegate])
  return Number(total?.total ?? 0)
}

export async function distributionDelegates(db:Db,house:string,cycle:number){
  const delegates=await rows<{person:string;name:string;limit:number;active:boolean;account:string|null}>(db,`
    SELECT d.person,coalesce(nullif(p.sheet->>'nom',''),'Personnage') name,d.cycle_cap AS "limit",d.active,p.account
    FROM individual_distribution_delegations d JOIN people p ON p.id=d.person
    WHERE d.house=$1 ORDER BY name,d.person`,[house])
  const result=[]
  for(const {account,...d} of delegates){
    const used=account&&d.active?await paid(db,house,cycle,account):0
    result.push({...d,used,remaining:Math.max(0,d.limit-used)})
  }
  return result
}

export async function distributionOffice(db: Db, a: Actor) {
  const active = await individualModule(db, 'distribution')
  if (!active) return null
  const scope = await holder(db, a)
  if (!scope) return null
  const { house, houseName, role, limit } = scope
  const { cycle } = active
  const [credit, distributed, handled, recipients, delegates, drafts, templates] = await Promise.all([
    creditOverview(db, house, cycle),
    paid(db, house, cycle, null),
    limit === null ? Promise.resolve(0) : paid(db, house, cycle, a.id),
    rows<{ id: string; name: string; profession: string | null }>(db,
      'SELECT id,name,profession FROM pro_players WHERE house=$1 ORDER BY name,id', [house]),
    role === 'titulaire'
      ? distributionDelegates(db,house,cycle)
      : Promise.resolve([]),
    rows<DraftView>(db, `SELECT d.id,d.cycle,d.version,d.state,d.author,d.reason,d.total,d.executed_at AS "executedAt",
      coalesce(nullif(a.sheet->>'nom',''),'Personnage') AS "authorName",
      CASE WHEN d.executed_by IS NOT NULL THEN coalesce(nullif(e.sheet->>'nom',''),'Personnage') END AS "executedByName",
      (SELECT jsonb_agg(jsonb_build_object('person',l.person,'amount',l.amount,
        'name',coalesce(nullif(p.sheet->>'nom',''),'Personnage')) ORDER BY p.sheet->>'nom',l.person)
        FROM individual_distribution_lines l JOIN people p ON p.id=l.person WHERE l.distribution=d.id) AS payments
      FROM individual_distributions d LEFT JOIN people a ON a.account=d.author
      LEFT JOIN people e ON e.account=d.executed_by WHERE d.house=$1
      ORDER BY d.cycle DESC,d.updated_at DESC,d.id`, [house]),
    rows<TemplateView>(db, `SELECT id,name,reason,total,payments,version,updated_at AS "updatedAt"
      FROM individual_distribution_templates WHERE house=$1 AND active ORDER BY lower(name),id`, [house]),
  ])
  return {
    house, houseName, role, cycle, ...credit, distributed, recipients, delegates, drafts, templates,
    mandateLimit:limit,mandateRemaining: limit === null ? null : Math.max(0, limit - handled),
  }
}

function formPayments(f: Fields) {
  const payments: Payment[] = []
  for (const [key, value] of Object.entries(f)) {
    if (!key.startsWith('montant_') || !value.trim()) continue
    const person = uuid(key.slice('montant_'.length)).toLowerCase()
    const units = amount(value.trim(), maximumCredits)
    if (units) payments.push({ person, amount: units })
  }
  payments.sort((a, b) => a.person.localeCompare(b.person))
  requireThat(new Set(payments.map((entry) => entry.person)).size === payments.length,
    'bénéficiaires', 'Indiquez un seul montant par bénéficiaire.')
  const total = payments.reduce((sum, entry) => sum + entry.amount, 0)
  requireThat(total > 0 && total <= maximumCredits, 'montant', 'Indiquez un total positif de crédits impériaux.')
  return { payments, total, reason: field(f, 'motif', 500) }
}

async function eligibleRecipients(db: Db, house: string, payments: Payment[]) {
  const people = await rows<{ id: string; account: string }>(db,
    'SELECT id,account FROM pro_players WHERE house=$1 AND id=ANY($2::uuid[])',
    [house, payments.map((payment) => payment.person)])
  requireThat(people.length === payments.length, 'bénéficiaires', 'Tous les bénéficiaires doivent encore être membres actifs de la Maison.')
  return people
}

async function draftPayments(db: Db, id: string) {
  return rows<Payment>(db, 'SELECT person,amount FROM individual_distribution_lines WHERE distribution=$1 ORDER BY person', [id])
}

async function changeDelegate(db: Db, a: Actor, scope: OfficeHolder, f: Fields) {
  requireThat(scope.role === 'titulaire', 'mandat', 'Le chef de Maison doit décider de cette délégation.')
  const person = uuid(f.personne)
  const reason = field(f, 'motif', 500)
  if (f.operation === 'révoquer') {
    const removed = await one(db, `UPDATE individual_distribution_delegations SET active=false,actor=$3,updated_at=statement_timestamp()
      WHERE house=$1 AND person=$2 AND active RETURNING person`, [scope.house, person, a.id])
    if (removed) await audit(db, a.id, 'distribution.révoquer', person, scope.house + ' · ' + reason)
    return
  }
  const limit = amount(field(f, 'plafond', 10), maximumCredits)
  requireThat(limit > 0, 'plafond', 'Le plafond par cycle doit être positif.')
  const candidate=await one(db,'SELECT account FROM pro_players WHERE id=$1 AND house=$2 AND profession=$3',[person,scope.house,argentier])
  requireThat(candidate&&candidate.account!==a.id&&await one(db,activeHouseMemberSql,[candidate.account,scope.house]), 'mandat', 'Seul un Argentier actif de cette Maison peut recevoir cette délégation.')
  await db.query(`INSERT INTO individual_distribution_delegations(house,person,cycle_cap,actor)
    VALUES($1,$2,$3,$4) ON CONFLICT(house,person) DO UPDATE
    SET cycle_cap=EXCLUDED.cycle_cap,active=true,actor=EXCLUDED.actor,updated_at=statement_timestamp()`,
    [scope.house, person, limit, a.id])
  await audit(db, a.id, 'distribution.déléguer', person, scope.house + ' · ' + limit + ' C par cycle · ' + reason)
}

function samePayments(left: Payment[], right: Payment[]) {
  return left.length === right.length && left.every((payment, index) =>
    payment.person === right[index].person && payment.amount === right[index].amount,
  )
}

async function prepare(
  db: Db, a: Actor, scope: OfficeHolder, cycle: number, id: string,
  { reason, payments, total }: Proposal, expectedVersion?: string, previous?: Distribution,
) {
  await eligibleRecipients(db, scope.house, payments)
  if (previous) {
    requireThat(previous.state === 'brouillon', 'distribution', 'Cette distribution est close.')
    const current = await draftPayments(db, id)
    if (previous.reason === reason && samePayments(current, payments)) return
    requireThat(previous.version === Number(expectedVersion), 'version', 'Relisez la dernière version de la distribution.')
    await db.query(`UPDATE individual_distributions SET reason=$2,total=$3,version=version+1,updated_at=statement_timestamp()
      WHERE id=$1`, [id, reason, total])
    await db.query('DELETE FROM individual_distribution_lines WHERE distribution=$1', [id])
  } else {
    await db.query('INSERT INTO individual_distributions(id,house,cycle,author,reason,total) VALUES($1,$2,$3,$4,$5,$6)',
      [id, scope.house, cycle, a.id, reason, total])
  }
  await db.query(`INSERT INTO individual_distribution_lines(distribution,person,amount)
    SELECT $1,p.person,p.amount FROM jsonb_to_recordset($2::jsonb) AS p(person uuid,amount int)`,
    [id, JSON.stringify(payments)])
  await audit(db, a.id, 'distribution.préparer', id, reason)
}

async function selectedTemplate(db: Db, house: string, rawId: string) {
  const id = uuid(rawId).toLowerCase()
  const found = await one<Template>(db, `SELECT id,house,name,reason,total,payments,version,active,updated_at AS "updatedAt"
    FROM individual_distribution_templates WHERE id=$1 FOR UPDATE`, [id])
  requireThat(!found || (found.house === house && found.active), 'modèle', 'Ce modèle est indisponible.')
  return { id, found }
}

async function saveTemplate(db: Db, a: Actor, scope: OfficeHolder, source: Distribution, f: Fields) {
  requireThat(source.state === 'brouillon',
    'version', 'Relisez un brouillon courant avant d’enregistrer un modèle.')
  const { id, found } = await selectedTemplate(db, scope.house, f.modele)
  const name = field(f, 'nom', 80)
  const payments = await draftPayments(db, source.id)
  await eligibleRecipients(db, scope.house, payments)
  if (found && found.name === name && found.reason === source.reason && samePayments(found.payments, payments)) return
  requireThat(!found || found.version === Number(f.version_modele),
    'version', 'Relisez la dernière version de ce modèle.')
  requireThat(!await one(db, `SELECT 1 FROM individual_distribution_templates
    WHERE house=$1 AND active AND lower(name)=lower($2) AND id<>$3`, [scope.house, name, id]),
  'modèle', 'Ce nom désigne déjà un modèle de votre Maison.')
  const saved = await one(db, `INSERT INTO individual_distribution_templates(id,house,name,reason,payments,total,updated_by)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET
    name=EXCLUDED.name,reason=EXCLUDED.reason,payments=EXCLUDED.payments,total=EXCLUDED.total,
    version=individual_distribution_templates.version+1,updated_by=EXCLUDED.updated_by,updated_at=statement_timestamp()
    WHERE individual_distribution_templates.house=EXCLUDED.house AND individual_distribution_templates.active
      AND individual_distribution_templates.version=$8::int RETURNING id`,
  [id, scope.house, name, source.reason, JSON.stringify(payments), source.total, a.id, found?.version ?? null])
  requireThat(saved, 'version', 'Relisez la dernière version de ce modèle.')
  await audit(db, a.id, 'distribution.enregistrer-modèle', id, name)
}

async function currentTemplate(db: Db, house: string, f: Fields) {
  const { found } = await selectedTemplate(db, house, f.modele)
  requireThat(found && found.version === Number(f.version_modele), 'version', 'Relisez la dernière version de ce modèle.')
  return found
}

export async function distributionAction(db: Db, a: Actor, f: Fields) {
  const requestedCycle = amount(f.cycle, maximumCredits)
  requireThat(requestedCycle > 0, 'cycle', 'Choisissez un cycle courant.')
  const { cycle } = await requireIndividualModule(db, 'distribution', requestedCycle)
  const scope = await holder(db, a)
  requireThat(scope, 'mandat', 'La distribution revient au chef de Maison ou à l’Argentier mandaté de la Maison.')
  if (f.operation === 'déléguer' || f.operation === 'révoquer') return changeDelegate(db, a, scope, f)
  if (f.operation === 'retirer-modèle') {
    const template = await currentTemplate(db, scope.house, f)
    await db.query(`UPDATE individual_distribution_templates SET active=false,version=version+1,
      updated_by=$2,updated_at=statement_timestamp() WHERE id=$1`, [template.id, a.id])
    await audit(db, a.id, 'distribution.retirer-modèle', template.id, template.name)
    return
  }
  requireThat(['préparer', 'confirmer', 'annuler', 'enregistrer-modèle', 'charger-modèle'].includes(f.operation),
    'distribution', 'Action de distribution inconnue.')

  const id = uuid(f.id).toLowerCase()
  const existing = await one<Distribution & { house: string }>(db, `SELECT id,house,cycle,version,state,author,reason,total,executed_by
    FROM individual_distributions WHERE id=$1 FOR UPDATE`, [id])
  requireThat(!existing || (existing.house === scope.house && existing.cycle === cycle
    && (existing.author === a.id || scope.role === 'titulaire')),
  'distribution', 'Cette distribution est indisponible.')
  if (f.operation === 'préparer') return prepare(db, a, scope, cycle, id, formPayments(f), f.version, existing)
  if (f.operation === 'charger-modèle') {
    const template = await currentTemplate(db, scope.house, f)
    return prepare(db, a, scope, cycle, id, template, undefined, existing)
  }
  requireThat(existing && existing.version === Number(f.version), 'version', 'Relisez la dernière version de la distribution.')
  if (f.operation === 'enregistrer-modèle') return saveTemplate(db, a, scope, existing, f)

  if (f.operation === 'annuler') {
    if (existing.state === 'annulée') return
    requireThat(existing.state === 'brouillon', 'distribution', 'Une distribution versée ne peut pas être annulée.')
    await db.query("UPDATE individual_distributions SET state='annulée',updated_at=statement_timestamp() WHERE id=$1", [id])
    await audit(db, a.id, 'distribution.annuler', id, existing.reason)
    return
  }
  if (existing.state === 'versée' && existing.executed_by === a.id) return
  requireThat(existing.state === 'brouillon', 'distribution', 'Cette distribution est close.')
  const payments = await draftPayments(db, id)
  requireThat(payments.reduce((sum, payment) => sum + payment.amount, 0) === existing.total,
    'distribution', 'Le total ne correspond plus aux montants inscrits.')
  const recipients = await eligibleRecipients(db, scope.house, payments)
  if (scope.limit !== null) {
    const committed = await paid(db, scope.house, cycle, a.id)
    requireThat(committed + existing.total <= scope.limit, 'plafond', 'Le plafond de la délégation pour ce cycle est dépassé.')
  }
  const priorityCharges = (await administrationDue(db, cycle, scope.house)).length
  requireThat(await available(db, houseAccount(scope.house), 'C') - priorityCharges >= existing.total,
    'provision', 'La trésorerie disponible après les engagements prioritaires ne couvre pas ce versement.')
  await post(db, {
    id: 'distribution/' + id, cycle, kind: 'distribution', actor: a.id, label: 'Distribution de la Maison',
    detail: { house: scope.house, version: existing.version, reason: existing.reason, authority: scope.role, payments, priorityCharges },
  }, payments.map((payment) => ({
    asset: 'C', units: payment.amount, from: houseAccount(scope.house), to: personalAccount(payment.person),
  })))
  await db.query(`UPDATE individual_distributions SET state='versée',executed_by=$2,executed_role=$3,
    executed_at=statement_timestamp(),updated_at=statement_timestamp() WHERE id=$1`, [id, a.id, scope.role])
  const accounts = new Map(recipients.map((person) => [person.id, person.account]))
  for (const payment of payments) {
    await notify(db, accounts.get(payment.person)!, scope.houseName + ' vous a versé ' + payment.amount + ' C.')
  }
  await audit(db, a.id, 'distribution.confirmer', id, existing.reason)
}
