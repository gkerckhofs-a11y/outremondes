import {createHash} from 'node:crypto'
import {rows,type Db} from './db'

// Only a House's own active squadrons can change its public quote.
export async function patrols(db:Db,house:string,cycle:number){
  const fleets=await rows(db,`SELECT DISTINCT g.orbit FROM war_groups g JOIN war_units u ON u.army=g.id
    WHERE g.orbital AND g.orbit IS NOT NULL AND g.house=$1 AND u.retired IS NULL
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
