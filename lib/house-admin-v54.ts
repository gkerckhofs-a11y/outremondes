import { audit, field, notify, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { configureLaunch, foundingHouse, foundingRefs, houseLeader, launchEnabled, localMandates, refreshFeudalRanks, renounceVassalage } from './feudal-v54'
import { accountLegalStatus } from './legal-access'

export async function assignFoundingDuke(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  requireThat(await launchEnabled(db),'campagne','Ouvrez d’abord la campagne fondatrice.')
  const home=field(f,'maison',90), account=field(f,'compte',90)
  requireThat(foundingHouse(home),'maison','Choisissez un duché fondateur.')
  requireThat(/^[a-f0-9-]{36}$/i.test(account),'compte','Compte invalide.')
  requireThat(await one(db,"SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc'",[account]),'compte','Compte vérifié requis.')
  requireThat(await accountLegalStatus(db,account)==='admis','conditions','Le joueur doit accepter les conditions et attester sa majorité.')
  const role=await one(db,`SELECT d.person,d.candidate,d.ref,p.account,p.state,p.sheet,h.terms_revision
    FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version JOIN people p ON p.id=d.person
    JOIN houses h ON h.id=d.house WHERE d.house=$1 AND d.ref=ANY($2::text[]) AND b.approved_at IS NOT NULL
    AND d.draft->>'vie'='vivant' AND h.state='historique' FOR UPDATE OF p`,[home,foundingRefs])
  requireThat(role && (!role.account||role.account===account),'casting','Le rôle canonique est indisponible ou déjà attribué.')
  requireThat(!await one(db,'SELECT 1 FROM people WHERE account=$1 AND id<>$2',[account,role.person]),'personnage','Ce compte possède déjà un autre personnage.')
  requireThat(!await one(db,`SELECT 1 FROM casting_requests WHERE state='attribué'
    AND ((candidate=$1 AND applicant<>$2) OR (applicant=$2 AND candidate<>$1))`,[role.candidate,account]),'casting','Un autre rôle est attribué.')
  requireThat(!await one(db,'SELECT 1 FROM seats WHERE account=$1 AND house<>$2',[account,home]),'place','Ce compte appartient déjà à une autre Maison.')
  const previous=await one(db,'SELECT person,ended_at FROM titles WHERE house=$1',[home])
  requireThat(!previous||(previous.person===role.person&&!previous.ended_at),'titre','Le duché possède déjà un autre titre ou un titre clos à arbitrer.')
  await db.query(`UPDATE people SET account=$2,historical=false,state=CASE WHEN state='actif' THEN 'actif' ELSE 'brouillon' END,
    revision=revision+1 WHERE id=$1 AND account IS DISTINCT FROM $2`,[role.person,account])
  // A canonical role is not copied into a second character. The player completes the normal sheet if needed.
  await db.query(`INSERT INTO seats(account,house,agreement,state) VALUES($1,$2,$3,$4)
    ON CONFLICT(account) DO NOTHING`,[account,home,role.terms_revision,role.state==='actif'?'actif':'préparatoire'])
  if(!previous) {
    const act=await one(db,`INSERT INTO acts(house,kind,actor,details) VALUES($1,'désignation-ducale-v54',$2,$3) RETURNING id`,
      [home,a.id,{rang:'DUC',personne:role.person,ref:role.ref}])
    await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)',[home,role.person,act!.id])
  }
  await db.query("UPDATE dynasty_roles SET status='réservé' WHERE candidate=$1",[role.candidate])
  await db.query(`UPDATE casting_requests SET state='refusé',decided_by=$2,decided_at=now(),reason='Désignation ducale par la Régie'
    WHERE candidate=$1 AND applicant<>$3 AND state='soumis'`,[role.candidate,a.id,account])
  await db.query(`UPDATE casting_requests SET state='attribué',decided_by=$2,decided_at=now(),reason='Désignation ducale par la Régie'
    WHERE candidate=$1 AND applicant=$3 AND state='soumis'`,[role.candidate,a.id,account])
  await db.query("UPDATE houses SET open=true WHERE id=$1",[home])
  for(const r of ['recruter','hommage']) await db.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[account,r,home])
  await refreshFeudalRanks(db,a.id)
  await notify(db,account,'Votre rôle ducal est attribué. Complétez votre personnage si nécessaire, puis administrez votre Maison.')
  await audit(db,a.id,'v54.duc',home,account+' · '+role.ref)
}

