import { auraEnabled } from './aura'
import { one, permit, requireThat, rows, type Actor, type Db } from './db'

// Every figure is derived from the immutable journal or from its reservations.
// This register is restricted to the Régie; the player views never call it.
export async function auraOffice(db:Db,actor:Actor) {
  await permit(db,actor,'régie')
  requireThat(await auraEnabled(db),'aura_inactive','L’Aura n’est pas encore ouverte.')
  const flows=await one(db,`SELECT
      coalesce(sum(quantity::bigint) FILTER(WHERE debit LIKE 'source:%'),0)::text created,
      coalesce(sum(quantity::bigint) FILTER(WHERE credit LIKE 'puits:%'),0)::text consumed,
      coalesce(sum(quantity::bigint) FILTER(WHERE debit LIKE 'personne:%' AND credit LIKE 'personne:%'),0)::text transferred
      FROM eco_moves WHERE resource='I'`)
  const holders=await one(db,`SELECT count(*)::int people,coalesce(sum(b.total),0)::text held,
      coalesce(sum(coalesce(r.reserved,0)),0)::text reserved
      FROM eco_balances b
      LEFT JOIN eco_reserves r ON r.owner=b.owner AND r.fief IS NOT DISTINCT FROM b.fief AND r.resource=b.resource
      WHERE b.resource='I' AND b.fief IS NULL AND b.owner LIKE 'personne:%' AND b.total>0`)
  const concentrations=await rows(db,`SELECT p.id,p.sheet->>'nom' name,h.name house,b.total::text aura
      FROM eco_balances b JOIN people p ON b.owner='personne:'||p.id::text
      JOIN houses h ON h.id=p.house
      WHERE b.resource='I' AND b.fief IS NULL AND b.total>0
      ORDER BY b.total DESC,p.id LIMIT 10`)
  const duties=await rows(db,`SELECT p.sheet->>'nom' AS name,f.person,f.cycle,f.action,f.reference,f.points,c.state AS cycle_state,
    EXISTS(SELECT FROM eco_operations o WHERE o.id='aura/attribution/fonction/'||f.person||'/'||f.cycle) AS awarded
    FROM official_duty_facts_v51 f JOIN people p ON p.id=f.person JOIN eco_cycles c ON c.number=f.cycle
    ORDER BY f.cycle DESC,f.recorded_at DESC,f.person LIMIT 25`)
  return {flows:flows!,holders:holders!,concentrations,duties}
}
