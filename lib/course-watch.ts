import {createHash} from 'node:crypto'
import {rows,type Db} from './db'

import {transportNetwork} from './marches'

// Only resolved conflicts influence the next cycle. No access to pending orders.
export async function hazards(db:Db,cycle:number){
  const danger=new Map<string,number>()
  for(const row of await rows(db,`SELECT DISTINCT result->'bataille'->>'lieu' zone FROM war_reports
    WHERE cycle=$1 AND result->>'orbital'='true' AND result->'bataille'->>'lieu' IS NOT NULL`,[cycle-1])) danger.set(row.zone,20)
  const blocked=await rows(db,'SELECT DISTINCT f.system_name FROM war_blockades b JOIN fiefs f ON f.id=b.fief WHERE b.cycle=$1',[cycle-1])
  if(blocked.length){
    const network=await transportNetwork(db)
    for(const f of blocked){
      const zone=network.orbitId(f.system_name)
      if(zone)danger.set(zone,25)
    }
  }
  return danger
}

export async function patrols(db:Db,house:string,cycle:number){
  const fleets=await rows(db,`SELECT DISTINCT g.orbit FROM war_groups g JOIN war_units u ON u.army=g.id
    WHERE g.orbital AND g.orbit IS NOT NULL AND u.retired IS NULL
    AND (g.house=$1 OR EXISTS(SELECT FROM houses h WHERE (h.id=g.house AND h.overlord=$1) OR (h.id=$1 AND h.overlord=g.house))
      OR EXISTS(SELECT FROM house_assistance a WHERE a.army=g.id AND a.giver=g.house AND a.receiver=$1
        AND a.kind IN ('appui','prêt-groupe') AND a.state='signé' AND $2 BETWEEN a.cycle AND a.due
        AND EXISTS(SELECT FROM titles t JOIN pro_players p ON p.id=t.person WHERE t.ended_at IS NULL AND t.house=a.giver AND p.house=t.house AND p.account=a.signer)
        AND EXISTS(SELECT FROM titles t JOIN pro_players p ON p.id=t.person WHERE t.ended_at IS NULL AND t.house=a.receiver AND p.house=t.house AND p.account=a.countersigner)))
    AND EXISTS(SELECT FROM individual_cycle_modules WHERE module='orbite' AND cycle=$2)`,[house,cycle])
  return new Set<string>(fleets.map(f=>f.orbit))
}

export async function traceRaid(db:Db,commission:string,reference:string,cycle:number,kind:'abordage'|'pillage'){
  const [letter]=await rows(db,`SELECT m.seed,m.rival,h.name,c.name company FROM corsair_commissions m
    JOIN houses h ON h.id=m.sponsor JOIN corsair_companies c ON c.id=m.company
    WHERE m.id=$1 AND m.cycle=$2 AND EXISTS(SELECT FROM individual_cycle_modules WHERE module='renseignement' AND cycle=$2)`,[commission,cycle])
  if(!letter)return
  // The letter seed remains server-side. Replaying a frozen cycle gives the same clue.
  const roll=createHash('sha256').update(letter.seed+'/trace/'+reference).digest().readUInt32BE(0)/4294967296
  const report='Renseignement confidentiel · Cycle '+cycle+' · '+kind+' · '+letter.company+
    (roll<0.2?' · Un fragment de la lettre de course révèle le commanditaire, Maison '+letter.name+'.':' · Le sceau du commanditaire est illisible.')
  await db.query(`INSERT INTO notifications(account,body)
    SELECT DISTINCT account,$2 FROM pro_players WHERE house=$1 AND profession='ECLAIREUR_COURTIER'
    AND 'RENSEIGNEMENTS'=ANY(skills) AND account IS NOT NULL`,[letter.rival,report])
}
