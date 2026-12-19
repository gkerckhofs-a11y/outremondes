import { audit, notify, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { uuid } from './professional'
import {activeRoster,affiliations,bodies,isGuild,registerPath,requestMembership,recordAction} from './institution-life'
export {bodies,isGuild,registerPath} from './institution-life'
export const appointmentPath='/regie/empereur#administrateurs'
export async function registerAction(db:Db,a:Actor,f:Fields){
  const id=f.institution,op=f.choix
  requireThat(Object.hasOwn(bodies,id),'institution','Institution inconnue.')
  if(op==='postuler'||op==='retirer-demande')return requestMembership(db,a,id,f)
  const appointment=op==='nommer'||op==='revoquer'
  if(appointment){
    await permit(db,a,'régie')
    await db.query('INSERT INTO institution_admins(institution) VALUES($1) ON CONFLICT DO NOTHING',[id])
  }
  const seat=await one(db,'SELECT * FROM institution_admins WHERE institution=$1 FOR UPDATE',[id])
  const caller=await one(db,activeRoster+' AND p.account=$1',[a.id])
  requireThat(seat && (appointment || caller && caller.person===seat.person),'institution','Gestion réservée à l’administrateur en fonction.')
  requireThat(seat.revision===Number(f.version),'version','Le registre a changé. Actualisez la page.')
  if(op==='publier'||op==='retirer-archive')return recordAction(db,a,id,f)
  const person=op==='revoquer'?seat.person:uuid(f.personne)
  const target=await one(db,`SELECT p.account,m.person FROM people p LEFT JOIN (${activeRoster}) m ON m.person=p.id WHERE p.id=$1`,[person])
  requireThat(target && (op==='revoquer'||op==='retirer'||target.person),'institution','Personnage indisponible.')
  let message:string
  if(appointment){
    requireThat(op==='revoquer'||person!==seat.person,'institution','Mandat déjà attribué.')
    await db.query('UPDATE institution_admins SET person=$2,revision=revision+1 WHERE institution=$1',[id,op==='nommer'?person:null])
    if(seat.person)await db.query("INSERT INTO institution_records(institution,kind,title,subject) VALUES($1,'Fin de mandat','Administration du registre',$2)",[id,seat.person])
    if(op==='nommer')await db.query("INSERT INTO institution_records(institution,kind,title,subject) VALUES($1,'Nomination','Administration du registre',$2)",[id,person])
    if(isGuild(id)&&seat.person){
      // Une admission encore en attente de confirmation est représentée au successeur.
      await db.query("UPDATE pro_affiliations SET state='demandée',reviewer=NULL,revision=revision+1 WHERE guild=$1 AND reviewer=$2 AND state='admise'",[id,seat.person])
    }
    if(op==='nommer' && seat.person){
      const previous=await one(db,'SELECT account FROM people WHERE id=$1',[seat.person])
      if(previous?.account)await notify(db,previous.account,bodies[id]+' · Fin de votre mandat de gestion.')
    }
    message=op==='nommer'?'La Régie vous confie le registre des membres.':'Fin de votre mandat de gestion.'
  }else{
    requireThat(person!==caller!.person,'institution','Un administrateur ne peut statuer sur son propre dossier.')
    if(isGuild(id)){
      requireThat(['accepter','refuser','retirer'].includes(op),'institution','Décision inconnue.')
      const result=await db.query(`UPDATE pro_affiliations SET state=$3,principal=false,
        reviewer=CASE WHEN $3='retirée' THEN reviewer ELSE $4 END,revision=revision+1
        WHERE guild=$1 AND person=$2 AND revision=$5 AND
        (CASE WHEN $3='retirée' THEN state IN ('active','admise') ELSE state='demandée' END)`,
        [id,person,op==='accepter'?'admise':op==='refuser'?'refusée':'retirée',caller!.person,Number(f.dossier)])
      requireThat(result.rowCount===1,'version','Cette affiliation a changé.')
    }else{
      requireThat(['ajouter','retirer','accepter','refuser'].includes(op),'institution','Décision inconnue.')
      if(op==='accepter'||op==='refuser'){
        const request=await db.query(`UPDATE institution_requests SET outcome=$4,ended_at=now()
          WHERE id=$1 AND institution=$2 AND person=$3 AND outcome IS NULL`,
          [uuid(f.demande),id,person,op==='accepter'?'admise':'refusée'])
        requireThat(request.rowCount===1,'version','Cette candidature a déjà été traitée ou retirée.')
      }
      if(op==='ajouter'||op==='accepter'){
        const existing=(await affiliations(db,id,true)).some(x=>x.person===person)
        requireThat(!existing||op==='accepter','institution','Ce personnage fait déjà partie des effectifs.')
        if(!existing)await db.query('INSERT INTO institution_members(institution,person) VALUES($1,$2)',[id,person])
        if(op==='ajouter')await db.query("UPDATE institution_requests SET outcome='admise',ended_at=now() WHERE institution=$1 AND person=$2 AND outcome IS NULL",[id,person])
      }else if(op==='retirer'){
        const result=await db.query('DELETE FROM institution_members WHERE institution=$1 AND person=$2',[id,person])
        requireThat(result.rowCount===1,'version','Cette inscription relève de sa charge ou de son serment.')
      }
    }
    await db.query('UPDATE institution_admins SET revision=revision+1 WHERE institution=$1',[id])
    message=op==='accepter'&&isGuild(id)?'Admission acceptée. Confirmez dans Mes guildes.':op==='refuser'?'Candidature refusée.':op==='retirer'?'Sortie du registre.':'Inscription au registre.'
  }
  if(target.account)await notify(db,target.account,bodies[id]+' · '+message)
  await audit(db,a.id,'institution.'+op,id,person)
  return appointment?appointmentPath:registerPath(id)
}
