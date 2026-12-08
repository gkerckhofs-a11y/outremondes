import { auraEnabled, resolveAura } from './aura'
import { prepareProfessionalAura, professionalAuraPrice, releaseProfessionalAura } from './professional-aura'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest, openForOrders } from './economy-ledger'
import { civil, finishSlots, mayContact, profile, reserveSlot, uuid, type Professional } from './professional'
const analysisAuraCode = 'analyse-approfondie'
export const analysisAuraPrice = (db: Db) => professionalAuraPrice(db, analysisAuraCode)

async function describe(db: Db, id: string, owner: string | null, registrar: string | null, f: Fields) {
  const title = field(f, 'titre', 150), brief = field(f, 'description', 1000), source = field(f, 'source', 300)
  const technique = registrar ? f.technique || null : null
  requireThat(!technique || ['ANALYSE', 'RENSEIGNEMENTS'].includes(technique), 'aptitude', 'Un modèle doit désigner son aptitude de lecture approfondie.')
  const question = technique ? field(f, 'question', 500) : '', finding = technique ? field(f, 'resultat', 1200) : ''
  const notes: {
    skill: string
    note: string
  }[] = []
  for (const k of [1, 2, 3]) {
    if (!(f['competence' + k] || f['note' + k]))
      continue
    const skill = civil(f['competence' + k])
    requireThat(!notes.some(x => x.skill === skill), 'note', 'Rassemblez les indications destinées à une même compétence.')
    notes.push({ skill, note: field(f, 'note' + k, 1000) })
  }
  const prev = await one(db, 'SELECT * FROM pro_cards WHERE id=$1', [id])
  if (prev) {
    const sameNotes = await rows(db, 'SELECT skill,note FROM pro_notes WHERE card=$1 ORDER BY skill', [id])
    const match = notes.length === sameNotes.length && notes.every(x => sameNotes.some(y => x.skill === y.skill && x.note === y.note))
    requireThat(prev.owner === owner && prev.registrar === registrar && !prev.model && prev.title === title && prev.brief === brief && prev.source === source && prev.technique === technique && prev.question === question && prev.finding === finding && match, 'support', 'Ce support est déjà signé.')
    return
  }
  await db.query('INSERT INTO pro_cards(id,owner,registrar,title,brief,source,technique,question,finding) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, owner, registrar, title, brief, source, technique, question, finding])
  for (const x of notes)
    await db.query('INSERT INTO pro_notes VALUES($1,$2,$3)', [id, x.skill, x.note])
}
export async function salonStaff(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Campagne d’essai requise.')
  const id = uuid(f.id)
  if (f.operation === 'modèle-salon')
    await describe(db, id, null, a.id, f)
  else {
    const p = uuid(f.personne)
    requireThat(await profile(db, p) && await one(db, 'SELECT 1 FROM pro_cards WHERE id=$1 AND registrar IS NOT NULL', [id]), 'modèle', 'Un modèle reconnu et un hôte identifié sont nécessaires.')
    await db.query('INSERT INTO pro_card_hosts VALUES($1,$2) ON CONFLICT DO NOTHING', [id, p])
  }
  await audit(db, a.id, 'profession.support', id, 'Acte réservé')
}
export async function salonCard(db: Db, person: string, id: string) {
  const v = await one<{
    id: string
    owner: string
    title: string
    brief: string
    source: string
    model: string | null
    technique: string
    question: string
  }>(db, `SELECT c.id,c.owner,c.title,c.brief,c.source,c.model,c.technique,c.question FROM pro_cards c JOIN pro_players p ON p.id=$1
    LEFT JOIN gn_editions d ON d.card=c.id LEFT JOIN gn_props x ON x.id=d.prop LEFT JOIN gn_events e ON e.event=x.event
    LEFT JOIN social_receptions r ON r.id=e.event LEFT JOIN social_guests g ON g.reception=e.event AND g.guest=p.account
    WHERE c.id=$2 AND c.owner IS NOT NULL AND (d.card IS NULL AND (c.owner=$1 OR EXISTS(SELECT FROM pro_guests z WHERE z.card=c.id AND z.person=$1 AND z.active))
      OR d.card IS NOT NULL AND d.version=x.version AND x.active AND e.ends_at>statement_timestamp() AND NOT r.cancelled AND
      (r.host=p.account AND e.state IN ('brouillon','publié') OR e.state='publié' AND g.reply='accepté' AND (x.early OR r.starts_at<=statement_timestamp() OR
      EXISTS(SELECT FROM gn_delegations m WHERE m.event=e.event AND m.account=p.account AND m.scope='atelier' AND m.active AND m.until_at>statement_timestamp()))))`, [person, id])
  if (!v)
    return
  const notes = await rows(db, `SELECT n.skill,n.note,NOT(n.skill=ANY(p.skills)) AND EXISTS(SELECT FROM gn_shares s WHERE s.card=$5 AND s.person=p.id AND s.skill=n.skill) AS transmitted FROM pro_notes n JOIN pro_players p ON p.id=$1 WHERE n.card=$2 AND
    (n.skill=ANY(p.skills) OR $3 AND $4::uuid IS NULL AND NOT EXISTS(SELECT FROM gn_editions WHERE card=$5) OR EXISTS(SELECT FROM gn_shares s WHERE s.card=$5 AND s.person=p.id AND s.skill=n.skill)) ORDER BY n.skill`, [person, v.model || v.id, v.owner === person, v.model, v.id])
  const reading = await one(db, `SELECT id,state,result FROM pro_analyses WHERE card=$1 AND person=$2
    ORDER BY cycle DESC,(state IN ('engagée','résolue')) DESC,id DESC LIMIT 1`, [id, person])
  return { ...v, notes, reading }
}
export async function salon(db: Db, p: Professional, f: Fields) {
  const id = uuid(f.id), op = f.operation
  if (op === 'créer-salon')
    return describe(db, id, p.id, null, f)
  if (op === 'ouvrir-modèle') {
    const model = uuid(f.modele), source = await one(db, `SELECT c.* FROM pro_card_hosts h JOIN pro_cards c ON c.id=h.card WHERE h.person=$1 AND c.id=$2 AND c.registrar IS NOT NULL`, [p.id, model])
    requireThat(source, 'support', 'Ce modèle est indisponible.')
    const old = await one(db, 'SELECT owner,model FROM pro_cards WHERE id=$1', [id])
    if (old) {
      requireThat(old.owner === p.id && old.model === model, 'support', 'Ce support est déjà signé.')
      return
    }
    await db.query('INSERT INTO pro_cards(id,owner,model,title,brief,source,technique,question) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, p.id, model, source.title, source.brief, source.source, source.technique, source.question])
    return
  }
  if (op === 'retirer-analyse') {
    const n = await openForOrders(db, Number(f.cycle))
    requireThat(await one(db, "UPDATE pro_analyses SET state='retirée' WHERE id=$1 AND card=$2 AND person=$3 AND cycle=$4 AND state='engagée' RETURNING id", [id, uuid(f.support), p.id, n]), 'analyse', 'Lecture indisponible.')
    const funding = await one(db, 'SELECT reservation FROM analysis_aura_funding_v51 WHERE analysis=$1', [id])
    if (funding) await releaseProfessionalAura(db, funding.reservation)
    await finishSlots(db, n, 'analyse', id, false)
    return
  }
  const card = await salonCard(db, p.id, uuid(f.support))
  requireThat(card, 'support', 'Ce support est indisponible.')
  if (op === 'inviter-salon' || op === 'retirer-invité') {
    requireThat(!await one(db,'SELECT FROM gn_editions WHERE card=$1',[card.id]),'carton','Ce support utilise les cartons de la rencontre.')
    const recipient = await profile(db, uuid(f.personne))
    requireThat(card.owner === p.id && recipient && recipient.id !== p.id && (op === 'retirer-invité' || await mayContact(db, p.id, recipient.id)), 'invitation', 'L’hôte désigne un invité disponible.')
    if (op === 'retirer-invité') {
      await db.query('UPDATE pro_guests SET active=false WHERE card=$1 AND person=$2', [card.id, recipient.id])
      return
    }
    const changed = await db.query('INSERT INTO pro_guests VALUES($1,$2,true) ON CONFLICT(card,person) DO UPDATE SET active=true WHERE NOT pro_guests.active', [card.id, recipient.id])
    if (changed.rowCount)
      await notify(db, recipient.account, 'Une invitation vous attend dans les Salons des Comptoirs professionnels.')
    return
  }
  const n = await openForOrders(db, Number(f.cycle))
  requireThat(op === 'analyse-support' && card.model && card.technique && p.skills.includes(card.technique), 'analyse', 'Ce modèle requiert une aptitude et une question préparée.')
  const prev = await one(db, 'SELECT * FROM pro_analyses WHERE id=$1', [id])
  if (prev) {
    requireThat(prev.card === card.id && prev.person === p.id && prev.cycle === n, 'analyse', 'Référence déjà utilisée.')
    return
  }
  requireThat(!await one(db, "SELECT 1 FROM pro_analyses WHERE card=$1 AND person=$2 AND state IN ('engagée','résolue')", [card.id, p.id]), 'analyse', 'Vous avez déjà engagé ou achevé cette lecture.')
  const reservation = 'analyse/' + id
  const terms = await prepareProfessionalAura(db, p, n, f, analysisAuraCode, reservation)
  if (!terms) await reserveSlot(db, n, [p.id], 'analyse', id)
  await db.query('INSERT INTO pro_analyses(id,card,person,cycle) VALUES($1,$2,$3,$4)', [id, card.id, p.id, n])
  if (terms) await db.query('INSERT INTO analysis_aura_funding_v51 VALUES($1,$2,$3)', [id, reservation, terms.version])
}
export async function sealAnalyses(db: Db, n: number) {
  for (const r of await rows(db, `SELECT a.*,d.reservation,r.state AS aura_state FROM pro_analyses a
    LEFT JOIN analysis_aura_funding_v51 d ON d.analysis=a.id LEFT JOIN aura_reservations r ON r.reference=d.reservation
    WHERE a.cycle=$1 AND a.state='engagée' ORDER BY a.id`, [n])) {
    const card = await salonCard(db, r.person, r.card), actor = await profile(db, r.person)
    const funded = !r.reservation || r.aura_state === 'reserved' && await auraEnabled(db)
    const ok = funded && Boolean(card && actor?.skills.includes(card.technique))
    await db.query("INSERT INTO pro_seals VALUES($1,'analyse',$2,$3,$4)", [n, r.id, ok, ok ? '' : funded ? 'Le droit de lecture ou l’aptitude a changé.' : 'La réservation d’Aura n’est plus disponible.'])
  }
}
export async function settleAnalyses(db: Db, n: number) {
  const receipts = []
  for (const r of await rows(db, `SELECT a.id,a.person,a.card,m.finding,s.accepted,d.reservation,r.state AS aura_state FROM pro_analyses a
    JOIN pro_cards c ON c.id=a.card JOIN pro_cards m ON m.id=c.model
    LEFT JOIN analysis_aura_funding_v51 d ON d.analysis=a.id LEFT JOIN aura_reservations r ON r.reference=d.reservation
    JOIN pro_seals s ON s.kind='analyse' AND s.ref=a.id AND s.cycle=a.cycle WHERE a.cycle=$1 ORDER BY a.id`, [n])) {
    let accepted = r.accepted
    if (r.reservation) {
      const analyst = accepted && await profile(db, r.person)
      const card = analyst && await salonCard(db, r.person, r.card)
      accepted = Boolean(card && analyst && analyst.skills.includes(card.technique) && r.aura_state === 'reserved' && await auraEnabled(db))
      if (accepted && analyst) await resolveAura(db, { id: analyst.account, elevated: false }, r.person, r.reservation, 'committed')
      else await releaseProfessionalAura(db, r.reservation)
    }
    await finishSlots(db, n, 'analyse', r.id, accepted)
    await db.query('UPDATE pro_analyses SET state=$2,result=$3 WHERE id=$1', [r.id, accepted ? 'résolue' : 'écartée', accepted ? r.finding : ''])
    receipts.push({ lecture: r.id, accomplie: accepted })
  }
  return receipts
}
