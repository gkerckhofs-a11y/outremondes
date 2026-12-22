import { allowed, one, requireThat, rows, type Actor, type Db } from './db'
import { materials, standardCapacity, warehouseExtra, type Material, type Resource } from './economy-rules'

export const houseAccount = (house: string) => 'maison:' + house
export const personalAccount = (person: string) => 'personne:' + person
export async function economyTest(db: Db) {
  return process.env.CAMPAIGN_KIND === 'test' && Boolean(await one(db, "SELECT 1 FROM campaign WHERE kind='test'"))
}
export const latestCycle = (db: Db) => one(db, `SELECT *,statement_timestamp()>=starts AND statement_timestamp()<ends AND state='ouvert' AS trading
  FROM eco_cycles ORDER BY number DESC LIMIT 1`)
export async function activeMember(db: Db, account: string) {
  return one(db, `SELECT p.id,p.house,p.skills,h.name,h.mode FROM people p JOIN accounts a ON a.id=p.account
    JOIN seats s ON s.account=a.id AND s.house=p.house JOIN houses h ON h.id=p.house
    WHERE a.id=$1 AND a.verified AND NOT a.suspended AND p.state='actif' AND s.state='actif'
    AND h.state IN ('historique','reconnu')`, [account])
}
export async function activeCivil(db:Db,account:string) {
  return await activeMember(db,account) ?? await one(db,"SELECT id,house,skills,'Sans Maison' name,NULL::text mode FROM independent_players WHERE account=$1",[account])
}
export async function authority(db: Db, a: Actor, house: string) {
  const member = await activeMember(db, a.id)
  if (member?.house !== house) return { manage: false, read: false }
  const lord = await one(db, `SELECT 1 FROM titles WHERE house=$1 AND person=$2 AND ended_at IS NULL`, [house, member.id])
  const manage = Boolean(lord || await allowed(db, a, 'intendance', house))
  return { manage, read: manage || await allowed(db, a, 'conseiller', house) }
}
export async function onDuty(db: Db, a: Actor, collective: boolean, trade = false) {
  const member = await (collective?activeMember:activeCivil)(db, a.id)
  requireThat(member, 'personnage', 'Un personnage actif est nécessaire.')
  if (collective) {
    requireThat((await authority(db, a, member.house)).manage, 'mandat', 'Un mandat d’intendance de cette Maison est nécessaire.')
    if (trade) requireThat(member.skills.includes('NEGOCE'), 'négoce', 'La vente pour une Maison demande la compétence Négoce.')
  }
  return { member, owner: collective ? houseAccount(member.house) : personalAccount(member.id) }
}
export async function openForOrders(db: Db, expected: number) {
  requireThat(await economyTest(db), 'campagne', 'Les opérations économiques ne sont pas ouvertes pour cette campagne.')
  const cycle = await latestCycle(db)
  requireThat(cycle?.trading && cycle.number === expected, 'cycle', 'Ce cycle ne reçoit plus d’opérations. Rechargez votre terminal.')
  return expected
}
export type Move = { asset: Resource | 'I'; units: number; from: string; to: string; fief?: string; arrival?: string }
export type JournalEntry = { id: string; cycle: number | null; kind: string; label: string; actor?: string; detail: Record<string, unknown> }
export async function recorded(db: Db, entry: JournalEntry) {
  const prior = await one(db, `SELECT kind=$2 AND cycle IS NOT DISTINCT FROM $3::integer AND actor IS NOT DISTINCT FROM $4::uuid AND detail=$5::jsonb AS same
    FROM eco_operations WHERE id=$1`, [entry.id, entry.kind, entry.cycle, entry.actor ?? null, JSON.stringify(entry.detail)])
  requireThat(!prior || prior.same, 'référence', 'Cette référence appartient à une autre opération.')
  return Boolean(prior)
}
export async function post(db: Db, entry: JournalEntry, moves: Move[]) {
  if (process.env.OUTRECIEL_NEXUS_V1==='1' && entry.kind!=='nexus-stase') await (await import('./nexus')).settleNexus(db)
  if (await recorded(db, entry)) return
  await db.query('INSERT INTO eco_operations(id,cycle,kind,label,actor,detail) VALUES($1,$2,$3,$4,$5,$6)',
    [entry.id, entry.cycle, entry.kind, entry.label, entry.actor ?? null, entry.detail])
  for (const [i, m] of moves.entries()) {
    requireThat(Number.isSafeInteger(m.units) && m.units >= 0, 'quantité', 'Quantité incorrecte.')
    if (m.units) await db.query('INSERT INTO eco_moves(operation,line,resource,quantity,debit,credit,fief,arrival_fief) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [entry.id, i + 1, m.asset, m.units, m.from, m.to, m.fief ?? null, m.arrival ?? null])
  }
}
export async function available(db: Db, owner: string, asset: Resource, fief?: string) {
  return Number((await one(db, 'SELECT available FROM eco_positions WHERE owner=$1 AND resource=$2 AND fief IS NOT DISTINCT FROM $3',
    [owner, asset, fief ?? null]))?.available ?? 0)
}
export async function storage(db: Db, fief: string, cycle: number) {
  const used = { V: 0, A: 0, N: 0 }
  for (const r of await rows(db, `SELECT resource,sum(total) AS amount FROM eco_balances WHERE fief=$1
    AND owner NOT LIKE 'source:%' AND owner NOT LIKE 'puits:%' AND owner NOT LIKE 'transit:%' GROUP BY resource`, [fief]))
    used[r.resource as Material] = Number(r.amount)
  const warehouse = await one(db, `SELECT 1 FROM eco_buildings WHERE fief=$1 AND kind='entrepôt' AND NOT damaged AND active_from<=$2`, [fief, cycle])
  const cap = { ...standardCapacity }
  if (warehouse) for (const key of materials) cap[key] += warehouseExtra
  return { used, cap }
}
export async function holdings(db: Db, owner: string) {
  return rows<{resource:Resource;fief:string|null;name:string|null;total:string;reserved:string;available:string}>(db, `SELECT p.resource,p.fief,f.name,p.total,p.reserved,p.available
    FROM eco_positions p LEFT JOIN fiefs f ON f.id=p.fief WHERE p.owner=$1 AND p.total>0 ORDER BY f.name,p.resource`, [owner])
}
export async function checkBooks(db: Db, cycle: number) {
  const difference = await one(db, `WITH issued AS (
    SELECT resource,sum(CASE WHEN debit LIKE 'source:%' THEN quantity::bigint ELSE 0 END)-
      sum(CASE WHEN credit LIKE 'puits:%' THEN quantity::bigint ELSE 0 END) AS net FROM eco_moves GROUP BY resource
  ), held AS (
    SELECT resource,sum(total) AS net FROM eco_balances WHERE owner NOT LIKE 'source:%' AND owner NOT LIKE 'puits:%' GROUP BY resource
  ) SELECT issued.resource FROM issued LEFT JOIN held USING(resource) WHERE issued.net<>coalesce(held.net,0) LIMIT 1`)
  requireThat(!difference, 'bilan', 'Le total des avoirs ne correspond pas aux créations et consommations du registre.')
  const negative = await one(db, `SELECT owner FROM eco_positions WHERE owner NOT LIKE 'source:%' AND owner NOT LIKE 'puits:%'
    AND (available<0 OR total<0) LIMIT 1`)
  const missing = await one(db, `SELECT 1 FROM eco_reserves r WHERE NOT EXISTS (SELECT FROM eco_balances b
    WHERE b.owner=r.owner AND b.resource=r.resource AND b.fief IS NOT DISTINCT FROM r.fief) LIMIT 1`)
  requireThat(!negative && !missing, 'bilan', 'Le registre comporte un solde ou une réservation sans couverture.')
  const overflow = await rows(db, `SELECT b.fief,b.resource,sum(b.total)::int AS units,
    coalesce(bool_or(w.active_from<=$1 AND NOT w.damaged),false) AS warehouse
    FROM eco_balances b LEFT JOIN eco_buildings w ON w.fief=b.fief AND w.kind='entrepôt'
    WHERE b.fief IS NOT NULL AND b.owner NOT LIKE 'source:%' AND b.owner NOT LIKE 'puits:%' AND b.owner NOT LIKE 'transit:%'
    GROUP BY b.fief,b.resource`, [cycle])
  for (const d of overflow) requireThat(d.units <= standardCapacity[d.resource as Material] + (d.warehouse ? warehouseExtra : 0),
    'bilan', 'Le dépôt ' + d.fief + ' dépasse sa capacité.')
}
export type TitledWorld = {
  id:string; name:string; holder:string; controller:string|null; ancestral:string|null;
  reserved_for:string|null; opening:string|null; profile:string|null; since:Date|null; dated:boolean; reference:boolean
}
// Reference follows the oldest title still held, including during an occupation.
export async function titledWorlds(db: Db) {
  return rows<TitledWorld>(db, `WITH deeds AS (
    SELECT f.id,f.name,f.holder,f.controller,f.ancestral,f.reserved_for,
      CASE WHEN EXISTS(SELECT FROM frontier_colonies_v51 p WHERE p.world=f.id AND p.state='investie')
        THEN 'ouvert' ELSE w.opening END opening,coalesce(w.profile,r.profile) profile,
      coalesce(a.created_at,r.title_since) since FROM fiefs f
    JOIN houses h ON h.id=f.holder AND h.state IN ('historique','reconnu')
    LEFT JOIN welcome_worlds w ON w.fief=f.id
    LEFT JOIN eco_world_records r ON r.fief=f.id AND r.house=f.holder
    LEFT JOIN acts a ON a.kind='investiture' AND a.house=f.holder AND a.details->>'planète'=f.id
  ) SELECT *,bool_and(since IS NOT NULL) OVER (PARTITION BY holder) AS dated,
    row_number() OVER (PARTITION BY holder ORDER BY since NULLS LAST,id)=1 AS reference
    FROM deeds ORDER BY holder,since NULLS LAST,id`)
}
