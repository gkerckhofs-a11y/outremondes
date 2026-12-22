import { one, rows, type Db } from './db'
export const memberSql = `SELECT p.account,p.id person,p.house,p.sheet->>'nom' name,
  t.person IS NOT NULL lord FROM people p JOIN seats s ON s.account=p.account AND s.house=p.house
  JOIN accounts a ON a.id=p.account JOIN houses h ON h.id=p.house
  LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL
  WHERE p.state='actif' AND s.state='actif' AND h.state IN ('historique','reconnu')
  AND a.kind<>'npc' AND a.verified AND NOT a.suspended`

export type Representative={account:string;person:string;house:string;name:string;lord:boolean;skills:string[];profession:string|null}
// No NPC, suspended account, deceased person or historical seat can issue an
// act. In contrast with pro_players this also excludes recognized deaths.
const eligibleSql=`SELECT m.account,m.person,m.house,m.lord,coalesce(nullif(btrim(m.name),''),'Personnage') name,p.skills,p.profession
 FROM (${memberSql}) m JOIN people p ON p.id=m.person
 WHERE NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=m.person)`
export async function representative(db:Db,account:string){
 return one<Representative>(db,eligibleSql+' AND m.account=$1',[account])
}
export async function representatives(db:Db,filter:{house?:string;person?:string;contactFor?:string}={}){
 return rows<Representative>(db,eligibleSql+`
  AND ($1::text IS NULL OR m.house=$1) AND ($2::uuid IS NULL OR m.person=$2)
  AND ($3::uuid IS NULL OR m.account<>$3 AND NOT EXISTS(SELECT 1 FROM social_blocks b
    WHERE (b.owner=$3 AND b.contact=m.account) OR (b.contact=$3 AND b.owner=m.account)))
  ORDER BY name,m.person`,[filter.house??null,filter.person??null,filter.contactFor??null])
}
export const canNegotiate=(p:Pick<Representative,'skills'>)=>p.skills.includes('CONTRATS')||p.skills.includes('PROTOCOLE')
export const canPreparePassage=(p:Pick<Representative,'skills'|'profession'>)=>p.profession==='NAVIGATEUR_PASSEUR'&&p.skills.includes('NAVIGATION')
