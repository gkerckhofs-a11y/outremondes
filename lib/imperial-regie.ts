import { orders, normaliseHonour } from './honours-rules'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { administrativeSovereign, imperialAppointmentAction, imperialRecipe } from './imperial-appointments'
import { accountLegalStatus } from './legal-access'
import { imperialCommissionAction } from './imperial-commissions'
import { member, memberSql, uuid } from './politics'

export const imperialRegiePath='/regie/empereur'
export const judicialDignities={
  'grand-juge':'Grand Juge',
  juge:'Juge de la Cour des Sceaux',
  'juge-suppleant':'Juge suppléant de la Cour des Sceaux',
} as const
const kinds=[...Object.keys(judicialDignities),'mission','distinction']
const reserved=/\b(empereurs?|imperatrices?|souverains?|souveraines?|regents?|regentes?|ducs?|duchesses?|comtes?|comtesses?|barons?|baronnes?|lords?|ladys?|chevaliers?|chevalieres?|chanceliers?|chancelieres?|argentiers?|argentieres?|marechaux|marechales?|herauts?|gardien(?:ne)? des passages|commissaires? imperia(?:l|le|ux|les)|juges?|senateurs?|senatrices?|regie|anoblissement)\b/u
export const isReservedDignity=(label:string)=>orders.some(([title])=>normaliseHonour(title)===normaliseHonour(label))||reserved.test(label.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[-’']/gu,' '))

export async function imperialDignities(db:Db) {
  return rows(db,`SELECT d.*,p.sheet->>'nom' AS name,p.account,h.name house_name
    FROM imperial_dignities_v541 d JOIN people p ON p.id=d.person LEFT JOIN houses h ON h.id=p.house
    ORDER BY d.ended_at NULLS FIRST,d.granted_at DESC,d.id`)
}

export async function imperialRegieAction(db:Db,actor:Actor,f:Fields) {
  await permit(db,actor,'régie')
  requireThat(await imperialRecipe(db),'nomination','Le Gouvernement impérial est fermé.')
  if(['nommer','installer','retirer','ouvrir','clore'].includes(f.operation))
    return imperialAppointmentAction(db,actor,f,true)
  if(f.operation.startsWith('commission-')) {
    if(f.operation==='commission-proposer')requireThat(await accountLegalStatus(db,field(f,'titulaire',36))==='admis','personnage','Le candidat doit avoir accepté les conditions en vigueur.')
    return imperialCommissionAction(db,actor,{...f,operation:f.operation.slice('commission-'.length)},true)
  }
  const id=field(f,'document',36)
  requireThat(uuid(id),'nomination','Référence invalide.')
  if(f.operation==='clore-dignite') {
    requireThat(f.confirmer==='oui','confirmation','Confirmez la fin de la dignité.')
    const reason=field(f,'motif',1000)
    const ended=await one(db,`UPDATE imperial_dignities_v541 SET ended_at=now(),ended_by=$2,end_reason=$3
      WHERE id=$1 AND ended_at IS NULL RETURNING person,label`,[id,actor.id,reason])
    requireThat(ended,'nomination','Cette dignité est déjà close ou indisponible.')
    const person=await one(db,'SELECT account FROM people WHERE id=$1',[ended.person])
    if(person?.account)await notify(db,person.account,'Votre dignité « '+ended.label+' » prend fin : '+reason)
    await audit(db,actor.id,'régie.imperium.dignite.clore',id,reason)
    return
  }
  requireThat(f.operation==='dignite','nomination','Opération inconnue.')
  requireThat(f.confirmer==='oui','confirmation','Confirmez l’acte de nomination ou de distinction.')
  requireThat(await administrativeSovereign(db),'nomination','La Couronne doit être reconnue avant cette attribution.')
  const account=field(f,'titulaire',36),kind=field(f,'kind',30)
  requireThat(uuid(account)&&kinds.includes(kind),'nomination','Choisissez un personnage et une catégorie.')
  const target=await member(db,account)
  requireThat(target&&await accountLegalStatus(db,account)==='admis'&&
    !await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[target.person]),'personnage','Personnage actif et admis requis.')
  const judicial=Object.hasOwn(judicialDignities,kind)
  const label=judicial?judicialDignities[kind as keyof typeof judicialDignities]:field(f,'label',100)
  if(judicial)requireThat(f.confirmations==='oui','nomination','La Cour des Sceaux exige un acte conjoint des deux Chambres.')
  else requireThat(!isReservedDignity(label),'nomination','Utilisez la procédure de l’office, de la noblesse ou du siège concerné.')
  const basis=field(f,'reference',300)+' · '+field(f,'motif',1000)
  const old=await one(db,'SELECT * FROM imperial_dignities_v541 WHERE id=$1',[id])
  if(old){requireThat(old.person===target.person&&old.kind===kind&&old.label===label&&old.basis===basis&&old.granted_by===actor.id,'nomination','Cette référence est déjà utilisée.');return}
  if(judicial) {
    requireThat(!await one(db,"SELECT 1 FROM imperial_dignities_v541 WHERE person=$1 AND kind IN ('grand-juge','juge','juge-suppleant') AND ended_at IS NULL",[target.person]),'nomination','Ce personnage exerce déjà une charge judiciaire.')
    if(kind==='grand-juge')requireThat(!await one(db,"SELECT 1 FROM imperial_dignities_v541 WHERE kind='grand-juge' AND ended_at IS NULL"),'nomination','La charge de Grand Juge est déjà occupée.')
  }
  requireThat(!await one(db,'SELECT 1 FROM imperial_dignities_v541 WHERE person=$1 AND kind=$2 AND lower(label)=lower($3) AND ended_at IS NULL',[target.person,kind,label]),'nomination','Cette dignité est déjà attribuée.')
  await db.query('INSERT INTO imperial_dignities_v541(id,person,kind,label,basis,granted_by) VALUES($1,$2,$3,$4,$5,$6)',[id,target.person,kind,label,basis,actor.id])
  await audit(db,actor.id,'régie.imperium.dignite',id,kind+' · '+basis)
  await notify(db,account,'Votre dignité « '+label+' » est enregistrée au registre impérial.')
}

export async function publicImperialDignities(db:Db) {
  return rows(db,`SELECT d.id,d.kind,d.label,p.sheet->>'nom' name
    FROM imperial_dignities_v541 d JOIN people p ON p.id=d.person AND p.published
    JOIN (${memberSql}) m ON m.person=p.id
    WHERE d.ended_at IS NULL AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions death WHERE death.person=p.id)
    ORDER BY d.kind,d.label,name`)
}
