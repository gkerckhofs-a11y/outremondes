import {noticeFilter} from './nexus-inbox'
import type {DailyItem} from './daily-agenda'
import {one,rows,type Db} from './db'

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
  const summary=await one<{since:Date|null;first:Date|null;letters:number;alerts:number;dispatches:number}>(db,`
    WITH previous AS (
      SELECT max(created_at) FILTER (WHERE created_at<=now()-interval '30 minutes') AS since,
        min(created_at) AS first FROM events WHERE target=$2 AND actor=$1 AND action='nexus.visite'
    )
    SELECT since,first,
      (SELECT count(*)::int FROM political_messages m JOIN people p ON p.account=m.author
       WHERE m.recipient=$1 AND NOT m.hidden AND m.created_at>since) letters,
      (SELECT count(*)::int FROM notifications n WHERE n.account=$1 AND n.created_at>since
       AND ${noticeFilter}) alerts,
      (SELECT count(*)::int FROM imperial_dispatches d WHERE NOT d.withdrawn
       AND d.publish_at>since AND d.publish_at<=now()) dispatches FROM previous`,[account,person])
  return summary!
}


export async function researchAffairs(db:Db,account:string):Promise<DailyItem[]>{
  const projects=await rows(db,`SELECT r.id,m.title,r.state,r.stage,r.patron=p.id AS sponsor
    FROM pro_players p JOIN pro_research r ON p.id IN (r.researcher,r.patron)
    JOIN pro_science_models m ON m.id=r.model WHERE p.account=$1
    AND r.state IN ('proposée','réservée','en cours') ORDER BY r.cycle DESC,r.id`,[account])
  return projects.map(r=>({
    key:'research-'+r.id,
    label:(r.state==='proposée'&&r.sponsor?'Examiner la proposition':'Recherche '+r.state)+' · '+r.title+' ('+r.stage+'/2)',
    href:'/jeu/professions?vue=sciences#recherche-'+r.id,
  }))
}

export async function diplomaticNews(db:Db,account:string,since:Date):Promise<DailyItem[]>{
  // Dispatched oaths are visible to the second House only after transmission.
  const texts=await rows(db,`SELECT t.id,t.title,t.kind,t.state,
      greatest(t.created_at,t.dispatched_at,t.decision_at,t.effective_at) AS changed
    FROM pro_players p JOIN political_texts t ON p.house IN (t.first_house,t.second_house)
    WHERE p.account=$1 AND (t.kind='alliance' OR
      (t.kind='serment' AND (p.house=t.sponsor_house OR t.dispatched_at IS NOT NULL)))
    AND greatest(t.created_at,t.dispatched_at,t.decision_at,t.effective_at)>$2
    AND greatest(t.created_at,t.dispatched_at,t.decision_at,t.effective_at)<=now()
    ORDER BY changed DESC,t.id`,[account,since])
  return texts.map(t=>({key:'diplomacy-'+t.id,label:(t.kind==='alliance'?'Alliance':'Serment')+' · '+t.title+' · '+t.state,
    href:'/jeu/politique?vue=conseil&dossier='+t.id}))
}
