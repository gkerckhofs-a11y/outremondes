import { audit, notify, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { member, memberSql } from './politics'
import { guilds, chapters, uuid } from './professional'

export const bodies:Record<string,string>={
  couronne:'Couronne',gouvernement:'Gouvernement impérial',lords:'Chambre des Lords',
  'chambre-guildes':'Chambre des Guildes','college-electoral':'Collège électoral',
  garde:'Garde impériale',honneurs:'Grande Chancellerie des Honneurs',
  'cour-des-sceaux':'Cour des Sceaux',medecine:'Collège impérial de médecine',
  'trois-voix':'Conseil des Trois Voix',naera:'Naëra',eren:'Éren',ilyr:'Ilyr',
  ...guilds,...chapters
}
export const isGuild=(id:string)=>Object.hasOwn(guilds,id)
export const registerPath=(id:string)=>'/institutions/registre-'+id
export const appointmentPath='/regie/empereur#administrateurs'
export async function registerAction(db:Db,a:Actor,f:Fields){
  const id=f.institution,op=f.choix
  requireThat(Object.hasOwn(bodies,id),'institution','Institution inconnue.')
  const appointment=op==='nommer'||op==='revoquer'
  if(appointment){
    await permit(db,a,'régie')
    await db.query('INSERT INTO institution_admins(institution) VALUES($1) ON CONFLICT DO NOTHING',[id])
  }
  const seat=await one(db,'SELECT * FROM institution_admins WHERE institution=$1 FOR UPDATE',[id])
  const caller=await member(db,a.id)
  requireThat(seat && (appointment || caller && caller.person===seat.person),'institution','Gestion réservée à l’administrateur en fonction.')
  requireThat(seat.revision===Number(f.version),'version','Le registre a changé. Actualisez la page.')
  const person=op==='revoquer'?seat.person:uuid(f.personne)
  const target=await one(db,`SELECT p.account,m.person FROM people p LEFT JOIN (${memberSql}) m ON m.person=p.id WHERE p.id=$1`,[person])
  requireThat(target && (op==='revoquer'||op==='retirer'||target.person),'institution','Personnage indisponible.')
  let message:string
  if(appointment){
    requireThat(op==='revoquer'||person!==seat.person,'institution','Mandat déjà attribué.')
    await db.query('UPDATE institution_admins SET person=$2,revision=revision+1 WHERE institution=$1',[id,op==='nommer'?person:null])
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
      requireThat(op==='ajouter'||op==='retirer','institution','Décision inconnue.')
      const result=await db.query(op==='ajouter'
        ?'INSERT INTO institution_members(institution,person) VALUES($1,$2) ON CONFLICT DO NOTHING'
        :'DELETE FROM institution_members WHERE institution=$1 AND person=$2',[id,person])
      requireThat(result.rowCount===1,'version','Le registre a changé.')
    }
    await db.query('UPDATE institution_admins SET revision=revision+1 WHERE institution=$1',[id])
    message=op==='accepter'?'Admission acceptée. Confirmez dans Mes guildes.':op==='refuser'?'Candidature refusée.':op==='retirer'?'Sortie du registre.':'Inscription au registre.'
  }
  if(target.account)await notify(db,target.account,bodies[id]+' · '+message)
  await audit(db,a.id,'institution.'+op,id,person)
  return appointment?appointmentPath:registerPath(id)
}
