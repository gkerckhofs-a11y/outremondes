import { allowed, audit, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { foundingNetwork, makeNetwork, type ChartSystem } from './gate-network'
import { registeredSystemId } from './stellar-register'

// Never cache a chart across requests. A publication and an attestation are separate acts.
export async function publishedNetwork(db: Db) {
  const regions = await rows<{name:string;x:number;y:number;links:string[]}>(db, `
    WITH visible AS (
      SELECT * FROM marches_public_systems s WHERE $1 OR EXISTS (
        SELECT FROM marches_places p WHERE p.system_name=s.name AND (p.initial
          OR EXISTS(SELECT FROM frontier_battle_charters_v51 c WHERE c.world=p.world AND c.discovery IS NOT NULL))
      )
    )
    SELECT s.*, ARRAY(
      SELECT n.name FROM marches_links l JOIN visible n
        ON n.name = CASE WHEN l.a=s.name THEN l.b ELSE l.a END
      WHERE s.name IN (l.a,l.b) AND l.opened_at IS NOT NULL ORDER BY n.name
    ) AS links FROM visible s ORDER BY s.name`, [process.env.OUTRECIEL_V51_COLLECTIVE==='1'])
  if (!regions.length) return foundingNetwork
  const chart: ChartSystem[] = regions.map(({name,x,y,links}) => ({
    name, id: registeredSystemId(name), anchor: {x,y}, links
  }))
  return makeNetwork(chart)
}

// Detached systems have an Atlas position, but no access to the transport network.
export async function transportNetwork(db: Db) {
  const chart = await publishedNetwork(db)
  if (chart === foundingNetwork) return chart
  const served = new Set(['solance'])
  for (const id of served) for (const peer of chart.neighbours.get(id) ?? []) served.add(peer)
  return makeNetwork(chart.systems.filter(s => served.has(s.id)))
}
export const canAttest = async (db:Db,a:Actor) =>
  await allowed(db,a,'régie') || await allowed(db,a,'réserver-passage','passeurs')

export async function pendingPassages(db:Db,a:Actor) {
  if (!await canAttest(db,a)) return []
  const chart = await publishedNetwork(db)
  const names = chart.systems.map(s=>s.name)
  return rows<{a:string;b:string}>(db,`SELECT a,b FROM marches_links
    WHERE opened_at IS NULL AND a=ANY($1) AND b=ANY($1) ORDER BY a,b`,[names])
}
export async function attestPassage(db: Db, a: Actor, f: Fields) {
  const link = (await pendingPassages(db,a)).find(l=>l.a===f.depart && l.b===f.arrivee)
  requireThat(link && f.confirmer==='oui','porte','Cette correspondance ne peut pas être homologuée.')
  const changed = await one(db,`UPDATE marches_links SET opened_at=now(),registrar=$3
    WHERE a=$1 AND b=$2 AND opened_at IS NULL RETURNING a`,[link.a,link.b,a.id])
  requireThat(changed,'porte','Cette liaison est déjà homologuée.')
  await audit(db,a.id,'passeurs.homologuer',link.a,link.b)
}
