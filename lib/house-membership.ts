import {one,type Db} from './db'

// A current seat is evidence of admission; historical applications are not.
// Pending admitted members have social rights only; never use this predicate
// for mandates, skills, voting, financial or military actions.
export const membershipFrom = `FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
 JOIN accounts a ON a.id=s.account JOIN houses h ON h.id=s.house`
export const membershipWhere = `WHERE h.state IN ('historique','reconnu') AND a.verified AND NOT a.suspended AND a.kind<>'npc'
 AND ((s.state='actif' AND p.state='actif') OR
 (s.state='préparatoire' AND p.state IN ('brouillon','correction','refusé','soumis','approuvé')))
 AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)`
export const membershipActive = "(s.state='actif' AND p.state='actif')"
export const membershipName = "coalesce(nullif(btrim(p.sheet->>'nom'),''),'Nouveau membre '||left(p.id::text,6))"
export const admission = (db:Db,account:string) => one(db,`SELECT p.account,p.id person,s.house,${membershipName} name,
 ${membershipActive} active,false lord ${membershipFrom} ${membershipWhere} AND s.account=$1`,[account])