export async function launchAction(db:Db,a:Actor,f:Fields) {
  if(f.operation==='mode') return configureLaunch(db,a,f)
  requireThat(f.operation==='duc','action','Action inconnue.')
  return assignFoundingDuke(db,a,f)
}
export async function houseAdminAction(db:Db,a:Actor,f:Fields) {
  // Les mandats locaux, l’accueil et les distinctions n’activent pas le nouveau régime féodal.
  if(['renier','exclure'].includes(f.operation))requireThat(await launchEnabled(db),'campagne','Cette opération exige l’ouverture du régime féodal V5.4.')
  const home=field(f,'maison',90)
  requireThat(await houseLeader(db,a,home),'mandat_absent','Seul le titulaire actif de cette Maison peut effectuer cette action.')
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
  const p=await one(db,`SELECT p.id,p.state,s.state seat_state,t.person IS NOT NULL leader
    FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN accounts u ON u.id=s.account LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL
    WHERE s.house=$1 AND s.account=$2 AND u.kind<>'npc'`,[home,target])
  requireThat(p,'personnage','Ce joueur ne fait pas partie de votre Maison.')
  if(f.operation==='mandat') {
    requireThat(p.state==='actif'&&p.seat_state==='actif','personnage','Le mandat demande un membre actif.')
    const role=field(f,'role',40), mode=field(f,'choix',20)
    requireThat((localMandates as readonly string[]).includes(role)&&['accorder','retirer'].includes(mode),'mandat','Mandat interne inconnu.')
    if(mode==='accorder') await db.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[target,role,home])
    else {
      requireThat(!p.leader,'titre','Les droits du seigneur ne peuvent pas être retirés par ce formulaire.')
      await db.query('DELETE FROM mandates WHERE account=$1 AND role=$2 AND scope=$3',[target,role,home])
    }
    await audit(db,a.id,'v54.mandat',home,target+' · '+role+' · '+mode)
    await notify(db,target,'Votre mandat '+role+' a été '+(mode==='accorder'?'accordé':'retiré')+' par votre Maison.')
    return
  }
  if(f.operation==='honneur') {
    requireThat(p.state==='actif'&&p.seat_state==='actif','personnage','Le titre honorifique demande un membre actif.')
    const label=field(f,'label',80),mode=field(f,'choix',20)
    requireThat(['accorder','retirer'].includes(mode),'choix','Choix invalide.')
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
  await db.query('DELETE FROM mandates WHERE account=$1 AND scope=$2',[target,home])
  await db.query('UPDATE invitations SET revoked=true WHERE issuer=$1 AND house=$2 AND used_by IS NULL',[target,home])
  await db.query('DELETE FROM house_honours_v54 WHERE house=$1 AND person=$2',[home,p.id])
  await db.query('UPDATE political_seats SET holder=NULL WHERE seat=$1 AND holder=$2',[home,target])
  await db.query('DELETE FROM seats WHERE account=$1 AND house=$2',[target,home])
  await db.query('UPDATE people SET house=NULL,revision=revision+1 WHERE id=$1 AND house=$2',[p.id,home])
  await notify(db,target,'Votre appartenance à la Maison a pris fin : '+reason+'. Votre identité et vos biens personnels sont conservés.')
  await audit(db,a.id,'v54.exclure',home,target+' · '+reason)
}
