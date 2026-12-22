import {activeHouseMemberSql, isLocalMandate, mandateTitle} from './house-mandates'
import {boardAction} from './house-board'
import {sheetStatus,reminderTitle} from './activation'
import { reservedHonour } from './honours-rules'
import { setOpening } from './prelaunch'
import { audit, field, notify, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { configureLaunch, foundingHouse, houseAdministrator, houseLeader, launchEnabled, refreshFeudalRanks, renounceVassalage } from './feudal-v54'
import { assignCanonicalPlayer } from './dynasty-assignment'

export async function assignFoundingDuke(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  const home=field(f,'maison',90)
  requireThat(foundingHouse(home),'maison','Choisissez un duché fondateur.')
  requireThat(f.role,'casting','Sélectionnez explicitement le personnage dans Régie → Casting et rôles.')
  requireThat(await one(db,'SELECT 1 FROM dynasty_roles WHERE candidate::text=$1 AND house=$2',[f.role,home]),
    'casting','Le personnage ne correspond pas au duché.')
  return assignCanonicalPlayer(db,a,{...f,duc:'oui'})
}

export async function launchAction(db:Db,a:Actor,f:Fields) {
  if(f.operation==='prelancement') return setOpening(db,a,f)
  if(f.operation==='mode') return configureLaunch(db,a,f)
  requireThat(f.operation==='duc','action','Action inconnue.')
  return assignFoundingDuke(db,a,f)
}
export async function houseAdminAction(db:Db,a:Actor,f:Fields) {
  if(f.operation==='registre-interne')return boardAction(db,a,f)
  // Les mandats locaux, l’accueil et les distinctions n’activent pas le nouveau régime féodal.
  if(['renier','exclure'].includes(f.operation))requireThat(await launchEnabled(db),'campagne','Cette opération exige l’ouverture du régime féodal V5.4.')
  const home=field(f,'maison',90)
  const leader=await houseLeader(db,a,home)
  requireThat(leader || !['renier','exclure'].includes(f.operation) && await houseAdministrator(db,a,home),
    'mandat_absent','Cette action demande le titre ou le mandat d’administration de la Maison.')
  if(f.operation==='renier') {
    requireThat(f.confirmer==='oui','confirmation','Confirmez la rupture de votre allégeance.')
    return renounceVassalage(db,a,home,field(f,'motif',1000))
  }
  if(f.operation==='accueil') {
    requireThat(['oui','non'].includes(f.ouvert),'choix','Choisissez l’état du recrutement.')
    await db.query('UPDATE houses SET open=$2 WHERE id=$1',[home,f.ouvert==='oui'])
    await audit(db,a.id,'v54.accueil',home,f.ouvert)
    return
  }
  const target=field(f,'compte',90)
  requireThat(/^[a-f0-9-]{36}$/i.test(target),'compte','Compte invalide.')
  const p=await one(db,`SELECT p.id,p.state,p.sheet,s.state seat_state,t.person IS NOT NULL leader
    FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN accounts u ON u.id=s.account LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL
    WHERE s.house=$1 AND s.account=$2 AND u.kind<>'npc' FOR UPDATE OF p`,[home,target])
  requireThat(p,'personnage','Ce joueur ne fait pas partie de votre Maison.')
  if(f.operation==='rappel-activation'){
    const status=sheetStatus({state:p.state,sheet:p.sheet},await launchEnabled(db))
    requireThat(p.seat_state==='préparatoire'&&status.remind,'personnage','Aucune action n’est attendue de ce joueur.')
    requireThat(!await one(db,`SELECT 1 FROM events WHERE ((target=$2 AND reason=$1 AND action='v54.rappel-activation') OR (target=$1 AND action='fiche.relance'))
      AND created_at>now()-interval '72 hours'`,[p.id,home]),'rappel','Un rappel a déjà été envoyé au cours des 72 dernières heures.')
    const h=await one(db,'SELECT name FROM houses WHERE id=$1',[home])
    await notify(db,target,reminderTitle+' · '+h?.name+' vous invite à compléter et valider votre fiche dans Mon personnage.')
    await audit(db,a.id,'v54.rappel-activation',home,p.id)
    return
  }
  if(f.operation==='mandat') {
    requireThat(f.personnage===undefined||f.personnage===p.id,'personnage','Le personnage a changé. Vérifiez la nomination.')
    requireThat(p.state==='actif'&&p.seat_state==='actif','personnage','Le mandat demande un membre actif.')
    const mode=field(f,'choix',20)
    // Les formulaires déjà ouverts transmettent encore un seul champ « role ».
    const keys=Object.keys(f).filter(key=>key.startsWith('mandat-'))
    requireThat(!keys.length || !('role' in f),'mandat','Deux formats de mandat ont été mélangés.')
    const roles=keys.length ? keys.map(key=>key.slice(7)) : [f.role]
    requireThat(keys.every(key=>f[key]==='oui') && roles.every(isLocalMandate) &&
      ['accorder','retirer'].includes(mode),'mandat','Cochez au moins un mandat interne valide.')
    requireThat(leader || !roles.includes('hommage'),'mandat','Le titulaire décide des mandats d’hommage.')
    if(mode==='accorder'){
      requireThat(await one(db,activeHouseMemberSql,[target,home]),'personnage','Le mandat demande un membre actif et vérifié.')
      requireThat(!await houseAdministrator(db,{id:target,elevated:false},home),'mandat','L’administration de la Maison inclut déjà ces droits.')
    }else requireThat(!p.leader,'titre','Les droits du seigneur ne peuvent pas être retirés par ce formulaire.')

    const result=await db.query<{role:string}>(mode==='accorder'
      ? 'INSERT INTO mandates(account,role,scope) SELECT $1,r,$3 FROM unnest($2::text[]) r ON CONFLICT DO NOTHING RETURNING role'
      : 'DELETE FROM mandates WHERE account=$1 AND role=ANY($2::text[]) AND scope=$3 RETURNING role',
      [target,roles,home])
    const changed=result.rows.map(row=>row.role).sort()
    for(const role of changed)await audit(db,a.id,'v54.mandat',home,target+' · '+role+' · '+mode)
    if(changed.length){
      const what=changed.map(mandateTitle).join(', ')
      const inherited=mode==='retirer' && await houseAdministrator(db,{id:target,elevated:false},home)
      await notify(db,target,'Votre Maison '+(mode==='accorder'?'vous confie':'retire')+' les fonctions suivantes — '+what+'.'+
        (inherited?' Vos droits d’administration restent actifs.':''))
    }
    return
  }
  if(f.operation==='honneur') {
    requireThat(p.state==='actif'&&p.seat_state==='actif','personnage','Le titre honorifique demande un membre actif.')
    const label=field(f,'label',80),mode=field(f,'choix',20)
    requireThat(['accorder','retirer'].includes(mode),'choix','Choix invalide.')
    if(mode==='accorder')requireThat(!reservedHonour(label),'titre','Cette décoration relève de la Grande Chancellerie des Honneurs.')
    // Honour labels do not create any noble rank or privileges.
    requireThat(!/\b(lord|lady|baron(?:ne)?|comte(?:sse)?|duc(?:hesse)?|empereur|impératrice|chevalier|chevalière|électeur|électrice)\b/iu.test(label),'titre','Un titre de noblesse ou de chevalerie ne peut être accordé ici.')
    if(mode==='accorder') await db.query('INSERT INTO house_honours_v54(house,person,label,awarded_by) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[home,p.id,label,a.id])
    else await db.query('DELETE FROM house_honours_v54 WHERE house=$1 AND person=$2 AND label=$3',[home,p.id,label])
    await audit(db,a.id,'v54.honneur',home,target+' · '+label+' · '+mode)
    await notify(db,target,'Votre Maison a '+(mode==='accorder'?'accordé':'retiré')+' la distinction « '+label+' ».')
    return
  }
  requireThat(f.operation==='exclure','action','Action inconnue.')
  requireThat(target!==a.id&&!p.leader,'titre','Le titulaire ne peut pas être exclu par ce formulaire.')
  requireThat(f.confirmer==='oui','confirmation','Confirmez l’exclusion.')
  const reason=field(f,'motif',1000)
  // Special military appointments are removed via their own command workflow before exclusion.
  requireThat(!await one(db,`SELECT 1 FROM war_commands c JOIN war_groups g ON g.id=c.army JOIN eco_cycles e ON e.number=c.cycle WHERE g.house=$1 AND e.state<>'publié' AND $2 IN(c.officer,c.deputy)`,[home,target]),'commandement','Révoquez d’abord les commandements militaires en cours de ce personnage.')
  // Preserve identity, sheet, grants, wallets, possessions and completed acts. Only
  // the membership and the rights scoped to the old house are removed.
  const removed=await db.query('DELETE FROM mandates WHERE account=$1 AND scope=$2 RETURNING role',[target,home])
  for(const {role} of removed.rows)if(isLocalMandate(role)||['administration-maison','casting-maison','fiscalité'].includes(role))
    await audit(db,a.id,'v54.mandat',home,target+' · '+role+' · retirer')
  const letters=await db.query(`UPDATE diplomatic_credentials_v64 SET revoked_at=statement_timestamp(),revoked_by=$3
    WHERE house=$1 AND holder=$2 AND revoked_at IS NULL AND until_at>statement_timestamp() RETURNING id`,[home,p.id,a.id])
  for(const letter of letters.rows)await audit(db,a.id,'diplomatie.créance.révoquer',letter.id)
  await db.query('UPDATE invitations SET revoked=true WHERE issuer=$1 AND house=$2 AND used_by IS NULL',[target,home])
  await db.query('DELETE FROM house_honours_v54 WHERE house=$1 AND person=$2',[home,p.id])
  await db.query('UPDATE political_seats SET holder=NULL WHERE seat=$1 AND holder=$2',[home,target])
  const duty=await one(db,"UPDATE house_board SET outcome='annulé',closed_at=now(),closed_by=$3 WHERE house=$1 AND assigned=$2 AND duty IS NOT NULL AND outcome IS NULL RETURNING duty",[home,p.id,leader!.person])
  if(duty)await audit(db,a.id,'v54.fonction',home,p.id+' · '+duty.duty+' · annulé')
  const distribution=await db.query('UPDATE individual_distribution_delegations SET active=false,actor=$3,updated_at=now() WHERE house=$1 AND person=$2 AND active',[home,p.id,a.id])
  if(distribution.rowCount)await audit(db,a.id,'distribution.révoquer',p.id,home+' · Exclusion')
  await db.query('DELETE FROM seats WHERE account=$1 AND house=$2',[target,home])
  await db.query('UPDATE people SET house=NULL,revision=revision+1 WHERE id=$1 AND house=$2',[p.id,home])
  await notify(db,target,'Votre appartenance à la Maison a pris fin : '+reason+'. Votre identité et vos biens personnels sont conservés.')
  await audit(db,a.id,'v54.exclure',home,target+' · '+reason)
}
