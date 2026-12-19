import {one,type Db} from './db'

// A visit lasts 30 minutes. Reading the guide, prefetching and reloading
// the home page must not consume the previous recap.
export async function markNexusVisit(db:Db,account:string){
  await db.query(`INSERT INTO events(actor,action,target)
    SELECT $1::uuid,'nexus.visite',p.id::text FROM people p
    WHERE p.account=$1 AND p.state='actif' AND NOT EXISTS (
      SELECT 1 FROM events e WHERE e.target=p.id::text AND e.actor=$1
      AND e.action='nexus.visite' AND e.created_at>now()-interval '30 minutes')`,[account])
}
export async function nexusReturn(db:Db,account:string,person:string){
  const summary=await one<{since:Date|null;letters:number;alerts:number;dispatches:number}>(db,`
    WITH previous AS (
      SELECT max(created_at) AS since FROM events WHERE target=$2 AND actor=$1
      AND action='nexus.visite' AND created_at<=now()-interval '30 minutes'
    )
    SELECT since,
      (SELECT count(*)::int FROM political_messages m JOIN people p ON p.account=m.author
       WHERE m.recipient=$1 AND NOT m.hidden AND m.created_at>since) letters,
      (SELECT count(*)::int FROM notifications n WHERE n.account=$1 AND n.created_at>since
       AND n.body<>'Une missive vous attend dans les Correspondances.') alerts,
      (SELECT count(*)::int FROM imperial_dispatches d WHERE NOT d.withdrawn
       AND d.publish_at>since AND d.publish_at<=now()) dispatches FROM previous`,[account,person])
  return summary!
}
