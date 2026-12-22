import {randomUUID,randomInt} from 'node:crypto'
import {one,rows,notify,audit,field,requireThat,permit,type Actor,type Db,type Fields} from './db'
import {requireIndividualModule,individualModule} from './individual-modules'
import {surveyList} from './college-surveys'
import {related} from './initial-profiles'
import {codex} from './medical-codex'
import {risk,preview} from './medical-preview'
import {uuid} from './professional'

export async function watchAction(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 if(f.operation==='veille-profils'){
  for(const w of await surveyList(db)){
   if(!w.proposal||w.current)continue
   await db.query(`INSERT INTO college_surveys(world,climate,grade,author)
    SELECT $1,$2,$3,$4 WHERE NOT EXISTS(SELECT FROM college_reports WHERE world=$1 AND state='déposé')
    AND NOT EXISTS(SELECT FROM frontier_battle_charters_v51 WHERE world=$1 AND discovery IS NOT NULL)
    ON CONFLICT DO NOTHING`,[w.id,w.proposal.climate,w.proposal.grade,a.id])
  }
  return audit(db,a.id,f.operation,'atlas')
 }
 const {cycle}=await requireIndividualModule(db,'santé')
 requireThat(String(cycle)===f.cycle,'cycle','Rechargez la veille du cycle.')
 await db.query("SELECT pg_advisory_xact_lock(hashtext('college-ordres'))")
 if(f.operation==='veille-mode'){
  requireThat(['oui','non'].includes(f.actif),'mode','État inconnu.')
  await db.query('INSERT INTO college_watch VALUES($1,$2,$3) ON CONFLICT(cycle) DO UPDATE SET enabled=excluded.enabled,registrar=excluded.registrar',[cycle,a.id,f.actif==='oui'])
  return audit(db,a.id,f.operation,String(cycle),f.actif)
 }
 const id=uuid(f.id)
 if(f.operation==='veille-ordonner'){
  const orbital=f.portee==='orbite',hours=Number(f.heures)
  requireThat(Number.isInteger(hours)&&hours>0&&hours<=48,'durée','Durée maximale de 48 heures.')
  requireThat(orbital?await one(db,'SELECT 1 FROM war_groups WHERE orbital AND id=$1',[f.cible]):
    ['contrôle','partielle','totale'].includes(f.portee)&&(await surveyList(db)).some(w=>w.id===f.cible),'cible','Cible inconnue.')
  requireThat(!await one(db,'SELECT 1 FROM college_orders WHERE cycle=$1 AND released IS NULL AND expires>now() AND (world=$2 OR fleet=$3)',[cycle,orbital?null:f.cible,orbital?f.cible:null]),'ordre','Levez la mesure existante avant de la remplacer.')
  await db.query(`INSERT INTO college_orders(id,cycle,world,fleet,scope,reason,expires,issuer)
    VALUES($1,$2,$3,$4,$5,$6,now()+make_interval(hours=>$7),$8)`,[id,cycle,orbital?null:f.cible,orbital?f.cible:null,f.portee,field(f,'motif',240),hours,a.id])
 }else{
  const order=await one(db,'SELECT * FROM college_orders WHERE cycle=$1 AND id=$2 AND released IS NULL AND expires>now()',[cycle,id])
  requireThat(order,'ordre','Cette mesure est terminée.')
  if(f.operation==='veille-lever')await db.query('UPDATE college_orders SET released=now() WHERE id=$1',[id])
  else{
   requireThat(f.operation==='veille-passe'&&order.world&&await one(db,'SELECT id FROM pro_players WHERE id=$1',[uuid(f.personne)]),'passe','Personnage indisponible.')
   await db.query('INSERT INTO college_passes VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,f.personne,a.id])
  }
 }
 await audit(db,a.id,f.operation,id)
}
export async function worldCheck(db:Db,cycle:number,person:string,worlds:string[]){
 const blocked=await one(db,`SELECT o.scope FROM college_orders o WHERE o.cycle=$1 AND o.world=ANY($2::text[]) AND o.released IS NULL AND o.expires>now()
 AND NOT EXISTS(SELECT FROM college_passes WHERE ord=o.id AND person=$3)
 AND (o.scope<>'contrôle' OR EXISTS(SELECT FROM health_cases h JOIN college_visits v ON v.incident=h.id WHERE h.person=$3 AND h.state='actif' AND h.until_at>now()))`,[cycle,worlds,person])
 requireThat(!blocked,'quarantaine','Contrôle ou quarantaine en cours. Consultez le bulletin du monde et demandez un sauf-conduit à la Régie.')
}
export async function fleetHeld(db:Db,cycle:number,fleet:string){
 return !!await one(db,'SELECT 1 FROM college_orders WHERE cycle=$1 AND fleet=$2 AND released IS NULL AND expires>now()',[cycle,fleet])
}
export async function freightClosures(db:Db,cycle:number,worlds:string[]){
 const orders=await rows(db,"SELECT world FROM college_orders WHERE cycle=$1 AND scope='totale' AND world=ANY($2::text[]) AND released IS NULL AND expires>now()",[cycle,worlds])
 return new Set(orders.map(o=>o.world))
}
export async function closedFreight(db:Db,cycle:number,origin:string,destination:string){
 return (await freightClosures(db,cycle,[origin,destination])).size>0
}
export async function situation(db:Db,world:string){
 const row=await one(db,`SELECT count(*)::int population,count(*) FILTER(WHERE EXISTS(
   SELECT FROM health_cases h JOIN college_visits v ON v.incident=h.id WHERE h.person=l.person
   AND h.state='actif' AND h.until_at>now()))::int cases
   FROM civil_locations l JOIN pro_players p ON p.id=l.person WHERE l.world=$1
   AND NOT EXISTS(SELECT FROM civil_journeys j WHERE j.person=l.person AND j.state='en cours')`,[world])
 return preview(Math.max(row?.population||0,1),row?.cases||0,1,false)!
}
export async function exposure(db:Db,person:string,world:string){
 const active=await individualModule(db,'santé')
 if(!active)return
 const profile=await one(db,'SELECT s.*,w.registrar FROM college_surveys s JOIN college_watch w ON w.cycle=$2 AND w.enabled WHERE s.world=$1',[world,active.cycle])
 if(!profile)return
 const patient=await one(db,"SELECT account FROM people WHERE id=$1 AND active_at<=now()-interval '7 days' AND state='actif' FOR UPDATE",[person])
 if(!patient?.account)return
 const visit=await one(db,'INSERT INTO college_visits(cycle,person,world) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING person',[active.cycle,person,world])
 if(!visit)return
 if(await one(db,`SELECT 1 FROM health_cases WHERE person=$1 AND ((state<>'clos' AND until_at>now()) OR treated_at>now()-interval '72 hours')
 UNION ALL SELECT 1 FROM college_visits WHERE person=$1 AND protection_until>now()`,[person]))return
 const alert=await situation(db,world)
 const threshold=alert.alert==='Épidémie déclarée'||alert.review?25:risk[profile.grade-1]
 if(randomInt(100)>=threshold)return
 const options=codex.filter(c=>c.cure&&c.climate===(related[profile.climate]??profile.climate))
 if(!options.length)return
 const c=options[randomInt(options.length)],id=randomUUID()
 await db.query(`INSERT INTO health_cases(id,person,state,symptom,finding,until_at,registrar)
  VALUES($1,$2,'proposé',$3,$4,now()+make_interval(hours=>$5),$6)`,[id,person,c.symptom,c.finding,c.duration,profile.registrar])
 await db.query("UPDATE college_visits SET incident=$4,protection_until=now()+make_interval(hours=>$5)+interval '72 hours' WHERE cycle=$1 AND person=$2 AND world=$3",[active.cycle,person,world,id,c.duration])
 await notify(db,patient.account,'Un signe étrange se manifeste. Consultez votre carnet de santé pour jouer cette scène ou la décliner.')
}
