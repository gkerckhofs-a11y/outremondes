import {one,rows,notify,pool,transaction,type Db} from './db'
import {effectiveMandatesSql} from './house-mandates'
import {launchEnabled} from './feudal-v54'

const messages={
  candidature:['Une nouvelle candidature pour votre Maison','Un joueur souhaite rejoindre votre Maison. Consultez sa candidature dans Recrutement.','/recrutement'],
  attente:['Une candidature attend votre réponse','Une candidature reste sans réponse depuis 48 heures.','/recrutement'],
  bienvenue:['Votre Maison vous ouvre ses portes !','Vous avez rejoint votre Maison. Si votre personnage est en attente, complétez sa fiche et validez-la pour commencer à jouer.','/personnage'],
  refus:['Votre candidature dans Outreciel','La Maison n’a pas retenu votre candidature. Votre fiche reste disponible. Découvrez les autres Maisons qui recrutent.','/maisons'],
  offre:['Une Maison souhaite vous accueillir','Vous avez reçu une proposition de recrutement. Vous disposez de sept jours pour y répondre dans votre accueil.','/accueil'],
  activation:['Votre personnage vous attend','Votre brouillon est conservé. Reprenez votre fiche et validez-la pour rejoindre le jeu.','/personnage'],
} as const
type Kind=keyof typeof messages

export async function queueMail(db:Db,account:string,kind:Kind,house:string,key:string,application:string|null=null){
  await db.query(`INSERT INTO recruitment_mail(account,event_key,kind,house,application)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[account,kind+'/'+key,kind,house,application])
}
export async function alertRecruiters(db:Db,app:{id:string;house:string},name:string,kind:'candidature'|'attente'){
  const recipients=await rows(db,`SELECT DISTINCT m.account FROM ${effectiveMandatesSql} m JOIN accounts a ON a.id=m.account
    WHERE m.scope=$1 AND m.role='recruter' AND a.verified AND NOT a.suspended AND a.kind<>'npc'`,[app.house])
  for(const r of recipients){
    await notify(db,r.account,name+' · '+(kind==='attente'?'Une candidature attend votre réponse depuis 48 heures.':'Nouvelle candidature à traiter dans Recrutement.'),{application:app.id})
    await queueMail(db,r.account,kind,app.house,app.id,app.id)
  }
}
export async function scheduleRecruitment(db:Db){
  await db.query("UPDATE applications SET state='retirée' WHERE recruiter_offer AND state='proposée' AND expires<=now()")
  const due=await rows(db,`UPDATE applications SET reminded_at=now() WHERE id IN (
    SELECT id FROM applications WHERE state='envoyée' AND reminded_at IS NULL
      AND created_at<=now()-interval '48 hours'
      AND created_at>=(SELECT applied_at FROM migrations WHERE name='183-premiers-pas.sql')
      ORDER BY created_at LIMIT 100) RETURNING id,house,(SELECT name FROM houses WHERE id=applications.house) name`)
  for(const x of due)await alertRecruiters(db,{id:x.id,house:x.house},x.name,'attente')
  const {remindPending}=await import('./activation')
  await remindPending(db,await launchEnabled(db))
}

// Reserve work after commit. A failed SMTP connection never rolls back an admission.
export async function deliverRecruitment(){
  const {sendMail,origin}=await import('./auth')
  for(let i=0;i<30;i++){
    const m=await one(pool(),`WITH next AS (
      SELECT account,event_key FROM recruitment_mail WHERE finished IS NULL AND due<=now() AND attempts<6
      ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED)
      UPDATE recruitment_mail m SET attempts=attempts+1,due=now()+interval '10 minutes'
      FROM next n WHERE m.account=n.account AND m.event_key=n.event_key RETURNING m.*`)
    if(!m)break
    const target=await one(pool(),`SELECT a.email,a.kind,h.name FROM accounts a JOIN houses h ON h.id=$2
      LEFT JOIN applications x ON x.id=$4 LEFT JOIN seats s ON s.account=a.id AND s.house=h.id
      WHERE a.id=$1 AND a.verified AND NOT a.suspended AND a.kind<>'npc' AND CASE
      WHEN $3 IN ('candidature','attente') THEN x.state='envoyée' AND EXISTS(
        SELECT FROM ${effectiveMandatesSql} r WHERE r.account=a.id AND r.scope=h.id AND r.role='recruter')
      WHEN $3='activation' THEN s.state='préparatoire' AND EXISTS(SELECT FROM people p WHERE p.account=a.id AND p.state IN ('brouillon','correction','refusé','soumis'))
      WHEN $3='bienvenue' THEN s.account IS NOT NULL
      WHEN $3='offre' THEN x.state='proposée' AND x.expires>now()
      WHEN $3='refus' THEN x.state='refusée' AND NOT EXISTS(SELECT FROM seats WHERE account=a.id)
      ELSE false END`,[m.account,m.house,m.kind,m.application])
    if(target && (target.kind==='player' || process.env.MAIL_MODE==='file' && process.env.CAMPAIGN_KIND==='test')){
      const [subject,body,path]=messages[m.kind as Kind]
      const portal=origin()==='https://outreciel-lot1--outreciel-4dd0d.europe-west4.hosted.app'?'https://outreciel.be':origin()
      const anchor=['candidature','attente'].includes(m.kind)?'#demande-'+m.application:''
      try{
        await sendMail(target.email,'Outreciel — '+subject,target.name+'\n\n'+body+'\n\n'+portal+path+anchor)
      }catch{console.warn('Courrier de recrutement différé',m.kind,m.attempts);continue}
    }
    await pool().query('UPDATE recruitment_mail SET finished=now() WHERE account=$1 AND event_key=$2',[m.account,m.event_key])
  }
}

let nextSweep=0
export async function recruitmentTick(force=false){
  try{
    if(Date.now()>=nextSweep){
      nextSweep=Date.now()+300000
      await transaction(scheduleRecruitment)
    }else if(!force)return
    await deliverRecruitment()
  }catch{console.warn('Relève du recrutement différée')}
}
