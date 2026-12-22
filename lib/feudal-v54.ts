import { opening } from './prelaunch'
import { allowed, audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'

export type LaunchMode = 'legacy'|'fondateurs'|'public'
export { foundingHouses, foundingRefs, foundingHouse, localMandates, houseAdministrationMandate, activeHouseMemberSql } from './house-mandates'
import { foundingHouses, foundingRefs, foundingHouse, localMandates, houseAdministrationMandate, activeHouseMemberSql } from './house-mandates'
export const launchMode = async (db:Db):Promise<LaunchMode> =>
  (await one<{mode:LaunchMode}>(db,'SELECT mode FROM launch_v54 WHERE singleton'))?.mode ?? 'legacy'
export const launchEnabled = async (db:Db) => (await launchMode(db)) !== 'legacy'

export async function houseLeader(db:Db, actor:Actor, house?:string) {
  return one(db,`SELECT h.id house,h.name,p.id person FROM titles t JOIN houses h ON h.id=t.house
    JOIN people p ON p.id=t.person AND p.house=h.id
    JOIN accounts a ON a.id=p.account JOIN seats s ON s.account=a.id AND s.house=h.id
    WHERE a.id=$1 AND ($2::text IS NULL OR h.id=$2) AND t.ended_at IS NULL
    AND p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended AND a.kind<>'npc'
    AND h.state IN ('historique','reconnu')`,[actor.id,house??null])
}
export async function houseAdministrator(db:Db,actor:Actor,house:string) {
  return await allowed(db,actor,houseAdministrationMandate,house) && Boolean(await one(db,activeHouseMemberSql,[actor.id,house]))
}
export async function admissionHouse(db:Db,house:string) {
  requireThat(await launchMode(db)!=='fondateurs' || foundingHouse(house) || (await opening(db)).active,
    'campagne','La campagne fondatrice est réservée aux six Maisons ducales.')
}
export async function refreshFeudalRanks(db:Db,actor:string|null) {
  if (!await launchEnabled(db)) return
  const all=await rows(db,`SELECT r.*,prev.rank old_rank,prev.renegade old_renegade,p.account
    FROM house_ranks_v54 r LEFT JOIN LATERAL
      (SELECT rank,renegade FROM house_rank_history_v54 WHERE house=r.id ORDER BY id DESC LIMIT 1) prev ON true
    LEFT JOIN titles t ON t.house=r.id AND t.ended_at IS NULL LEFT JOIN people p ON p.id=t.person
    ORDER BY r.id`)
  for(const h of all) {
    if(h.rank===h.old_rank && h.renegade===h.old_renegade) continue
    await db.query('INSERT INTO house_rank_history_v54(house,rank,renegade) VALUES($1,$2,$3)',[h.id,h.rank,h.renegade])
    const reason=[h.old_rank??'—',h.rank,h.renegade?'Renégat':''].filter(Boolean).join(' → ')
    await audit(db,actor,'v54.rang',h.id,reason)
    if(h.account) await notify(db,h.account,'Rang de votre Maison : '+h.rank.replace('COMTE_ELECTEUR','Comte électeur')+(h.renegade?' · Renégat':'')+'.')
  }
  // Every active titleholder has local recruitment and homage rights, without staff rights.
  await db.query(`INSERT INTO mandates(account,role,scope) SELECT p.account,x.role,t.house FROM titles t JOIN people p ON p.id=t.person AND p.house=t.house JOIN seats s ON s.account=p.account AND s.house=p.house JOIN accounts a ON a.id=p.account CROSS JOIN (VALUES ('recruter'),('hommage')) x(role) WHERE t.ended_at IS NULL AND p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended AND a.kind<>'npc' ON CONFLICT DO NOTHING`)
  // Preserve the six original seats. Derived seats are removed if the rank is lost;
  // historical elector snapshots remain in political_voters, independently of seats.
  await db.query(`DELETE FROM political_seats s WHERE s.chamber='lords' AND NOT (s.seat=ANY($1::text[]))
    AND NOT EXISTS(SELECT 1 FROM house_ranks_v54 r WHERE r.id=s.seat AND r.rank IN ('COMTE_ELECTEUR','DUC'))`,[foundingHouses])
  await db.query(`INSERT INTO political_seats(seat,chamber)
    SELECT id,'lords' FROM house_ranks_v54 WHERE rank IN ('COMTE_ELECTEUR','DUC')
    ON CONFLICT(seat) DO NOTHING`)
  // Never silently replace a guild appointment. A person cannot hold two seats in
  // the current model; leave the derived seat vacant until that conflict is resolved.
  await db.query(`UPDATE political_seats s SET holder=NULL,appointed_at=now()
    WHERE s.chamber='lords' AND NOT (s.seat=ANY($1::text[])) AND s.holder IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM titles t JOIN people p ON p.id=t.person JOIN seats a ON a.account=p.account AND a.house=p.house
    JOIN accounts u ON u.id=p.account WHERE t.house=s.seat AND t.ended_at IS NULL AND p.account=s.holder
    AND p.state='actif' AND a.state='actif' AND u.verified AND NOT u.suspended)`,[foundingHouses])
  await db.query(`UPDATE political_seats s SET holder=p.account,appointed_at=now()
    FROM titles t JOIN people p ON p.id=t.person JOIN seats a ON a.account=p.account AND a.house=p.house
    JOIN accounts u ON u.id=p.account WHERE s.chamber='lords' AND s.seat=t.house AND p.house=t.house
    AND t.ended_at IS NULL AND p.state='actif' AND a.state='actif' AND u.verified AND NOT u.suspended
    AND s.holder IS NULL AND NOT EXISTS(SELECT 1 FROM political_seats other WHERE other.holder=p.account)`)
}
export async function renounceVassalage(db:Db,a:Actor,house:string,reason:string) {
  requireThat(await launchEnabled(db),'campagne','Le nouveau régime féodal est fermé.')
  requireThat(await houseLeader(db,a,house),'mandat_absent','Seul le seigneur de la Maison peut renier son allégeance.')
  requireThat(!foundingHouse(house),'serment','Les six duchés fondateurs relèvent directement de l’Imperium.')
  const home=await one(db,'SELECT overlord FROM houses WHERE id=$1 FOR UPDATE',[house])
  requireThat(home?.overlord,'serment','Aucune allégeance à renier.')
  const old=home.overlord as string
  await db.query('UPDATE houses SET overlord=NULL WHERE id=$1 AND overlord=$2',[house,old])
  // Invalidate unresolved proposals founded on the prior allegiance without touching signed acts.
  await db.query(`UPDATE political_polls SET result='caduc' WHERE result IS NULL AND document IN
    (SELECT id FROM political_texts WHERE kind='serment' AND effective_at IS NULL AND state IN ('débat','signé')
      AND (CASE WHEN oath_action='inféoder' THEN second_house ELSE first_house END)=$1)`,[house])
  await db.query(`UPDATE political_texts SET state='retiré',decision_at=now()
    WHERE kind='serment' AND effective_at IS NULL AND state IN ('débat','signé')
    AND (CASE WHEN oath_action='inféoder' THEN second_house ELSE first_house END)=$1`,[house])
  await audit(db,a.id,'v54.renier',house,old+' · '+reason)
  const liege=await one(db,'SELECT p.account FROM titles t JOIN people p ON p.id=t.person WHERE t.house=$1 AND t.ended_at IS NULL',[old])
  if(liege?.account) await notify(db,liege.account,'La Maison '+house+' a rompu son allégeance. Motif : '+reason)
  await refreshFeudalRanks(db,a.id)
}
export async function configureLaunch(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  const next=field(f,'mode',20), current=await launchMode(db)
  requireThat(next==='fondateurs'||next==='public','campagne','Choisissez la campagne fondatrice ou publique.')
  requireThat(current!=='public'||next==='public','campagne','La campagne publique ne peut être refermée par ce formulaire.')
  await db.query('UPDATE launch_v54 SET mode=$1,changed_at=now(),changed_by=$2 WHERE singleton',[next,a.id])
  await refreshFeudalRanks(db,a.id)
  await audit(db,a.id,'v54.campagne','campagne',current+' → '+next)
}

// Les deux parcours (fiche déjà active ou activation différée) utilisent le même journal.
export async function grantInvitedMandate(db:Db,account:string,home:string,issuer:string,role:string){
  if(!(localMandates as readonly string[]).includes(role)||!await houseLeader(db,{id:issuer,elevated:false},home))return
  if(!await one(db,activeHouseMemberSql,[account,home])||await houseAdministrator(db,{id:account,elevated:false},home))return
  const result=await db.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[account,role,home])
  if(result.rowCount)await audit(db,issuer,'v54.mandat',home,account+' · '+role+' · accorder')
}
