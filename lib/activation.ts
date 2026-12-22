import {queueMail} from './recruitment-mail'
import { startingJobs, catalogue } from './catalogue'
import { notify,one,type Db } from './db'

export const circles = ['Régie','Maison','Public RP','Organisation ciblée']
export const welcomeTitle='Votre Maison vous ouvre ses portes !'
export const reminderTitle='Votre Maison attend votre fiche'
export const editableSheet=(state:string)=>['brouillon','correction','refusé'].includes(state)

export function missingFields(sheet:Record<string,string>) {
  const missing:{step:number;label:string}[]=[]
  const need=(step:number,label:string,valid:unknown)=>{if(!valid)missing.push({step,label})}
  need(1,'Nom du personnage',sheet.nom?.trim())
  need(1,'Monde d’origine',sheet.origine?.trim())
  need(1,'Présentation publique',sheet.présentation?.trim())
  need(2,'Histoire du personnage',sheet.histoire?.trim())
  need(2,'Ambition',sheet.ambition?.trim())
  const job=startingJobs.find(j=>j.id===sheet.métier)
  need(3,'Métier civil',job)
  need(3,'Compétence complémentaire du métier',job?.options.includes(sheet.complément))
  for(let i=1;i<=3;i++){
    need(3,['','Rumeur favorable','Rumeur ambiguë','Rumeur de rencontre'][i],sheet['rumeur'+i]?.trim())
    need(3,'Destinataires de la rumeur '+i,circles.includes(sheet['cercle'+i]))
  }
  return missing
}
export const finalPath=(sheet:Record<string,string>)=>'/personnage?etape='+(missingFields(sheet)[0]?.step??4)
export function sheetStatus(p:{state:string;sheet:Record<string,string>},modern:boolean){
  if(p.state==='actif')return {title:'🟢 Actif',hint:'Les mandats peuvent être attribués.',remind:false}
  if(p.state==='approuvé')return {title:'Fiche validée',hint:'L’activation attend la reconnaissance de la Maison.',remind:false}
  if(p.state==='soumis'&&!modern)return {title:'Examen par la Régie',hint:'La fiche a été transmise à la Régie.',remind:false}
  if(editableSheet(p.state)&&missingFields(p.sheet).length)
    return {title:'🟠 Fiche incomplète',hint:'Le joueur doit compléter sa fiche.',remind:true}
  if(editableSheet(p.state)||p.state==='soumis')
    return {title:'🟡 En attente de validation',hint:modern?'Le joueur doit valider sa fiche.':'Le joueur doit soumettre sa fiche à la Régie.',remind:true}
  return {title:p.state,hint:'Aucun mandat disponible.',remind:false}
}
export const houseLabel=(name:string)=>/^maison\s/i.test(name)?name:'Maison '+name
export async function welcomeApplicant(db:Db,account:string,h:Record<string,any>,reply='',invited=false){
  const pending=await one(db,"INSERT INTO activation_due(account) SELECT account FROM seats WHERE account=$1 AND house=$2 AND state='préparatoire' AND NOT EXISTS(SELECT FROM people p WHERE p.account=seats.account AND p.state='actif') ON CONFLICT(account) DO UPDATE SET account=excluded.account RETURNING account",[account,h.id])
  if(!invited){
    const seat=await one(db,'SELECT confirmed_at::text stamp FROM seats WHERE account=$1',[account])
    if(seat)await queueMail(db,account,'bienvenue',h.id,h.id+'/'+seat.stamp)
  }
  await notify(db,account,(welcomeTitle+(invited?' Vous avez accepté votre invitation.':' Votre candidature a été acceptée.')+(['historique','reconnu'].includes(h.state)?' Vous appartenez désormais à la ':' Vous rejoignez le projet de ')+houseLabel(h.name)+'. '+
    (pending?'Complétez et validez votre fiche pour prendre pleinement part aux affaires de l’Imperium. ':!['historique','reconnu'].includes(h.state)?'Votre personnage reste Sans Maison et actif jusqu’à la reconnaissance du projet. ':'Votre personnage est déjà actif. ')+reply).trim())
}
export async function claimActivation(db:Db,account:string,modern:boolean){
  const row=await one(db,`DELETE FROM activation_due d USING seats s,people p
    WHERE s.account=$1 AND d.account=s.account AND s.state='préparatoire' AND p.house=s.house AND p.account=s.account
    AND (p.state IN ('brouillon','correction','refusé') OR ($2 AND p.state='soumis')) RETURNING p.sheet,p.state`,[account,modern])
  return row?(row.state==='soumis'?'/personnage':finalPath(row.sheet)):null
}
export async function confirmation(db:Db,account:string){
  const row=await one(db,'SELECT state,house FROM people WHERE account=$1',[account])
  if(row?.state==='actif')return row.house?'Votre personnage est actif ! Votre Nexus est ouvert. Votre Maison peut désormais vous confier un mandat.':'Votre personnage est actif, Sans Maison ! Votre Nexus est ouvert.'
  if(row?.state==='approuvé')return 'Fiche validée. Votre personnage sera activé dès la reconnaissance de sa Maison.'
  return 'Fiche transmise à la Régie pour examen.'
}

// Only pending players receive a single in-game reminder per admission.
// Run inside the same campaign transaction as admission and manual reminders.
export async function remindPending(db:Db,modern:boolean,account:string|null=null){
  const due=await db.query(`SELECT p.id,p.account,s.house,s.confirmed_at FROM people p JOIN seats s
    ON s.account=p.account AND s.house=p.house
    JOIN accounts a ON a.id=p.account
    WHERE ($1::uuid IS NULL OR p.account=$1) AND s.state='préparatoire'
    AND a.verified AND NOT a.suspended AND a.kind='player'
    AND (p.state IN ('brouillon','correction','refusé') OR ($2 AND p.state='soumis'))
    AND s.confirmed_at<=now()-interval '72 hours'
    AND NOT EXISTS (SELECT 1 FROM events e WHERE e.created_at>=s.confirmed_at AND (
      (e.target=p.id::text AND e.action='fiche.relance') OR
      (e.created_at>now()-interval '72 hours' AND (
        (e.target=p.id::text AND e.action='fiche.brouillon') OR
        (e.target=s.house AND e.reason=p.id::text AND e.action='v54.rappel-activation')
      ))))
    ORDER BY s.confirmed_at,p.id LIMIT 100 FOR UPDATE OF p`,[account,modern])
  for(const p of due.rows){
    if(await one(db,"SELECT 1 FROM migrations WHERE name='183-premiers-pas.sql' AND applied_at<=$1",[p.confirmed_at]))
      await queueMail(db,p.account,'activation',p.house,p.id+'/'+p.confirmed_at.toISOString())
    await notify(db,p.account,reminderTitle+' · Reprenez votre fiche dans Mon personnage. Votre brouillon est conservé.')
    await db.query("INSERT INTO events(action,target) VALUES('fiche.relance',$1)",[p.id])
  }
  return due.rows.length
}
