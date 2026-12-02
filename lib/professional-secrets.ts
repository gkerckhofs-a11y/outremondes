import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { profile, uuid, type Professional } from './professional'
export async function personalLetters(db: Db, person: string) {
  const invitations = await rows(db, `SELECT m.id,m.invitation,m.state,CASE WHEN m.state='acceptée' THEN m.history END AS history,
    CASE WHEN m.state='acceptée' THEN c.name END AS name FROM pro_confidences m JOIN pro_cells c ON c.id=m.cell
    WHERE m.person=$1 AND m.state IN ('proposée','acceptée') ORDER BY m.id`, [person])
  const missions = await rows(db, `SELECT q.id,q.title,q.brief,q.deadline::text,q.state,q.report,q.result,q.deadline>=CURRENT_DATE AS in_time
    FROM pro_private_missions q JOIN pro_confidences m ON m.id=q.membership WHERE m.person=$1 AND m.state='acceptée'
    AND q.state<>'retirée' ORDER BY q.deadline,q.id`, [person])
  return { invitations, missions }
}
export async function sealedStaff(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Campagne d’essai requise.')
  const op = f.operation, id = uuid(f.id)
  if (op === 'fonder-cellule') {
    const name = field(f, 'nom', 130), source = field(f, 'acte', 400), existing = await one(db, 'SELECT * FROM pro_cells WHERE id=$1', [id])
    if (existing) {
      requireThat(existing.name === name && existing.source === source && existing.registrar === a.id, 'acte', 'Référence déjà employée.')
      return
    }
    await db.query('INSERT INTO pro_cells VALUES($1,$2,$3,$4)', [id, name, source, a.id])
  }
  else if (op === 'inviter-cellule') {
    const person = await profile(db, uuid(f.personne)), cell = uuid(f.cellule), brief = field(f, 'invitation', 600), history = field(f, 'histoire', 1500)
    requireThat(person && await one(db, 'SELECT 1 FROM pro_cells WHERE id=$1', [cell]), 'invitation', 'Acte indisponible.')
    const old = await one(db, 'SELECT * FROM pro_confidences WHERE (cell=$1 AND person=$2) OR id=$3', [cell, person.id, id])
    if (old) {
      requireThat(old.id === id && old.cell === cell && old.person === person.id && old.invitation === brief && old.history === history, 'invitation', 'Une invitation a déjà été remise à ce personnage.')
      return
    }
    await db.query('INSERT INTO pro_confidences(id,cell,person,invitation,history) VALUES($1,$2,$3,$4,$5)', [id, cell, person.id, brief, history])
    await notify(db, person.account, 'Un pli personnel vous attend aux Comptoirs professionnels.')
  }
  else if (op === 'retirer-invitation') {
    requireThat(await one(db, "UPDATE pro_confidences SET state='retirée' WHERE id=$1 AND state IN ('proposée','acceptée') RETURNING id", [id]), 'invitation', 'Acte indisponible.')
  }
  else if (op === 'proposer-mission') {
    const member = await one(db, "SELECT m.id,p.account FROM pro_confidences m JOIN pro_players p ON p.id=m.person WHERE m.id=$1 AND m.state='acceptée'", [uuid(f.membre)])
    const title = field(f, 'titre', 150), brief = field(f, 'mission', 1200)
    requireThat(member && /^\d{4}-\d{2}-\d{2}$/.test(f.fin || '') && await one(db, 'SELECT 1 WHERE $1::date>=CURRENT_DATE', [f.fin]), 'mission', 'Un destinataire consentant et une échéance à venir sont nécessaires.')
    const existing = await one(db, 'SELECT *,deadline::text AS fin FROM pro_private_missions WHERE id=$1', [id])
    if (existing) {
      requireThat(existing.membership === member.id && existing.title === title && existing.brief === brief && existing.fin === f.fin, 'mission', 'Référence déjà employée.')
      return
    }
    await db.query('INSERT INTO pro_private_missions(id,membership,title,brief,deadline) VALUES($1,$2,$3,$4,$5)', [id, member.id, title, brief, f.fin])
    await notify(db, member.account, 'Un pli personnel vous attend aux Comptoirs professionnels.')
  }
  else {
    const closing = op === 'clore-mission'
    requireThat(closing || op === 'retirer-mission', 'mission', 'Acte indisponible.')
    const m = await one(db, `SELECT q.state,m.state AS consent FROM pro_private_missions q JOIN pro_confidences m ON m.id=q.membership WHERE q.id=$1`, [id])
    requireThat(m && (closing ? m.state === 'remise' && m.consent === 'acceptée' : ['proposée', 'acceptée', 'remise'].includes(m.state)), 'mission', 'Acte indisponible.')
    await db.query('UPDATE pro_private_missions SET state=$2,result=$3 WHERE id=$1', [id, closing ? 'close' : 'retirée', closing ? field(f, 'bilan', 1200) : ''])
  }
  await audit(db, a.id, 'profession.pli', id, 'Acte réservé')
}
export async function sealedPlayer(db: Db, p: Professional, f: Fields) {
  const op = f.operation, id = uuid(f.id)
  if (op === 'lire-invitation' || op === 'quitter-cellule') {
    const quit = op === 'quitter-cellule', state = quit ? 'retirée' : f.choix === 'accepter' ? 'acceptée' : 'refusée'
    requireThat(quit || ['accepter', 'refuser'].includes(f.choix), 'choix', 'Décision indisponible.')
    requireThat(await one(db, 'UPDATE pro_confidences SET state=$1 WHERE id=$2 AND person=$3 AND state=$4 RETURNING id', [state, id, p.id, quit ? 'acceptée' : 'proposée']), 'pli', 'Ce pli est indisponible.')
    return
  }
  const m = await one(db, `SELECT q.*,q.deadline>=CURRENT_DATE AS in_time FROM pro_private_missions q JOIN pro_confidences m ON m.id=q.membership
    WHERE q.id=$1 AND m.person=$2 AND m.state='acceptée'`, [id, p.id])
  requireThat(m, 'pli', 'Ce pli est indisponible.')
  if (op === 'répondre-mission') {
    requireThat(m.state === 'proposée' && ['accepter', 'refuser'].includes(f.choix) && (f.choix === 'refuser' || m.in_time), 'pli', 'Ce pli est indisponible.')
    await db.query('UPDATE pro_private_missions SET state=$2 WHERE id=$1', [id, f.choix === 'accepter' ? 'acceptée' : 'refusée'])
  }
  else {
    requireThat(op === 'remettre-mission' && m.state === 'acceptée' && m.in_time, 'pli', 'Ce pli est indisponible.')
    await db.query("UPDATE pro_private_missions SET state='remise',report=$2 WHERE id=$1", [id, field(f, 'rapport', 1200)])
  }
}
