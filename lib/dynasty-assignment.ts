import { allowed,audit,field,notify,one,permit,requireThat,rows,version,type Actor,type Db,type Fields } from './db'
import { accountLegalStatus } from './legal-access'
import { foundingHouse,launchEnabled,refreshFeudalRanks } from './feudal-v54'
import { startingJobs, catalogue } from './catalogue'
import { awardInitialAura } from './aura'
import { grantOpenActivityPoints } from './individual-pa'
import { grantFoundingTestPlayer } from './founding-test-grants'
import { emailAddress, digest, token } from './auth'
import { canManageHouseCasting, castingOfficeKind, lockCastingEmail } from './casting-reservations'

const uuid=(value:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
export const canonicalDeskPath='/regie/casting#attribution-directe'

export function canonicalRoles(db:Db,house?:string) {
  return rows(db,`SELECT d.candidate,d.ref,d.house,d.status,p.id person,p.account,p.state,
    EXISTS(SELECT FROM invitations i WHERE i.canonical_role=d.candidate AND NOT i.revoked AND i.used_by IS NULL AND i.expires>now()) invited,
    p.sheet->>'nom' name,CASE WHEN p.published THEN p.sheet->>'portrait' END portrait,d.draft->>'role_public_propose' role,h.name house_name,a.alias,
    (p.published AND p.state IN ('actif','historique','distribution') AND h.listed AND h.state IN ('historique','reconnu')) public_profile,
    t.person title_person,t.ended_at title_ended_at,
    EXISTS(SELECT 1 FROM casting_requests r WHERE r.candidate=d.candidate AND r.state='attribué') assigned
    FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=d.person AND p.house=d.house JOIN houses h ON h.id=p.house
    LEFT JOIN accounts a ON a.id=p.account LEFT JOIN titles t ON t.house=d.house
    WHERE ($1::text IS NULL OR d.house=$1) AND d.draft->>'vie'='vivant' AND d.status IN ('ouvert','réservé') AND NOT p.historical
    AND coalesce(p.sheet->>'vie','vivant')<>'décédé'
    AND p.state IN ('distribution','brouillon','correction','refusé','soumis','approuvé','actif')
    AND h.state IN ('historique','reconnu') AND h.listed
    AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions r WHERE r.person=p.id)
    ORDER BY h.name,name,d.ref`,[house??null])
}

export async function canonicalAssignmentDesk(db:Db) {
  const roles=await canonicalRoles(db)
  const accounts=await rows(db,`SELECT a.id,a.alias,a.email,p.id person,p.sheet->>'nom' character_name,s.house seat_house,
    (SELECT d.person FROM casting_requests r JOIN dynasty_roles d ON d.candidate=r.candidate
      WHERE r.applicant=a.id AND r.state='attribué') assigned_person
    FROM accounts a LEFT JOIN people p ON p.account=a.id LEFT JOIN seats s ON s.account=a.id
    WHERE a.verified AND NOT a.suspended AND a.kind<>'npc' ORDER BY a.alias,a.id`)
  const admitted=await Promise.all(accounts.map(async a=>await accountLegalStatus(db,a.id)==='admis'?a:null))
  return {roles,accounts:admitted.filter(a=>a!==null)}
}

export async function assignCanonicalPlayer(db:Db,actor:Actor,f:Fields,invitation?:string) {
  requireThat(await launchEnabled(db),'campagne','Ouvrez d’abord la campagne V5.4.')
  const candidate=field(f,'role',36), account=field(f,'compte',36), reason=field(f,'motif',1000,false)
  requireThat(uuid(candidate)&&uuid(account)&&f.confirmer==='oui','casting','Confirmez précisément le rôle et le compte.')
  const duke=f.duc==='oui'
  requireThat(!f.duc||duke,'casting','Choix de dignité inconnu.')
  if (!invitation) await permit(db,actor,'régie')
  const identity=await one<{email:string}>(db,"SELECT email FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc' FOR UPDATE",[account])
  requireThat(identity,
    'compte','Le compte doit être vérifié et disponible.')
  await lockCastingEmail(db,identity.email)
  requireThat(await accountLegalStatus(db,account)==='admis','conditions','Le joueur doit accepter les conditions et attester sa majorité.')
  const r=await one(db,`SELECT d.*,p.account owner,p.house person_house,p.state person_state,p.historical,p.active_at,
    p.sheet,p.profession,p.skills,p.revision,h.state house_state,h.listed,h.terms_revision
    FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=d.person JOIN houses h ON h.id=d.house
    WHERE d.candidate=$1 FOR UPDATE OF d,p,h`,[candidate])
  requireThat(r&&r.draft.vie==='vivant'&&r.sheet.vie!=='décédé'&&!r.historical&&r.status!=='archive'&&r.listed&&
    r.person_house===r.house&&['historique','reconnu'].includes(r.house_state)&&
    (r.owner===account||!r.owner&&r.person_state==='distribution')&&
    !await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[r.person]),
    'casting','Cette identité canonique n’est pas disponible pour ce compte.')
  requireThat(!await one(db,'SELECT 1 FROM people WHERE account=$1 AND id<>$2',[account,r.person]),
    'personnage','Ce compte possède une autre fiche. Ne l’écrasez pas : une rectification explicite est nécessaire.')
  const currentSeat=await one(db,'SELECT * FROM seats WHERE account=$1 FOR UPDATE',[account])
  requireThat(!currentSeat||currentSeat.house===r.house,'place','Le compte a déjà une place dans une autre Maison.')
  requireThat(!await one(db,`SELECT 1 FROM casting_requests WHERE state='attribué' AND
    ((candidate=$1 AND applicant<>$2) OR (applicant=$2 AND candidate<>$1))`,[candidate,account]),
    'casting','Une autre attribution est en cours.')
  const title=await one(db,'SELECT person,act,ended_at FROM titles WHERE house=$1 FOR UPDATE',[r.house])
  const reservations=await rows(db,`SELECT id,house,email,canonical_role,canonical_accepted_at,canonical_approved_by FROM invitations
    WHERE canonical_role IS NOT NULL AND NOT revoked AND used_by IS NULL AND expires>now()
      AND (canonical_role=$1 OR email=$2) ORDER BY id FOR UPDATE`,[candidate,identity.email])
  const reserved=reservations[0]
  let decisionBy=actor.id
  if (invitation || reserved) {
    requireThat(reservations.length===1 && reserved.canonical_role===candidate && reserved.house===r.house &&
      reserved.email===identity.email && (!invitation || reserved.id===invitation),
      'casting','Cette réservation concerne un autre compte ou personnage. Vérifiez le destinataire dans les invitations.')
    requireThat(reserved.canonical_accepted_at,'casting','Le joueur doit encore accepter son rôle. Il peut le faire depuis son accueil.')
    const holder=Boolean(title&&title.person===r.person&&!title.ended_at)
    if(invitation && account===actor.id && reserved.canonical_approved_by) {
      requireThat(!duke && !f.demande && !r.owner && r.person_state==='distribution' &&
        await approvalValid(db,reserved.canonical_approved_by,r.house,r.ref,holder),
        'casting','La Régie doit confirmer cette attribution.')
      decisionBy=reserved.canonical_approved_by
    } else await requireCastingManager(db,actor,r.house,r.ref,holder,duke)
    invitation=reserved.id
  }
  if(duke) {
    requireThat(foundingHouse(r.house)&&r.house_state==='historique','titre','La désignation ducale concerne une Maison fondatrice.')
    requireThat(!title||title.person===r.person&&!title.ended_at,'titre','Un autre titulaire ou un titre clos existe : la succession doit être traitée séparément.')
  }
  const active=r.person_state==='actif'
  requireThat(active||(!r.active_at&&['distribution','brouillon','correction','refusé','soumis','approuvé'].includes(r.person_state)),
    'personnage','Ce personnage a déjà été joué ou clôturé. Une reprise doit être examinée séparément.')
  const prior=await one(db,"SELECT id FROM casting_requests WHERE candidate=$1 AND applicant=$2 AND state='attribué'",[candidate,account])
  if(f.demande) requireThat(await one(db,"SELECT 1 FROM casting_requests WHERE id::text=$1 AND candidate=$2 AND applicant=$3 AND state IN ('soumis','attribué')",[f.demande,candidate,account]),'casting','Candidature indisponible.')
  if(active&&r.owner===account&&currentSeat?.state==='actif'&&prior&&(!duke||title?.person===r.person)&&!invitation)return
  if(!active) {
    await db.query(`UPDATE people SET account=$2,state='actif',historical=false,
      active_at=now(),rules=(SELECT reference_rules FROM campaign),revision=revision+1 WHERE id=$1`,[r.person,account])
    await db.query(`INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,$3)
      ON CONFLICT(kind,beneficiary) DO NOTHING`,[r.person,{crédits:3,'sceaux rouges':3,prestige:3},candidate])
  }
  if(currentSeat) await db.query("UPDATE seats SET state='actif',proposed_issuer=NULL,proposed_mandate=NULL WHERE account=$1 AND house=$2",[account,r.house])
  else await db.query("INSERT INTO seats(account,house,agreement,state) VALUES($1,$2,$3,'actif')",[account,r.house,r.terms_revision])
  await db.query("UPDATE applications SET state='clôturée' WHERE account=$1 AND state IN ('envoyée','proposée','précision')",[account])
  if(!prior) {
    const pending=await one(db,"SELECT id FROM casting_requests WHERE candidate=$1 AND applicant=$2 AND state='soumis' FOR UPDATE",[candidate,account])
    if(pending) await db.query("UPDATE casting_requests SET state='attribué',decided_by=$2,decided_at=now(),reason=$3 WHERE id=$1",[pending.id,decisionBy,reason])
    else await db.query(`INSERT INTO casting_requests(candidate,applicant,motivation,availability,play_style,state,decided_by,decided_at,reason)
      VALUES($1,$2,$5,'','','attribué',$3,now(),$4)`,[candidate,account,decisionBy,reason,invitation?'Invitation canonique acceptée':'Attribution directe par la Régie'])
  }
  await db.query("UPDATE dynasty_roles SET status='réservé' WHERE candidate=$1",[candidate])
  await db.query("UPDATE casting_requests SET state='refusé',decided_by=$3,decided_at=now(),reason='Attribution du personnage confirmée' WHERE state='soumis' AND (candidate=$1 OR applicant=$2)",[candidate,account,decisionBy])
  if(duke&&!title) {
    const deed=await one(db,`INSERT INTO acts(house,kind,actor,details) VALUES($1,'désignation-canonique-ducale-v54',$2,$3) RETURNING id`,
      [r.house,decisionBy,{rang:'DUC',personne:r.person,ref:r.ref,motif:reason}])
    await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)',[r.house,r.person,deed!.id])
  }
  if(duke||title&&title.person===r.person&&!title.ended_at) await db.query("UPDATE houses SET open=true WHERE id=$1",[r.house])
  if(!active) {
    await grantOpenActivityPoints(db,r.person)
    await awardInitialAura(db,r.person)
    await grantFoundingTestPlayer(db,account)
  }
  await refreshFeudalRanks(db,decisionBy)
  if(invitation) await db.query('UPDATE invitations SET used_by=$2 WHERE id=$1',[invitation,account])
  await notify(db,account,'Votre personnage '+r.sheet.nom+' est attribué et actif. Retrouvez votre fiche, vos correspondances et votre Maison. Choisissez votre métier dans Carrière si nécessaire.')
  await audit(db,decisionBy,'régie.canon.attribution',r.person,[account, r.ref, reason, duke?'Désignation ducale':''].filter(Boolean).join(' · '))
}

