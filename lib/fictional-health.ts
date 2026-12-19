import {codex} from './medical-codex'
import { publishedScenarios,writeHealthScenario } from './health-scenarios'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { individualModule, requireIndividualModule } from './individual-modules'
import {collegeAction} from './college-actions'
import {prescribe,releaseDose,setOffer} from './officine'
import { publishSurvey } from './college-surveys'
import { available, personalAccount, post, economyTest } from './economy-ledger'
import { uuid } from './professional'
const symptoms=['Fatigue de traversée','Échos de la Nacre','Blessure de scène','Trouble de la mémoire astrale']
export const fictionalSymptoms=[...symptoms]
export async function healthAction(db:Db,a:Actor,f:Fields){
  requireThat(await economyTest(db),'campagne','Ce registre appartient au pilote.')
  if(['brouillon','publier-modèle','retirer-modèle'].includes(f.operation))return writeHealthScenario(db,a,f)
  if(f.operation.startsWith('secours-'))return (await import('./relief')).reliefAction(db,a,f)
  if(f.operation.startsWith('veille-'))return (await import('./college-watch')).watchAction(db,a,f)
  if(f.operation==='stock-remede'){await permit(db,a,'régie');return setOffer(db,a,f)}
  if(f.operation.startsWith('college-'))return collegeAction(db,a,f)
  if(f.operation==='expertise')return publishSurvey(db,a,f)
  const id=uuid(f.id)
  if(f.operation==='proposer'){
    await permit(db,a,'régie');await requireIndividualModule(db,'santé')
    const patient=await one(db,'SELECT id,account FROM pro_players WHERE id=$1',[uuid(f.patient)])
    const model=f.modele?(await publishedScenarios(db)).find(v=>v.id+'/'+v.edition===f.modele):undefined
    const hours=model?.duration??Number(f.heures),symptom=model?.symptom??f.symptome
    requireThat(patient && (f.modele?model:symptoms.includes(symptom)) && Number.isInteger(hours)&&hours>=1&&hours<=48,'scène','Choisissez une édition disponible et une durée de 1 à 48 heures.')
    const finding=model?.finding??field(f,'cause',300)
    const previous=await one(db,'SELECT person,symptom,finding FROM health_cases WHERE id=$1',[id])
    if(previous){requireThat(previous.person===patient.id&&previous.symptom===symptom&&previous.finding===finding,'référence','Ce numéro correspond à une autre scène.');return}
    const result=await db.query(`INSERT INTO health_cases(id,person,state,symptom,finding,until_at,registrar)
      VALUES($1,$2,'proposé',$3,$4,statement_timestamp()+$5*interval '1 hour',$6) ON CONFLICT DO NOTHING`,[id,patient.id,symptom,finding,hours,a.id])
    if(model&&result.rowCount)await db.query('INSERT INTO health_case_sources VALUES($1,$2,$3)',[id,model.id,model.edition])
    if(result.rowCount)await notify(db,patient.account,'Une scène de santé fictionnelle est proposée dans votre terminal.')
    return
  }
  const p=await one(db,'SELECT * FROM pro_players WHERE account=$1',[a.id]),c=await one(db,'SELECT *,until_at>statement_timestamp() AS live FROM health_cases WHERE id=$1 FOR UPDATE',[id])
  requireThat(c && p && (c.person===p.id||c.doctor===p.id&&p.profession==='MEDECIN'),'dossier','Cette scène est indisponible.')
  if(c.person===p.id && f.operation==='retirer'){
    await releaseDose(db,id)
    await db.query("UPDATE health_cases SET state='clos',doctor=NULL,fee=0,note='',treatment='',revision=revision+1 WHERE id=$1 AND state<>'clos'",[id]);return
  }
  requireThat(c.live && c.revision===Number(f.version) && c.state!=='clos','version','Cette proposition a expiré ou a changé.')
  if(c.person===p.id && f.operation==='accepter'){
    requireThat(c.state==='proposé','état','La scène est déjà engagée.')
    await db.query("UPDATE health_cases SET state='actif',revision=revision+1 WHERE id=$1",[id])
  } else if(c.person===p.id && f.operation==='autoriser'){
    const d=await one(db,"SELECT id,account FROM pro_players WHERE id=$1 AND profession='MEDECIN' AND account IS NOT NULL",[uuid(f.medecin)])
    requireThat(c.state==='actif' && d && d.id!==p.id,'médecin','Choisissez un autre personnage médecin.')
    await releaseDose(db,id)
    await db.query("UPDATE health_cases SET doctor=$2,fee=0,examined=false,note='',treatment='',revision=revision+1 WHERE id=$1",[id,d.id])
    await notify(db,d.account,'Une consultation vous attend dans votre cabinet médical.')
  } else if(p.id===c.doctor && f.operation==='examiner' && c.state==='actif'){
    await db.query('UPDATE health_cases SET examined=true,revision=revision+1 WHERE id=$1',[id])
  } else if(p.id===c.doctor && f.operation==='proposer-soin' && c.examined && c.state==='actif'){
    await prescribe(db,id,p.id,c.person,f.reserve||'')
    const amount=f.honoraires??'0'
    requireThat(/^\d{1,6}$/.test(amount)&&Number(amount)<=100000,'honoraires','Indiquez un montant entier entre 0 et 100 000 crédits.')
    if(Number(amount))await requireIndividualModule(db,'santé')
    await db.query('UPDATE health_cases SET note=$2,treatment=$3,fee=$4,revision=revision+1 WHERE id=$1',[id,field(f,'note',400),field(f,'soin',300),Number(amount)])
    const recipient=await one(db,'SELECT account FROM pro_players WHERE id=$1',[c.person])
    if(recipient?.account)await notify(db,recipient.account,'Une proposition de soin est disponible dans votre carnet de santé.')
  } else {
    requireThat(c.person===p.id&&c.state==='actif'&&c.treatment&&f.operation==='consentir-soin','consentement','Le patient doit confirmer ce soin proposé.')
    const doctor=await one(db,"SELECT name,account FROM pro_players WHERE id=$1 AND profession='MEDECIN'",[c.doctor])
    requireThat(doctor&&doctor.account&&doctor.account!==a.id,'médecin','Choisissez à nouveau un médecin disponible.')
    const dose=await one(db,'SELECT * FROM college_doses WHERE incident=$1 AND used_at IS NULL FOR UPDATE',[id])
    if(dose){
      await requireIndividualModule(db,'santé')
      requireThat(f.dose===dose.id&&[c.person,c.doctor].includes(dose.owner),'remède','Confirmez la dose proposée.')
      await db.query('UPDATE college_doses SET used_at=now() WHERE id=$1',[dose.id])
    }
    if(c.fee>0){
      requireThat(f.montant===String(c.fee),'devis','Vérifiez le montant proposé avant de confirmer.')
      const {cycle}=await requireIndividualModule(db,'santé')
      const from=personalAccount(p.id),to=personalAccount(c.doctor)
      requireThat(await available(db,from,'C')>=c.fee,'solde','Crédits insuffisants. Vous pouvez demander une révision du devis ou quitter la scène.')
      await post(db,{id:'consultation/'+id,cycle,kind:'honoraires',actor:a.id,label:'Prestation professionnelle',detail:{}},[{asset:'C',units:c.fee,from,to}])
    }
    await db.query("UPDATE health_cases SET state='clos',treated_at=now(),practitioner=$2,revision=revision+1 WHERE id=$1",[id,doctor.name])
    await notify(db,doctor.account,'Votre proposition de soin a été acceptée. Consultation terminée.')
  }
  await audit(db,a.id,'santé.'+f.operation,id)
}
export async function healthDesk(db:Db,a:Actor){
  if(!await economyTest(db))return null
  const person=await one(db,'SELECT * FROM pro_players WHERE account=$1',[a.id])
  if(!person)return null
  const cases=await rows(db,`SELECT cv.incident IS NOT NULL AS automatic,c.id,c.person=$1 AS patient,c.symptom,c.revision,c.state,c.until_at,c.until_at>statement_timestamp() AS live,
    doses.id dose,doses.cure,doses.owner=c.person personal,c.fee,c.practitioner,c.treated_at,c.note,c.treatment,c.examined,s.severity,s.constraint_text,s.adjustment,cs.edition,CASE WHEN c.doctor=$1 AND c.examined THEN s.remedy END AS remedy,CASE WHEN c.doctor=$1 AND c.examined THEN c.finding END AS finding,
    p.name AS name,d.name AS doctor FROM health_cases c LEFT JOIN college_visits cv ON cv.incident=c.id LEFT JOIN college_doses doses ON doses.incident=c.id LEFT JOIN health_case_sources cs ON cs.incident=c.id LEFT JOIN health_scenarios s ON s.id=cs.model AND s.edition=cs.edition JOIN pro_players p ON p.id=c.person LEFT JOIN pro_players d ON d.id=c.doctor
    WHERE c.person=$1 OR c.doctor=$1 AND $2 AND c.state='actif' AND c.until_at>statement_timestamp() ORDER BY c.until_at DESC,c.id`,[person.id,person.profession==='MEDECIN'])
  for(const c of cases)if(c.automatic){
    const entry=codex.find(x=>x.symptom===c.symptom)
    if(entry){
      c.edition=1
      c.severity=entry.severity
      c.constraint_text=entry.constraint_text
      c.adjustment=entry.adjustment
      if(c.finding)c.remedy=entry.remedy
    }
  }
  return {cases,physician:person.profession==='MEDECIN',balance:await available(db,personalAccount(person.id),'C'),active:await individualModule(db,'santé'),doctors:await rows(db,"SELECT id,name FROM pro_players WHERE profession='MEDECIN' AND account IS NOT NULL AND id<>$1 ORDER BY name,id",[person.id])}
}
