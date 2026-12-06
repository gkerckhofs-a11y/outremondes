import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { individualModule, requireIndividualModule } from './individual-modules'
import { economyTest } from './economy-ledger'
import { uuid } from './professional'
const symptoms=['Fatigue de traversée','Échos de la Nacre','Blessure de scène','Trouble de la mémoire astrale']
export const fictionalSymptoms=[...symptoms]
export async function healthAction(db:Db,a:Actor,f:Fields){
  requireThat(await economyTest(db),'campagne','Ce registre appartient au pilote.')
  const id=uuid(f.id)
  if(f.operation==='proposer'){
    await permit(db,a,'régie');await requireIndividualModule(db,'santé')
    const patient=await one(db,'SELECT id,account FROM pro_players WHERE id=$1',[uuid(f.patient)])
    const hours=Number(f.heures)
    requireThat(patient && symptoms.includes(f.symptome) && Number.isInteger(hours)&&hours>=1&&hours<=48,'scène','Choisissez un état fictionnel et une durée de 1 à 48 heures.')
    const result=await db.query(`INSERT INTO health_cases(id,person,state,symptom,finding,until_at,registrar)
      VALUES($1,$2,'proposé',$3,$4,statement_timestamp()+$5*interval '1 hour',$6) ON CONFLICT DO NOTHING`,[id,patient.id,f.symptome,field(f,'cause',300),hours,a.id])
    if(result.rowCount)await notify(db,patient.account,'Une scène de santé fictionnelle est proposée dans votre terminal.')
    return
  }
  const p=await one(db,'SELECT * FROM pro_players WHERE account=$1',[a.id]),c=await one(db,'SELECT *,until_at>statement_timestamp() AS live FROM health_cases WHERE id=$1 FOR UPDATE',[id])
  requireThat(c && p && (c.person===p.id||c.doctor===p.id&&p.profession==='MEDECIN'),'dossier','Cette scène est indisponible.')
  if(c.person===p.id && f.operation==='retirer'){
    await db.query("UPDATE health_cases SET state='clos',doctor=NULL,revision=revision+1 WHERE id=$1 AND state<>'clos'",[id]);return
  }
  requireThat(c.live && c.revision===Number(f.version) && c.state!=='clos','version','Cette proposition a expiré ou a changé.')
  if(c.person===p.id && f.operation==='accepter'){
    requireThat(c.state==='proposé','état','La scène est déjà engagée.')
    await db.query("UPDATE health_cases SET state='actif',revision=revision+1 WHERE id=$1",[id])
  } else if(c.person===p.id && f.operation==='autoriser'){
    const d=await one(db,"SELECT id FROM pro_players WHERE id=$1 AND profession='MEDECIN'",[uuid(f.medecin)])
    requireThat(c.state==='actif' && d && d.id!==p.id,'médecin','Choisissez un autre personnage médecin.')
    await db.query("UPDATE health_cases SET doctor=$2,examined=false,note='',treatment='',revision=revision+1 WHERE id=$1",[id,d.id])
  } else if(p.id===c.doctor && f.operation==='examiner' && c.state==='actif'){
    await db.query('UPDATE health_cases SET examined=true,revision=revision+1 WHERE id=$1',[id])
  } else if(p.id===c.doctor && f.operation==='proposer-soin' && c.examined && c.state==='actif'){
    await db.query('UPDATE health_cases SET note=$2,treatment=$3,revision=revision+1 WHERE id=$1',[id,field(f,'note',400),field(f,'soin',300)])
  } else {
    requireThat(c.person===p.id&&c.state==='actif'&&c.treatment&&f.operation==='consentir-soin','consentement','Le patient doit confirmer ce soin proposé.')
    await db.query("UPDATE health_cases SET state='clos',revision=revision+1 WHERE id=$1",[id])
  }
  await audit(db,a.id,'santé.'+f.operation,id)
}
export async function healthDesk(db:Db,a:Actor){
  if(!await economyTest(db))return null
  const person=await one(db,'SELECT * FROM pro_players WHERE account=$1',[a.id])
  if(!person)return null
  const cases=await rows(db,`SELECT c.id,c.person=$1 AS patient,c.symptom,c.revision,c.state,c.until_at,c.until_at>statement_timestamp() AS live,
    c.note,c.treatment,c.examined,CASE WHEN c.doctor=$1 AND c.examined THEN c.finding END AS finding,
    p.name AS name,d.name AS doctor FROM health_cases c JOIN pro_players p ON p.id=c.person LEFT JOIN pro_players d ON d.id=c.doctor
    WHERE c.person=$1 OR c.doctor=$1 AND $2 AND c.state='actif' AND c.until_at>statement_timestamp() ORDER BY c.until_at DESC,c.id`,[person.id,person.profession==='MEDECIN'])
  return {cases,active:await individualModule(db,'santé'),doctors:await rows(db,"SELECT id,name FROM pro_players WHERE profession='MEDECIN' AND id<>$1 ORDER BY name,id",[person.id])}
}
