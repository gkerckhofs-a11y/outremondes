import {permit,rows,one,type Actor,type Db} from './db'
import {activeRoster,bodies} from './institution-life'
import {catalogue} from './catalogue'

export async function campaignHealth(db:Db,a:Actor){
  await permit(db,a,'régie')
  const [roster,vacant,admins,totals,balances]=await Promise.all([
    rows(db,`SELECT p.profession, max(e.created_at) IS NULL unknown,
      max(e.created_at)<now()-interval '15 days' quiet
      FROM people p JOIN accounts a ON a.id=p.account
      LEFT JOIN events e ON e.actor=a.id AND e.action='nexus.visite' AND e.target=p.id::text
      WHERE p.state='actif' AND a.kind='player' AND NOT a.suspended
      GROUP BY p.id,p.profession`),
    rows(db,`SELECT h.name FROM houses h WHERE h.state IN ('historique','reconnu')
      AND NOT EXISTS(SELECT 1 FROM (${activeRoster}) m WHERE m.house=h.id AND m.lord)
      ORDER BY h.name`),
    rows(db,`SELECT i.institution FROM institution_admins i JOIN (${activeRoster}) m ON m.person=i.person`),
    one(db,`SELECT
      (SELECT count(*) FROM applications WHERE state='envoyée' AND created_at<now()-interval '72 hours') candidatures,
      (SELECT count(*) FROM institution_requests WHERE outcome IS NULL AND created_at<now()-interval '72 hours') requests,
      (SELECT count(*) FROM political_texts WHERE kind IN ('alliance','serment') AND created_at>=now()-interval '15 days') diplomacy,
      (SELECT count(*) FROM war_orders WHERE submitted>=now()-interval '15 days') orders`),
    rows(db,`WITH holdings AS (SELECT b.resource,b.owner,sum(b.total) amount FROM eco_balances b
      JOIN people p ON b.owner='personne:'||p.id::text JOIN accounts a ON a.id=p.account
      WHERE b.resource IN ('C','I') AND p.state='actif' AND a.kind='player' AND NOT a.suspended
      GROUP BY b.resource,b.owner HAVING sum(b.total)>0)
      SELECT resource,round(100*max(amount)/sum(amount),1) share FROM holdings GROUP BY resource`)
  ])
  return {active:roster.length,unknown:roster.filter(p=>p.unknown).length,quiet:roster.filter(p=>p.quiet).length,
    jobs:catalogue.jobs.map(j=>({name:j.name,count:roster.filter(p=>p.profession===j.id).length})),
    houses:vacant.map(h=>h.name),institutions:Object.entries(bodies).filter(([id])=>!admins.some(i=>i.institution===id)).map(([,name])=>name),
    totals:totals!,balances}
}
