import { audit,field,notify,one,permit,requireThat,rows,version,type Actor,type Db,type Fields } from './db'
import { accountLegalStatus } from './legal-access'
import { foundingHouse,launchEnabled,refreshFeudalRanks } from './feudal-v54'
import { catalogue } from './catalogue'
import { awardInitialAura } from './aura'
import { grantOpenActivityPoints } from './individual-pa'
import { grantFoundingTestPlayer } from './founding-test-grants'

const uuid=(value:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
export const canonicalDeskPath='/regie/casting#attribution-directe'

export async function canonicalAssignmentDesk(db:Db) {
  const roles=await rows(db,`SELECT d.candidate,d.ref,d.house,d.status,p.id person,p.account,p.state,
    p.sheet->>'nom' name,d.draft->>'role_public_propose' role,h.name house_name,a.alias,
    t.person title_person,t.ended_at title_ended_at,
    EXISTS(SELECT 1 FROM casting_requests r WHERE r.candidate=d.candidate AND r.state='attribué') assigned
    FROM dynasty_roles d JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=d.person AND p.house=d.house JOIN houses h ON h.id=p.house
    LEFT JOIN accounts a ON a.id=p.account LEFT JOIN titles t ON t.house=d.house
    WHERE d.draft->>'vie'='vivant' AND d.status IN ('ouvert','réservé') AND NOT p.historical
    AND coalesce(p.sheet->>'vie','vivant')<>'décédé'
    AND p.state IN ('distribution','brouillon','correction','refusé','soumis','approuvé','actif')
    AND h.state IN ('historique','reconnu') AND h.listed
    AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions r WHERE r.person=p.id)
    ORDER BY h.name,name,d.ref`)
  const accounts=await rows(db,`SELECT a.id,a.alias,a.email,p.id person,p.sheet->>'nom' character_name,s.house seat_house,
    (SELECT d.person FROM casting_requests r JOIN dynasty_roles d ON d.candidate=r.candidate
      WHERE r.applicant=a.id AND r.state='attribué') assigned_person
    FROM accounts a LEFT JOIN people p ON p.account=a.id LEFT JOIN seats s ON s.account=a.id
    WHERE a.verified AND NOT a.suspended AND a.kind<>'npc' ORDER BY a.alias,a.id`)
  const admitted=await Promise.all(accounts.map(async a=>await accountLegalStatus(db,a.id)==='admis'?a:null))
  return {roles,accounts:admitted.filter(a=>a!==null)}
}

/** Direct assignment is a Régie decision, never a fictional player application.
 * No overwrite, identity duplication, resurrection or automatic succession. */
export async function assignCanonicalPlayer(db:Db,actor:Actor,f:Fields) {
  await permit(db,actor,'régie')
  requireThat(await launchEnabled(db),'campagne','Ouvrez d’abord la campagne V5.4.')
  const candidate=field(f,'role',36), account=field(f,'compte',36), reason=field(f,'motif',1000)
  requireThat(uuid(candidate)&&uuid(account)&&f.confirmer==='oui','casting','Confirmez précisément le rôle et le compte.')
  const duke=f.duc==='oui'
  requireThat(!f.duc||duke,'casting','Choix de dignité inconnu.')
  requireThat(await one(db,"SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc' FOR UPDATE",[account]),
    'compte','Le compte doit être vérifié et disponible.')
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
  if(duke) {
    requireThat(foundingHouse(r.house)&&r.house_state==='historique','titre','La désignation ducale concerne une Maison fondatrice.')
    requireThat(!title||title.person===r.person&&!title.ended_at,'titre','Un autre titulaire ou un titre clos existe : la succession doit être traitée séparément.')
  }
  const active=r.person_state==='actif'
  requireThat(active||(!r.active_at&&['distribution','brouillon','correction','refusé','soumis','approuvé'].includes(r.person_state)),
    'personnage','Ce personnage a déjà été joué ou clôturé. Une reprise doit être examinée séparément.')
  const prior=await one(db,"SELECT id FROM casting_requests WHERE candidate=$1 AND applicant=$2 AND state='attribué'",[candidate,account])
  if(f.demande) requireThat(await one(db,"SELECT 1 FROM casting_requests WHERE id::text=$1 AND candidate=$2 AND applicant=$3 AND state IN ('soumis','attribué')",[f.demande,candidate,account]),'casting','Candidature indisponible.')
  if(active&&r.owner===account&&currentSeat?.state==='actif'&&prior&&(!duke||title?.person===r.person))return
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
    if(pending) await db.query("UPDATE casting_requests SET state='attribué',decided_by=$2,decided_at=now(),reason=$3 WHERE id=$1",[pending.id,actor.id,reason])
    else await db.query(`INSERT INTO casting_requests(candidate,applicant,motivation,availability,play_style,state,decided_by,decided_at,reason)
      VALUES($1,$2,'Attribution directe par la Régie','','','attribué',$3,now(),$4)`,[candidate,account,actor.id,reason])
  }
  await db.query("UPDATE dynasty_roles SET status='réservé' WHERE candidate=$1",[candidate])
  await db.query("UPDATE casting_requests SET state='refusé',decided_by=$3,decided_at=now(),reason='Attribution confirmée par la Régie' WHERE state='soumis' AND (candidate=$1 OR applicant=$2)",[candidate,account,actor.id])
  if(duke&&!title) {
    const deed=await one(db,`INSERT INTO acts(house,kind,actor,details) VALUES($1,'désignation-canonique-ducale-v54',$2,$3) RETURNING id`,
      [r.house,actor.id,{rang:'DUC',personne:r.person,ref:r.ref,motif:reason}])
    await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)',[r.house,r.person,deed!.id])
  }
  if(duke||title&&title.person===r.person&&!title.ended_at) await db.query("UPDATE houses SET open=true WHERE id=$1",[r.house])
  if(!active) {
    await grantOpenActivityPoints(db,r.person)
    await awardInitialAura(db,r.person)
    await grantFoundingTestPlayer(db,account)
  }
  await refreshFeudalRanks(db,actor.id)
  await notify(db,account,'Votre personnage '+r.sheet.nom+' est attribué et actif. Retrouvez votre fiche, vos correspondances et votre Maison. Choisissez votre métier dans Carrière si nécessaire.')
  await audit(db,actor.id,'régie.canon.attribution',r.person,account+' · '+r.ref+' · '+reason+(duke?' · Désignation ducale':''))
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
  const job=catalogue.jobs.find(j=>j.id===f.métier)
  requireThat(job&&job.options.includes(f.complément),'métier','Choisissez un métier et une compétence complémentaire autorisée.')
  requireThat(f.confirmer==='oui','confirmation','Confirmez votre premier métier.')
  await db.query('UPDATE people SET profession=$2,skills=$3,sheet=$4,revision=revision+1 WHERE id=$1',
    [p.id,job.id,Array.from(new Set([...p.skills,...job.initial,f.complément])),{...p.sheet,métier:job.id,complément:f.complément}])
  await audit(db,actor.id,'régie.canon.premier-métier',p.id,job.id)
}
