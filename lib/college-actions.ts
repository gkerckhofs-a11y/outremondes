import {one,rows,permit,field,audit,requireThat,type Actor,type Db,type Fields} from './db'
import {uuid} from './professional'
import {compound} from './officine'
import {requireIndividualModule} from './individual-modules'
import {civilPresence} from './civil-travel'
import {auraEnabled,awardAura} from './aura'
import {surveyList,climates,grades,publishSurvey} from './college-surveys'

export async function council(db:Db,cycle:number){
 const peers=await rows(db,`SELECT p.id,p.name FROM pro_players p JOIN college_oaths o ON p.id=o.person
 WHERE p.profession='MEDECIN' AND p.account IS NOT NULL ORDER BY p.name`)
 const votes=await rows(db,'SELECT candidate,voter FROM college_votes WHERE cycle=$1',[cycle])
 const valid=votes.filter(v=>peers.some(p=>p.id===v.voter))
 const elected=peers.find(p=>valid.filter(v=>v.candidate===p.id).length>peers.length/2)
 const chair=await one(db,'SELECT person FROM college_chairs WHERE cycle=$1',[cycle])
 return {peers,elected,chair,leader:peers.find(p=>p.id===chair?.person)}
}

export async function collegeAction(db:Db,a:Actor,f:Fields){
 const {cycle}=await requireIndividualModule(db,'santé')
 if(f.operation==='college-approuver'||f.operation==='college-classer'){
  await permit(db,a,'régie')
  const report=await one(db,"SELECT * FROM college_reports WHERE id=$1 AND state='déposé' FOR UPDATE",[uuid(f.id)])
  requireThat(report,'expertise','Dossier déjà traité.')
  if(f.operation==='college-classer'){
   await db.query("UPDATE college_reports SET state='classé' WHERE id=$1",[report.id])
  }else{
   const doctor=await one(db,"SELECT account FROM pro_players WHERE id=$1 AND profession='MEDECIN'",[report.doctor])
   requireThat(doctor&&doctor.account!==a.id,'expertise','Un autre régisseur doit valider cette mission d’un médecin actif.')
   await publishSurvey(db,a,{monde:report.world,milieu:report.climate,indice:String(report.grade),version:'0'})
   const bonus=!!await one(db,'SELECT 1 FROM frontier_battle_charters_v51 WHERE world=$1 AND discovery IS NOT NULL',[report.world])
   if(bonus){
    requireThat(await auraEnabled(db),'aura','Ouvrez l’Aura avant de valider la première expertise de ce monde découvert.')
    await awardAura(db,report.doctor,3,'college/'+report.id,'Première expertise sanitaire',cycle)
   }
   await db.query("UPDATE college_reports SET state='retenu',rewarded=$2 WHERE id=$1",[report.id,bonus])
   await db.query("UPDATE college_reports SET state='classé' WHERE world=$1 AND state='déposé'",[report.world])
  }
  await audit(db,a.id,f.operation,report.id)
  return
 }
 const p=await one(db,"SELECT id FROM pro_players WHERE account=$1 AND profession='MEDECIN'",[a.id])
 if(f.operation==='college-confirmer'||f.operation==='college-voter'||f.operation==='college-serment'){
  requireThat(String(cycle)===f.cycle,'cycle','Rechargez le scrutin du cycle.')
  await db.query("SELECT pg_advisory_xact_lock(hashtext('college-scrutin'))")
  const d=await council(db,cycle)
  if(f.operation==='college-confirmer'){
   await permit(db,a,'régie')
   requireThat(!d.chair&&d.elected&&d.elected.id===f.candidat,'scrutin','Aucune majorité à confirmer.')
   await db.query('INSERT INTO college_chairs VALUES($1,$2,$3)',[cycle,d.elected.id,a.id])
  }else{
   requireThat(p,'médecin','Réservé aux médecins.')
   if(f.operation==='college-serment')await db.query('INSERT INTO college_oaths(person) VALUES($1) ON CONFLICT DO NOTHING',[p.id])
   else{
    requireThat(!d.chair&&d.peers.some(x=>x.id===p.id)&&d.peers.some(x=>x.id===f.candidat),'scrutin','Scrutin fermé ou membre absent.')
    await db.query('INSERT INTO college_votes VALUES($1,$2,$3) ON CONFLICT(cycle,voter) DO UPDATE SET candidate=excluded.candidate',[cycle,p.id,f.candidat])
   }
  }
  await audit(db,a.id,f.operation,String(cycle))
  return
 }
 requireThat(p,'médecin','Réservé aux médecins.')
 if(f.operation==='college-preparer')return compound(db,p.id,f)
 requireThat(f.operation==='college-rapport','opération','Action inconnue.')
 await db.query('SELECT person FROM civil_locations WHERE person=$1 FOR UPDATE',[p.id])
 const location=await civilPresence(db,p.id)
 const w=(await surveyList(db)).find(v=>v.id===f.monde&&v.id===location.world)
 const n=Number(f.indice)
 requireThat(w&&!w.current&&climates.some(c=>c===f.milieu)&&Number.isInteger(n)&&n>0&&n<=grades.length,'mission','Rejoignez un monde à étudier et vérifiez votre expertise.')
 const report=await one(db,`INSERT INTO college_reports(id,world,doctor,climate,grade,notes) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT DO NOTHING RETURNING id`,[uuid(f.id),w.id,p.id,f.milieu,n,field(f,'observations',600)])
 requireThat(report,'mission','Une expertise attend déjà une décision.')
 await audit(db,a.id,'college.rapport',report.id)
}
