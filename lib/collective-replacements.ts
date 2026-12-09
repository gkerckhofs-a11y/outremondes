import { discoveryAllocation } from './discovery-allocation'
import { discoveryRewardTotals } from './collective-discoveries'
import { audit, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { civilPresence } from './civil-travel'
import { amount, mayContact, profile, uuid, type Professional } from './professional'

export const replacementOperations = [
  'collectif-proposer-remplacement', 'collectif-signer-remplacement',
  'collectif-refuser-remplacement', 'collectif-appliquer-remplacement',
]

const phaseSupport = ['NAVIGATION', 'ANALYSE', 'RECHERCHE']
type Expedition = { id: string; leader: string; state: string; revision: number }
type Crew = { person: string; role: string; skills: string[] | null }

async function eligibleReplacement(db: Db, expedition: Expedition, crew: Crew[], outgoing: string, incoming: string) {
  const successor = await profile(db, incoming)
  requireThat(successor && await mayContact(db, expedition.leader, incoming),
    'destinataire', 'Ce personnage est indisponible.')
  requireThat(crew.some(member => member.person === outgoing) &&
    !await one(db, 'SELECT 1 FROM collective_crew_v51 WHERE expedition=$1 AND person=$2', [expedition.id, incoming]),
    'remplacement', 'Choisissez un membre actuel et un volontaire qui n’a pas déjà été invité à cette mission.')
  requireThat(outgoing !== expedition.leader || successor.profession === 'EXPLORATEUR' &&
    successor.skills.some(skill => ['CARTOGRAPHIE', 'ANALYSE', 'NAVIGATION'].includes(skill)),
    'compétences', 'La relève du chef doit être un Explorateur habilité.')

  const remaining = crew.filter(member => member.person !== outgoing)
  const future = [...remaining, { person: incoming, skills: successor.skills }]
  requireThat(successor.skills.some(skill => skill === 'CARTOGRAPHIE' || phaseSupport.includes(skill)) &&
    future.some(mapper => mapper.skills?.includes('CARTOGRAPHIE') &&
      future.some(support => support.person !== mapper.person && support.skills?.some(skill => phaseSupport.includes(skill)))),
    'compétences', 'Le volontaire doit pouvoir contribuer et l’équipe doit réunir Cartographie et une seconde compétence sur deux personnes distinctes.')
  return successor
}

export async function collectiveReplacementAction(db: Db, actor: Actor, person: Professional, expedition: Expedition, fields: Fields) {
  const pending = await one(db, "SELECT * FROM collective_replacements_v51 WHERE expedition=$1 AND state='proposé'", [expedition.id])
  const isLeader = person.id === expedition.leader
  const isProposal = fields.operation === 'collectif-proposer-remplacement'
  const ownShare = pending && await one(db,
    'SELECT * FROM collective_replacement_shares_v51 WHERE replacement=$1 AND person=$2', [pending.id, person.id])
  requireThat(isProposal ? isLeader : pending && ownShare && pending.id === fields.replacement,
    'collectif_accès', 'Cette proposition de remplacement est indisponible.')
  requireThat(expedition.revision === Number(fields.version), 'version', 'La proposition a changé. Relisez-la.')
  requireThat(expedition.state === 'en route', 'mission', 'La mission n’est plus en cours.')

  if (fields.operation === 'collectif-refuser-remplacement') {
    await db.query("UPDATE collective_replacements_v51 SET state='annulé' WHERE id=$1", [pending!.id])
    return
  }
  if (fields.operation === 'collectif-signer-remplacement') {
    requireThat(person.id !== pending!.incoming || await mayContact(db, expedition.leader, person.id),
      'collectif_accès', 'Cette proposition de remplacement est indisponible.')
    requireThat(fields.accord === 'oui' && !ownShare!.signed_at, 'consentement', 'Confirmez votre accord sur ce partage.')
    await db.query('UPDATE collective_replacement_shares_v51 SET signed_at=now() WHERE replacement=$1 AND person=$2',
      [pending!.id, person.id])
    return
  }

  requireThat(isLeader, 'mandat', 'Le chef organise le remplacement.')
  const outgoing = isProposal ? uuid(fields.sortant) : pending!.outgoing
  const incoming = isProposal ? uuid(fields.volontaire) : pending!.incoming
  const crew = await rows<Crew>(db, `SELECT c.person,c.role,p.skills FROM collective_crew_v51 c
    LEFT JOIN pro_players p ON p.id=c.person WHERE c.expedition=$1 AND c.consent='accepté' ORDER BY c.person`, [expedition.id])
  const outgoingMember = crew.find(member => member.person === outgoing)
  requireThat(outgoingMember && await one(db,
    'SELECT 1 FROM collective_pauses_v51 WHERE expedition=$1 AND person=$2 AND active', [expedition.id, outgoing]),
    'pause', 'Le membre à remplacer doit avoir mis la mission en pause.')
  const successor = await eligibleReplacement(db, expedition, crew, outgoing, incoming)

  if (isProposal) {
    requireThat(!pending, 'remplacement', 'Une proposition attend déjà une réponse.')
    requireThat(await one(db, 'SELECT 1 FROM pro_players WHERE id=$1 AND (published OR house=$2)',
      [incoming, person.house]), 'destinataire', 'Ce personnage est indisponible.')
    const totals = await discoveryRewardTotals(db,expedition.id), total = totals[0] ?? 15
    const shares = crew.map(member => ({ person: member.person, points: amount(fields['part_' + member.person], total) }))
    shares.push({ person: incoming, points: amount(fields.part_volontaire, total) })
    const retired = await rows<{person:string;points:number}>(db, `SELECT s.person,s.points
      FROM collective_reward_shares_v51 s JOIN collective_crew_v51 c USING(expedition,person)
      WHERE s.expedition=$1 AND c.consent='retiré'`, [expedition.id])
    requireThat([...shares,...retired].reduce((sum, share) => sum + share.points, 0) === total,
      'partage', `Répartissez exactement ${total} points, en comptant les parts déjà conservées par les anciens membres.`)
    if (retired.length && totals.length > 1) {
      const current = await rows<{person:string;points:number}>(db,
        'SELECT person,points FROM collective_reward_shares_v51 WHERE expedition=$1',[expedition.id])
      for (const lower of totals.slice(1)) {
        const before = discoveryAllocation(current,lower), after = discoveryAllocation([...shares,...retired],lower)
        requireThat(retired.every(share => before.get(share.person) === after.get(share.person)), 'partage',
          `Conservez la part signée des anciens membres pour la prime de ${lower} points.`)
      }
    }
    const replacement = await one(db, `INSERT INTO collective_replacements_v51(expedition,outgoing,incoming)
      VALUES($1,$2,$3) RETURNING id`, [expedition.id, outgoing, incoming])
    for (const share of shares) {
      await db.query('INSERT INTO collective_replacement_shares_v51(replacement,person,points) VALUES($1,$2,$3)',
        [replacement!.id, share.person, share.points])
    }
    await notify(db, successor.account, 'Une proposition de remplacement vous attend dans les expéditions collectives.')
    return
  }

  requireThat(fields.operation === 'collectif-appliquer-remplacement', 'remplacement', 'Action de remplacement inconnue.')
  const signed = await rows(db, 'SELECT * FROM collective_replacement_shares_v51 WHERE replacement=$1', [pending!.id])
  const expected = new Set([...crew.map(member => member.person), incoming])
  requireThat(signed.length === expected.size && signed.every(share => expected.has(share.person) && share.signed_at),
    'partage', 'Chaque membre et le volontaire doivent signer le nouveau partage.')
  const mission = await one(db, 'SELECT world FROM collective_missions_v51 WHERE expedition=$1', [expedition.id])
  const location = await civilPresence(db, incoming)
  requireThat(mission && location.world === mission.world && !location.enRoute,
    'présence', 'Le volontaire doit être arrivé sur le lieu de la mission.')

  await db.query("UPDATE collective_crew_v51 SET consent='retiré',decided_at=now() WHERE expedition=$1 AND person=$2", [expedition.id, outgoing])
  await db.query("INSERT INTO collective_crew_v51(expedition,person,role,consent,decided_at) VALUES($1,$2,$3,'accepté',now())",
    [expedition.id, incoming, outgoingMember.role])
  if (outgoing === expedition.leader) {
    await db.query('UPDATE collective_expeditions_v51 SET leader=$2 WHERE id=$1', [expedition.id, incoming])
  }
  await db.query(`INSERT INTO collective_reward_shares_v51(expedition,person,points,signed_at)
    SELECT $1,person,points,signed_at FROM collective_replacement_shares_v51 WHERE replacement=$2
    ON CONFLICT(expedition,person) DO UPDATE SET points=excluded.points,signed_at=excluded.signed_at`, [expedition.id, pending!.id])
  await db.query('UPDATE collective_pauses_v51 SET active=false,resumed_at=now() WHERE expedition=$1 AND person=$2', [expedition.id, outgoing])
  await db.query(`UPDATE collective_replacements_v51 SET state='appliqué',
    report_through=(SELECT coalesce(max(phase),0) FROM collective_log_v51 WHERE expedition=$2)
    WHERE id=$1`, [pending!.id, expedition.id])
  await audit(db, actor.id, 'collectif-équipage-modifié', pending!.id)
}