// La décision est prise lors de la réservation. Recontrôler le mandat sans ouvrir de session de Régie.
async function approvalValid(db:Db,id:string,house:string,ref:string,holder:boolean) {
  const approver=await one(db,`SELECT EXISTS(SELECT FROM mandates WHERE account=$1 AND role='régie' AND scope='') staff
    FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc'`,[id])
  return !!approver && (approver.staff || (castingOfficeKind(ref,holder)==='maison' &&
    await canManageHouseCasting(db,{id,elevated:false},house)))
}

async function requireCastingManager(db:Db,actor:Actor,house:string,ref:string,titleHolder=false,duke=false) {
  if (await allowed(db,actor,'régie')) return
  requireThat(!duke && castingOfficeKind(ref,titleHolder)==='maison' && await canManageHouseCasting(db,actor,house),
    'mandat_absent','Ce personnage relève de la Régie ou d’une autre Maison.')
}

export async function canonicalInvitationAction(db:Db,actor:Actor,f:Fields) {
  if (f.operation==='reserver') {
    const candidate=field(f,'role',36), email=emailAddress(f)
    requireThat(await launchEnabled(db) && uuid(candidate),'casting','Choisissez un personnage canonique disponible.')
    await lockCastingEmail(db,email)
    const role=await one(db,`SELECT d.ref,d.house,p.id person,t.person titulaire FROM dynasty_roles d
      JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL
      JOIN people p ON p.id=d.person AND p.house=d.house JOIN houses h ON h.id=p.house
      LEFT JOIN titles t ON t.house=d.house AND t.ended_at IS NULL
      WHERE d.candidate=$1 AND d.draft->>'vie'='vivant' AND d.status IN ('ouvert','réservé')
      AND NOT p.historical AND p.account IS NULL AND p.state='distribution' AND p.active_at IS NULL
      AND coalesce(p.sheet->>'vie','vivant')<>'décédé' AND h.state IN ('historique','reconnu') AND h.listed
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions x WHERE x.person=p.id)
      AND NOT EXISTS(SELECT 1 FROM casting_requests x WHERE x.candidate=d.candidate AND x.state='attribué')
      FOR UPDATE OF d,p`,[candidate])
    requireThat(role,'casting','Ce personnage canonique n’est pas disponible.')
    await requireCastingManager(db,actor,role.house,role.ref,role.titulaire===role.person)
    await db.query(`UPDATE invitations SET revoked=true WHERE canonical_role IS NOT NULL
      AND NOT revoked AND used_by IS NULL AND expires<=now() AND (canonical_role=$1 OR email=$2)`,[candidate,email])
    const raw=token()
    const created=await one(db,`INSERT INTO invitations(digest,house,issuer,email,expires,canonical_role,canonical_approved_by)
      VALUES($1,$2,$3,$4,now()+interval '7 days',$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
      [digest(raw),role.house,actor.id,email,candidate,f.automatique==='oui'?actor.id:null])
    requireThat(created,'casting','Ce personnage ou cette adresse a déjà une réservation active.')
    await audit(db,actor.id,'casting.réserver',role.person,role.ref)
    return raw
  }
  const id=field(f,'invitation',36)
  requireThat(uuid(id),'casting','Invitation indisponible.')
  const i=await one(db,`SELECT i.*,d.ref,p.id person,t.person titulaire FROM invitations i
    JOIN dynasty_roles d ON d.candidate=i.canonical_role JOIN people p ON p.id=d.person
    LEFT JOIN titles t ON t.house=i.house AND t.ended_at IS NULL WHERE i.id=$1`,[id])
  requireThat(i && !i.revoked && !i.used_by && i.expires>new Date(),'casting','Cette invitation n’est plus disponible.')
  if(f.operation==='accepter'||f.operation==='refuser') {
    const target=await one(db,"SELECT email FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc' FOR UPDATE",[actor.id])
    requireThat(target?.email===i.email,'casting','Ouvrez cette invitation depuis le compte destinataire.')
    await lockCastingEmail(db,i.email)
    if(f.operation==='refuser') {
      const declined=await one(db,'UPDATE invitations SET revoked=true WHERE id=$1 AND NOT revoked AND used_by IS NULL RETURNING id',[id])
      requireThat(declined,'casting','Cette invitation n’est plus disponible.')
      await audit(db,actor.id,'casting.refuser',i.person,i.ref)
      return
    }
    requireThat(f.confirmer==='oui','casting','Confirmez votre accord pour interpréter ce personnage.')
    requireThat(!await one(db,'SELECT 1 FROM people WHERE account=$1',[actor.id]),'casting','Votre compte a déjà une fiche. La Régie doit examiner le rattachement.')
    requireThat(await accountLegalStatus(db,actor.id)==='admis','conditions','Validez vos conditions de participation avant d’accepter.')
    const accepted=await one(db,`UPDATE invitations SET canonical_accepted_at=coalesce(canonical_accepted_at,now())
      WHERE id=$1 AND NOT revoked AND used_by IS NULL AND expires>now() RETURNING id,canonical_approved_by`,[id])
    requireThat(accepted,'casting','Cette invitation n’est plus disponible.')
    await audit(db,actor.id,'casting.accepter',i.person,i.ref)
    if(accepted.canonical_approved_by && await approvalValid(db,accepted.canonical_approved_by,i.house,i.ref,i.titulaire===i.person)) {
      await assignCanonicalPlayer(db,actor,{role:i.canonical_role,compte:actor.id,confirmer:'oui',motif:'Accord du joueur sur invitation prévalidée'},id)
    }
    return
  }
  await requireCastingManager(db,actor,i.house,i.ref,i.titulaire===i.person)
  if(f.operation==='prevalider') {
    const approved=await one(db,`UPDATE invitations SET canonical_approved_by=$2 WHERE id=$1
      AND NOT revoked AND used_by IS NULL AND expires>now() AND canonical_accepted_at IS NULL RETURNING id`,[id,actor.id])
    requireThat(approved,'casting','Cette invitation a changé. Rechargez le casting.')
    await audit(db,actor.id,'casting.prévalider',i.person,i.ref)
    return
  }
  if(f.operation==='revoquer') {
    const revoked=await one(db,'UPDATE invitations SET revoked=true WHERE id=$1 AND NOT revoked AND used_by IS NULL RETURNING id',[id])
    requireThat(revoked,'casting','Cette invitation n’est plus disponible.')
    await audit(db,actor.id,'casting.révoquer',i.person,i.ref)
    return
  }
  requireThat(f.operation==='attribuer' && i.canonical_accepted_at,'casting','Attendez l’accord du joueur avant l’attribution.')
  const target=await one(db,'SELECT id FROM accounts WHERE email=$1',[i.email])
  requireThat(target,'casting','Le compte destinataire n’est plus disponible.')
  await assignCanonicalPlayer(db,actor,{...f,role:i.canonical_role,compte:target.id},id)
}

export async function chooseCanonicalProfession(db:Db,actor:Actor,f:Fields) {
  requireThat(await launchEnabled(db),'campagne','Ce parcours est réservé à la campagne V5.4.')
  const p=await one(db,`SELECT p.* FROM people p JOIN dynasty_roles d ON d.person=p.id
    JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL
    JOIN accounts a ON a.id=p.account JOIN seats s ON s.account=a.id AND s.house=p.house
    JOIN houses h ON h.id=p.house
    WHERE p.account=$1 AND p.state='actif' AND p.profession IS NULL
      AND s.state='actif' AND h.state IN ('historique','reconnu') AND a.verified AND NOT a.suspended
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions r WHERE r.person=p.id)
    FOR UPDATE OF p`,[actor.id])
  requireThat(p&&p.revision===version(f)&&await accountLegalStatus(db,actor.id)==='admis','personnage','Le premier choix de métier n’est plus disponible. Rechargez votre fiche.')
  const job=startingJobs.find(j=>j.id===f.métier)
  requireThat(job&&job.options.includes(f.complément),'métier','Choisissez un métier et une compétence complémentaire autorisée.')
  requireThat(f.confirmer==='oui','confirmation','Confirmez votre premier métier.')
  await db.query('UPDATE people SET profession=$2,skills=$3,sheet=$4,revision=revision+1 WHERE id=$1',
    [p.id,job.id,Array.from(new Set([...p.skills,...job.initial,f.complément])),{...p.sheet,métier:job.id,complément:f.complément}])
  await audit(db,actor.id,'régie.canon.premier-métier',p.id,job.id)
}
