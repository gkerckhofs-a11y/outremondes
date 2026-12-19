import {one,rows,permit,requireThat,audit,notify,type Actor,type Db,type Fields} from './db'
import {uuid} from './professional'
import {surveyList} from './college-surveys'
import {formulas} from './officine'
import {requireIndividualModule} from './individual-modules'
import {civilPresence} from './civil-travel'
import {council} from './college-actions'

export async function reliefList(db:Db,cycle:number){
 return rows(db,`SELECT r.id,r.world,r.cure,r.target,f.name,
  (SELECT count(*)::int FROM college_doses WHERE relief=r.id) packed,
  (SELECT count(*)::int FROM relief_deliveries WHERE request=r.id) received
 FROM relief_calls r JOIN fiefs f ON f.id=r.world
 WHERE r.cycle=$1 AND r.closed IS NULL ORDER BY r.created_at`,[cycle])
}

export async function reliefAction(db:Db,a:Actor,f:Fields){
 const {cycle}=await requireIndividualModule(db,'santé')
 requireThat(String(cycle)===f.cycle,'cycle','Rechargez les appels du cycle.')
 const id=uuid(f.id)
 if(f.operation.startsWith('secours-maison-'))return (await import('./relief-support')).supportAction(db,a,f,cycle,id)
 const person=await one(db,'SELECT id FROM pro_players WHERE account=$1',[a.id])
 if(['secours-ouvrir','secours-clore'].includes(f.operation)){
  if(!person||(await council(db,cycle)).leader?.id!==person.id)await permit(db,a,'régie')
 }
 if(f.operation==='secours-ouvrir'){
  const target=Number(f.quantite)
  requireThat(Number.isInteger(target)&&target>=1&&target<=100&&formulas.some(c=>c.cure===f.remede),'besoin','Indiquez un remède et une à cent doses.')
  requireThat((await surveyList(db)).some(w=>w.id===f.monde),'monde','Choisissez un monde public.')
  const added=await one(db,`INSERT INTO relief_calls(id,cycle,world,cure,target,issuer)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,[id,cycle,f.monde,f.remede,target,a.id])
  requireThat(added,'appel','Un appel existe déjà.')
 }else{
  const call=await one(db,'SELECT * FROM relief_calls WHERE id=$1 AND cycle=$2 AND closed IS NULL FOR UPDATE',[id,cycle])
  requireThat(call,'appel','Cet appel est clos.')
  if(f.operation==='secours-clore'){
   await db.query('UPDATE relief_calls SET closed=now() WHERE id=$1',[id])
   await db.query('UPDATE college_doses SET relief=NULL WHERE relief=$1',[id])
  }else{
   requireThat(person,'personnage','Personnage requis.')
   requireThat(!(await civilPresence(db,person.id)).enRoute,'trajet','Attendez la fin de votre voyage pour modifier le chargement.')
   const dose=await one(db,`SELECT * FROM college_doses WHERE id=$1 AND owner=$2 AND cure=$3 AND used_at IS NULL FOR UPDATE`,[uuid(f.dose),person.id,call.cure])
   requireThat(dose,'dose','Dose indisponible.')
   const status=await one(db,`SELECT (SELECT count(*)::int FROM college_doses WHERE relief=$1) packed,
    (SELECT count(*)::int FROM relief_deliveries WHERE request=$1) received`,[id])
   requireThat(status,'appel','Rechargez cet appel.')
   if(f.operation==='secours-sceller'){
    requireThat(!await one(db,`SELECT FROM relief_calls WHERE id=$1 AND cycle=$2 AND closed IS NULL
      UNION ALL SELECT FROM relief_deliveries WHERE dose=$3
      UNION ALL SELECT FROM health_cases WHERE id=$4 AND state='actif' AND until_at>now()`,[dose.relief,cycle,dose.id,dose.incident]),'dose','Dose déjà engagée.')
    requireThat(status.packed+status.received<call.target,'besoin','Toutes les doses sont déjà engagées.')
    await db.query('UPDATE college_doses SET relief=$2,incident=NULL WHERE id=$1',[dose.id,id])
   }else{
    requireThat(dose.relief===id,'dose','Cette dose ne fait pas partie du convoi.')
    if(f.operation==='secours-retirer')await db.query('UPDATE college_doses SET relief=NULL WHERE id=$1',[dose.id])
    else{
     requireThat(f.operation==='secours-livrer'&&f.accord==='oui','accord','Confirmez le don au médecin.')
     const doctor=await one(db,"SELECT id,account FROM pro_players WHERE id=$1 AND profession='MEDECIN' AND account IS NOT NULL AND id<>$2",[uuid(f.medecin),person.id])
     requireThat(doctor,'médecin','Choisissez un autre personnage médecin.')
     await db.query('SELECT person FROM civil_locations WHERE person IN ($1,$2) ORDER BY person FOR UPDATE',[person.id,doctor.id])
     requireThat((await civilPresence(db,person.id)).world===call.world&&(await civilPresence(db,doctor.id)).world===call.world,'présence','Le médecin et le convoyeur doivent être à destination.')
     await db.query('INSERT INTO relief_deliveries(dose,request,courier,doctor,sponsor) VALUES($1,$2,$3,$4,(SELECT s.house FROM relief_support s JOIN pro_players p ON p.house=s.house WHERE p.id=$3 AND s.request=$2))',[dose.id,id,person.id,doctor.id])
     await db.query('UPDATE college_doses SET relief=NULL,owner=$2 WHERE id=$1',[dose.id,doctor.id])
     if(status.received+1===call.target)await db.query('UPDATE relief_calls SET closed=now() WHERE id=$1',[id])
     await notify(db,doctor.account,'Le convoi humanitaire vous a remis une dose de '+call.cure+'. Elle figure dans votre réserve.')
    }
   }
  }
 }
 await audit(db,a.id,f.operation,id)
}
