import { discoveryShareTotal } from './collective-discoveries'
import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest, openForOrders } from './economy-ledger'
import { mayContact, profile, uuid, visitor } from './professional'
import { fundCollective, releaseCollectiveFunding } from './collective-budget'
import { collectiveMissionAction } from './collective-missions'
import { collectiveReplacementAction, replacementOperations } from './collective-replacements'

export const collectiveEnabled = async (db: Db) => process.env.OUTRECIEL_V51_COLLECTIVE === '1' && await economyTest(db)
export async function collectiveProjects(db: Db, a: Actor) {
  if (!await collectiveEnabled(db)) return []
  const p = await visitor(db, a)
  return rows(db, `SELECT e.*,c.role,c.consent,l.name AS leader_name FROM collective_expeditions_v51 e
    JOIN collective_crew_v51 c ON c.expedition=e.id AND c.person=$1
    JOIN pro_players l ON l.id=e.leader WHERE c.consent IN ('invité','accepté') ORDER BY e.created_at DESC,e.id`, [p.id])
}
export async function collectiveAction(db: Db, a: Actor, f: Fields) {
  requireThat(await collectiveEnabled(db), 'collectif_fermé', 'Les expéditions collectives ne sont pas ouvertes.')
  const p = await visitor(db, a), id = uuid(f.id)
  const e = await one<{id:string;leader:string;state:string;revision:number;cycle:number;title:string;scenario:string;proposed_leader:string|null}>(db, 'SELECT * FROM collective_expeditions_v51 WHERE id=$1 FOR UPDATE', [id])
  if (f.operation === 'collectif-créer') {
    const cycle = await openForOrders(db, Number(f.cycle)), title = field(f, 'titre', 160), lead = uuid(f.piste)
    requireThat(title.length >= 3 && p.profession === 'EXPLORATEUR' && p.skills.some(s => ['CARTOGRAPHIE','ANALYSE','NAVIGATION'].includes(s)), 'métier', 'Un Explorateur habilité doit préparer le voyage.')
    requireThat(await one(db,'SELECT 1 FROM pro_lead_readers WHERE lead=$1 AND person=$2',[lead,p.id]), 'piste', 'Cette piste ne vous est pas confiée.')
    if (e) {
      requireThat(e.leader === p.id && e.cycle === cycle && e.title === title && e.scenario === lead, 'référence', 'Cette référence désigne un autre projet.')
      return
    }
    await db.query('INSERT INTO collective_expeditions_v51(id,leader,cycle,title,scenario) VALUES($1,$2,$3,$4,$5)', [id,p.id,cycle,title,lead])
    await db.query("INSERT INTO collective_crew_v51(expedition,person,role,consent,decided_at) VALUES($1,$2,'Chef d’expédition','accepté',now())", [id,p.id])
  } else {
    if (replacementOperations.includes(f.operation)) {
      requireThat(e, 'collectif_accès', 'Ce projet est indisponible.')
      await collectiveReplacementAction(db, a, p, e, f)
      await db.query('UPDATE collective_expeditions_v51 SET revision=revision+1 WHERE id=$1', [id])
      await audit(db, a.id, f.operation, id)
      return
    }
    const member = await one(db, 'SELECT * FROM collective_crew_v51 WHERE expedition=$1 AND person=$2', [id,p.id])
    requireThat(e && member && ['invité','accepté'].includes(member.consent), 'collectif_accès', 'Ce projet est indisponible.')
    if(['collectif-départ','collectif-contribuer-phase','collectif-confirmer-phase','collectif-retour','collectif-demander-publication','collectif-pause','collectif-prêt'].includes(f.operation)) {
      requireThat(member.consent==='accepté' && e.revision===Number(f.version),'version','Votre participation ou la version du projet a changé.')
      await collectiveMissionAction(db,a,p,e,f)
      await db.query('UPDATE collective_expeditions_v51 SET revision=revision+1 WHERE id=$1',[id])
      await audit(db,a.id,f.operation,id);return
    }
    requireThat(e.state === 'préparation' && e.revision === Number(f.version), 'version', 'Le projet a changé ou sa préparation est close. Relisez-le.')
    if (f.operation === 'collectif-financer') {
      requireThat(member.consent==='accepté','consentement','Acceptez votre rôle avant de contribuer.')
      await fundCollective(db,a,p,e,f)
    } else if (f.operation === 'collectif-retirer-fonds') {
      await releaseCollectiveFunding(db,a,id,e.cycle,p.id)
    } else if (f.operation === 'collectif-partage') {
      requireThat(e.leader === p.id, 'mandat', 'Le chef propose le partage.')
      const crew=await rows(db,"SELECT person FROM collective_crew_v51 WHERE expedition=$1 AND consent='accepté' ORDER BY person",[id])
      const total = await discoveryShareTotal(db,id), shares=crew.map(c=>({person:c.person,raw:f['part_'+c.person]}))
      requireThat(shares.length>=2 && shares.every(s=>/^\d+$/.test(s.raw||'') && Number(s.raw)<=total) && shares.reduce((n,s)=>n+Number(s.raw),0)===total, 'partage', `Répartissez exactement ${total} points entre les membres ayant accepté, avec zéro possible.`)
      await db.query('DELETE FROM collective_reward_shares_v51 WHERE expedition=$1',[id])
      for (const s of shares) await db.query('INSERT INTO collective_reward_shares_v51(expedition,person,points) VALUES($1,$2,$3)',[id,s.person,Number(s.raw)])
    } else if (f.operation === 'collectif-signer-partage') {
      requireThat(member.consent==='accepté' && f.accord==='oui', 'consentement', 'Confirmez votre accord sur le partage présenté.')
      requireThat(await one(db,'SELECT 1 FROM collective_reward_shares_v51 WHERE expedition=$1 AND person=$2',[id,p.id]), 'partage', 'Une proposition complète doit précéder les signatures.')
      await db.query('UPDATE collective_reward_shares_v51 SET signed_at=now() WHERE expedition=$1 AND person=$2',[id,p.id])
    } else if (f.operation === 'collectif-inviter') {
      requireThat(e.leader === p.id && p.profession === 'EXPLORATEUR', 'mandat', 'Le chef prépare son équipage.')
      const who = await profile(db, uuid(f.personne)), role = field(f, 'role', 80)
      requireThat(who && who.id !== p.id && role.length >= 2 && await mayContact(db,p.id,who.id) && await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND (published OR house=$2)',[who.id,p.house]), 'destinataire', 'Ce personnage est indisponible.')
      requireThat(!await one(db,'SELECT 1 FROM collective_crew_v51 WHERE expedition=$1 AND person=$2',[id,who.id]), 'invitation', 'Ce personnage a déjà reçu une invitation. Son choix est conservé.')
      const count = await one(db,"SELECT count(*)::int n FROM collective_crew_v51 WHERE expedition=$1 AND consent IN ('invité','accepté')",[id])
      requireThat(count!.n < 6, 'équipage', 'L’équipage comporte au maximum six personnes, invitations comprises.')
      await db.query('INSERT INTO collective_crew_v51(expedition,person,role) VALUES($1,$2,$3)',[id,who.id,role])
    } else if (f.operation === 'collectif-relève') {
      requireThat(e.leader === p.id, 'mandat', 'Le chef propose sa relève.')
      const who = await profile(db,uuid(f.personne))
      requireThat(who && who.id !== p.id && who.profession === 'EXPLORATEUR' && who.skills.some(s=>['CARTOGRAPHIE','ANALYSE','NAVIGATION'].includes(s)) && await mayContact(db,p.id,who.id) && await one(db,"SELECT 1 FROM collective_crew_v51 WHERE expedition=$1 AND person=$2 AND consent='accepté'",[id,who.id]), 'relève', 'La relève doit être un membre volontaire et habilité de l’équipage.')
      await db.query('UPDATE collective_expeditions_v51 SET proposed_leader=$2 WHERE id=$1',[id,who.id])
    } else if (f.operation === 'collectif-accepter-relève') {
      requireThat(e.proposed_leader === p.id && member.consent === 'accepté' && p.profession === 'EXPLORATEUR' && p.skills.some(s=>['CARTOGRAPHIE','ANALYSE','NAVIGATION'].includes(s)) && await mayContact(db,p.id,e.leader), 'relève', 'Cette relève ne vous est pas ouverte.')
      await db.query("UPDATE collective_crew_v51 SET role=CASE WHEN person=$2 THEN 'Chef d’expédition' ELSE 'Participant' END WHERE expedition=$1 AND person=ANY($3::uuid[])",[id,p.id,[p.id,e.leader]])
      await db.query('UPDATE collective_expeditions_v51 SET leader=$2,proposed_leader=NULL WHERE id=$1',[id,p.id])
    } else if (f.operation === 'collectif-répondre') {
      requireThat(p.id !== e.leader && ['accepté','refusé','retiré'].includes(f.choix) && (member.consent === 'invité' ? f.choix !== 'retiré' : f.choix === 'retiré'), 'consentement', 'Choisissez une réponse valable à votre propre invitation.')
      requireThat(f.choix !== 'accepté' || await mayContact(db,p.id,e.leader), 'destinataire', 'Ce projet est indisponible.')
      await db.query('UPDATE collective_crew_v51 SET consent=$3,decided_at=now() WHERE expedition=$1 AND person=$2',[id,p.id,f.choix])
      if (f.choix !== 'accepté') await db.query('UPDATE collective_expeditions_v51 SET proposed_leader=NULL WHERE id=$1 AND proposed_leader=$2',[id,p.id])
      if (f.choix !== 'accepté') await releaseCollectiveFunding(db,a,id,e.cycle,p.id)
    } else {
      requireThat(f.operation === 'collectif-annuler' && e.leader === p.id, 'mandat', 'Seul le chef peut annuler la préparation.')
      await db.query("UPDATE collective_expeditions_v51 SET state='annulée' WHERE id=$1",[id])
      await releaseCollectiveFunding(db,a,id,e.cycle)
    }
    if (['collectif-répondre','collectif-accepter-relève'].includes(f.operation))
      await db.query('DELETE FROM collective_reward_shares_v51 WHERE expedition=$1',[id])
    await db.query('UPDATE collective_expeditions_v51 SET revision=revision+1 WHERE id=$1',[id])
  }
  await audit(db,a.id,f.operation,id)
}
