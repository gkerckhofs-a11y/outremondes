import { auraEnabled, resolveAura } from './aura'
import { pilotPremium } from './premium'
import { prepareProfessionalAura, professionalAuraPrice, releaseProfessionalAura } from './professional-aura'
import { field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { authority, houseAccount, available, economyTest, openForOrders, personalAccount, post } from './economy-ledger'
import { amount, current, escrow, finishSlots, mayContact, payerFor, profile, reserveSlot, stillPayer, uuid, writing, type Professional } from './professional'
const studyAuraCode = 'etude-cartographique'
export const studyAuraPrice = (db: Db) => professionalAuraPrice(db, studyAuraCode)

const costs = (depot: string) => [{ asset: 'C' as const, units: 2 }, { asset: 'A' as const, units: 1, fief: depot }]
const canRead = (db: Db, lead: string, person: string) => one(db, 'SELECT 1 FROM pro_lead_readers WHERE lead=$1 AND person=$2', [lead, person])
async function mayUseDepot(db: Db, person: string, id: string) {
  return Boolean(await one(db, `SELECT 1 FROM fiefs f JOIN pro_players p ON p.house=f.holder WHERE p.id=$1 AND f.id=$2
    AND f.controller=f.holder`, [person, id]))
}
export async function administerLead(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Cette campagne est réservée à l’essai.')
  const id = uuid(f.id), lead = await one(db, 'SELECT * FROM pro_leads WHERE id=$1', [id])
  if (f.operation === 'préparer-piste') {
    const name = field(f, 'titre', 180), brief = field(f, 'indice', 1000), origin = field(f, 'source', 300), stages = [1, 2, 3].map(i => field(f, 'degre' + i, 1200))
    requireThat(new Set(stages).size === 3, 'modèle', 'Préparez trois révélations distinctes pour cette piste locale.')
    if (lead) {
      requireThat(lead.creator === a.id && lead.title === name && lead.brief === brief && lead.origin === origin && JSON.stringify(lead.stages) === JSON.stringify(stages), 'piste', 'Cette référence appartient à un autre modèle.')
      return
    }
    await db.query('INSERT INTO pro_leads(id,title,brief,origin,stages,creator) VALUES($1,$2,$3,$4,$5,$6)', [id, name, brief, origin, stages, a.id])
    return
  }
  requireThat(lead, 'piste', 'Piste indisponible.')
  if (f.operation === 'confier-piste') {
    const person = uuid(f.personne)
    requireThat(await profile(db, person), 'personnage', 'Personnage indisponible.')
    await db.query('INSERT INTO pro_lead_readers VALUES($1,$2) ON CONFLICT DO NOTHING', [id, person])
    return
  }
  const recognition = field(f, 'reconnaissance', 1300)
  requireThat(f.operation === 'reconnaître-piste' && lead.degree === 3 && (!lead.recognition || lead.recognition === recognition), 'piste', 'Trois degrés et une reconnaissance de régie sont nécessaires.')
  if (lead.recognition)
    return
  await db.query('UPDATE pro_leads SET recognition=$2,registered_by=$3 WHERE id=$1', [id, recognition, a.id])
  await db.query(`INSERT INTO pro_dossier_rights SELECT DISTINCT $1::uuid,person,true FROM (
    SELECT cartographer AS person FROM pro_studies WHERE lead=$1 AND state='achevée' UNION
    SELECT partner FROM pro_studies WHERE lead=$1 AND state='achevée') authors ON CONFLICT DO NOTHING`, [id])
}
export async function study(db: Db, a: Actor, p: Professional, f: Fields) {
  const id = uuid(f.id), n = await openForOrders(db, Number(f.cycle))
  const s = await one(db, `SELECT s.*,d.reservation,r.state AS aura_state FROM pro_studies s LEFT JOIN study_aura_funding_v51 d ON d.study=s.id
    LEFT JOIN aura_reservations r ON r.reference=d.reservation WHERE s.id=$1`, [id])
  if (f.operation === 'proposer-étude') {
    const lead = await one(db, 'SELECT id,title,degree FROM pro_leads WHERE id=$1', [uuid(f.piste)])
    requireThat(lead && await canRead(db, lead.id, p.id) && lead.degree < 3 && p.skills.includes('CARTOGRAPHIE'), 'piste', 'Une piste connue et la compétence Cartographie sont nécessaires.')
    const other = await profile(db, uuid(f.partenaire))
    requireThat(other && other.id !== p.id && await canRead(db, lead.id, other.id) &&
      (other.skills.includes('RECHERCHE') || other.skills.includes('NAVIGATION')) && await mayContact(db, p.id, other.id), 'équipe', 'Choisissez un partenaire disponible auquel la piste a été confiée.')
    const payer = await payerFor(db, p, a, f.compte), depot = field(f, 'depot', 130)
    requireThat(await mayUseDepot(db, p.id, depot), 'dépôt', 'Choisissez un dépôt légitime sous contrôle de votre Maison.')
    if (s) {
      requireThat(s.cartographer === p.id && s.lead === lead.id && s.partner === other.id && s.cycle === n && s.payer === payer && s.depot === depot, 'étude', 'Cette référence est déjà utilisée.')
      return
    }
    const reservation = 'etude/' + id
    const terms = await prepareProfessionalAura(db, p, n, f, studyAuraCode, reservation)
    await db.query('INSERT INTO pro_studies(id,lead,step,cycle,cartographer,partner,payer,depot) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, lead.id, lead.degree + 1, n, p.id, other.id, payer, depot])
    if (terms) await db.query('INSERT INTO study_aura_funding_v51 VALUES($1,$2,$3)', [id, reservation, terms.version])
    await writing(db, p, other.id, 'Invitation à une étude locale', 'Une proposition d’étude commune vous attend dans les Comptoirs professionnels.')
    return
  }
  requireThat(s && s.cycle === n && [s.cartographer, s.partner].includes(p.id), 'étude', 'Ce dossier est privé.')
  current(s, f)
  if (f.operation === 'annuler-étude') {
    requireThat(['proposée', 'réservée'].includes(s.state), 'étude', 'Cette étude est close.')
    if (s.state === 'réservée')
      await escrow(db, n, id, 'étude', 'rendre', s.payer, 'puits:étude', costs(s.depot))
    if (s.reservation) await releaseProfessionalAura(db, s.reservation)
    await finishSlots(db, n, 'étude', id, false)
    await db.query("UPDATE pro_studies SET state='annulée',revision=revision+1 WHERE id=$1", [id])
    return
  }
  const lead = await one(db, 'SELECT degree FROM pro_leads WHERE id=$1', [s.lead])
  requireThat(p.id === s.partner && s.state === 'proposée' && lead?.degree + 1 === s.step && await studyRights(db, s) &&
    !await one(db, "SELECT 1 FROM pro_studies WHERE lead=$1 AND step=$2 AND state IN ('réservée','achevée')", [s.lead, s.step]), 'étude', 'Les participants, le degré et leurs autorisations doivent être disponibles.')
  if (s.reservation) {
    requireThat(s.aura_state === 'reserved' && await auraEnabled(db), 'aura_réservation', 'La réservation du cartographe doit être active.')
    requireThat(await pilotPremium(db, 'individuel', p.account, n), 'premium_individuel', 'Cette activité requiert le droit individuel pour ce cycle.')
  } else {
    await reserveSlot(db, n, [s.cartographer, s.partner], 'étude', id)
  }
  await escrow(db, n, id, 'étude', 'réserver', s.payer, 'puits:étude', costs(s.depot))
  await db.query("UPDATE pro_studies SET state='réservée',partner_skill=$2,revision=revision+1 WHERE id=$1", [id, p.skills.includes('RECHERCHE') ? 'RECHERCHE' : 'NAVIGATION'])
}
async function studyRights(db: Db, s: Record<string, any>) {
  const c = await profile(db, s.cartographer), p = await profile(db, s.partner)
  return c?.skills.includes('CARTOGRAPHIE') && p && (s.partner_skill ? p.skills.includes(s.partner_skill) : p.skills.includes('RECHERCHE') || p.skills.includes('NAVIGATION')) &&
    await stillPayer(db, s.cartographer, s.payer) && await mayUseDepot(db, s.cartographer, s.depot) &&
    await canRead(db, s.lead, s.cartographer) && await canRead(db, s.lead, s.partner)
}
export async function sealStudies(db: Db, n: number) {
  for (const s of await rows(db, `SELECT s.*,d.reservation,r.state AS aura_state FROM pro_studies s LEFT JOIN study_aura_funding_v51 d ON d.study=s.id
    LEFT JOIN aura_reservations r ON r.reference=d.reservation WHERE s.cycle=$1 AND s.state IN ('réservée','proposée') ORDER BY s.id`, [n])) {
    const ok = s.state === 'réservée' && await studyRights(db, s) && (s.reservation ?
      s.aura_state === 'reserved' && await auraEnabled(db) :
      Number((await one(db, `SELECT count(*) n FROM pro_slots WHERE cycle=$1 AND ref=$2 AND kind='étude'
        AND state='réservée' AND person=ANY($3::uuid[])`, [n, s.id, [s.cartographer, s.partner]]))!.n) === 2)
    await db.query("INSERT INTO pro_seals VALUES($1,'étude',$2,$3,$4)", [n, s.id, Boolean(ok), ok ? '' : 'Accords, actions ou autorisations incomplets au gel.'])
  }
}
export async function settleStudies(db: Db, n: number) {
  const results = []
  for (const s of await rows(db, `SELECT t.*,z.accepted,l.stages[t.step] AS revelation,l.title,d.reservation,r.state AS aura_state FROM pro_studies t
    JOIN pro_seals z ON z.ref=t.id AND z.kind='étude' JOIN pro_leads l ON l.id=t.lead
    LEFT JOIN study_aura_funding_v51 d ON d.study=t.id LEFT JOIN aura_reservations r ON r.reference=d.reservation
    WHERE z.cycle=$1 ORDER BY t.id`, [n])) {
    let accepted = s.accepted
    if (s.reservation) {
      const cartographer = accepted && await profile(db, s.cartographer)
      accepted = Boolean(cartographer && s.aura_state === 'reserved' && await auraEnabled(db) && await studyRights(db, s))
      if (accepted && cartographer) await resolveAura(db, { id: cartographer.account, elevated: false }, s.cartographer, s.reservation, 'committed')
      else await releaseProfessionalAura(db, s.reservation)
    }
    if (s.state === 'réservée')
      await escrow(db, n, s.id, 'étude', accepted ? 'régler' : 'rendre', s.payer, 'puits:étude', costs(s.depot))
    await finishSlots(db, n, 'étude', s.id, accepted)
    if (accepted) {
      const updated = await db.query('UPDATE pro_leads SET degree=degree+1 WHERE id=$1 AND degree=$2', [s.lead, s.step - 1])
      requireThat(updated.rowCount === 1, 'piste', 'Le degré de la piste ne correspond plus à l’étude gelée.')
      for (const [person, skill] of [[s.cartographer, 'CARTOGRAPHIE'], [s.partner, s.partner_skill]]) {
        const source = 'étude/' + s.id + '/' + person
        await db.query(`INSERT INTO pro_evidence(id,person,cycle,skill,title,proof,reference,state,reason)
          VALUES($1,$2,$3,$4,$5,$6,$1,'reconnue','Résultat reconnu du cycle')`, [source, person, n, skill, 'Étude géographique · degré ' + s.step, 'Étude menée à terme sur une piste autorisée.'])
        await db.query('INSERT INTO pro_marks(person,cycle,evidence) VALUES($1,$2,$3) ON CONFLICT(person,cycle) DO NOTHING', [person, n, source])
      }
    }
    await db.query('UPDATE pro_studies SET state=$2,result=$3,revision=revision+1 WHERE id=$1', [s.id, accepted ? 'achevée' : 'expirée', accepted ? s.revelation : ''])
    results.push({ étude: s.id, résultat: accepted ? 'achevée' : 'expirée', degré: accepted ? s.step : null })
  }
  return results
}
export async function dossierSale(db: Db, a: Actor, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id)
  const restricted = async (lead: string, seller: string, house: string | null) => one(db, `SELECT 1 FROM pro_dossier_sales WHERE lead=$1 AND ((seller_house IS NULL AND $3::text IS NULL AND seller=$2) OR seller_house=$3)
    AND state='réglée' AND exclusive_cycles>0 AND agreement_cycle+exclusive_cycles>$4`, [lead, seller, house, n])
  const owns = (lead: string, person: string, house: string | null, transfer: boolean) => house ?
    one(db, 'SELECT 1 FROM pro_house_dossiers WHERE lead=$1 AND house=$2 AND (NOT $3 OR transferable)', [lead, house, transfer]) :
    one(db, 'SELECT 1 FROM pro_dossier_rights WHERE lead=$1 AND person=$2 AND (NOT $3 OR transferable)', [lead, person, transfer])
  const sale = await one(db, 'SELECT * FROM pro_dossier_sales WHERE id=$1', [id])
  if (f.operation === 'offrir-dossier') {
    const lead = uuid(f.piste), buyer = uuid(f.acheteur), price = amount(f.prix), transfer = f.transmission === 'oui', duration = amount(f.exclusivite || '0', 2)
    const recipient = await profile(db, buyer), sellerHouse = f.vendeur === 'maison' ? p.house : null, buyerHouse = f.beneficiaire === 'maison' ? recipient?.house || null : null
    requireThat(recipient && p.id !== buyer && (!sellerHouse || !buyerHouse || sellerHouse !== buyerHouse) && await mayContact(db, p.id, buyer) &&
      (!sellerHouse || (await authority(db, a, sellerHouse)).manage) && (!buyerHouse || (await authority(db, { id: recipient.account, elevated: false }, buyerHouse)).manage) &&
      await owns(lead, p.id, sellerHouse, true), 'dossier', 'Le droit de transmettre et un destinataire disponible sont nécessaires.')
    if (sale) {
      requireThat(sale.lead === lead && sale.seller === p.id && sale.buyer === buyer && sale.price === price && sale.transferable === transfer && sale.exclusive_cycles === duration && sale.seller_house === sellerHouse && sale.buyer_house === buyerHouse, 'cession', 'Référence déjà utilisée.')
      return
    }
    requireThat(!await restricted(lead, p.id, sellerHouse), 'exclusivité', 'Vous avez accordé une exclusivité de cession pour ce cycle.')
    requireThat(!await owns(lead, buyer, buyerHouse, false), 'cession', 'Le destinataire possède déjà ce dossier.')
    await db.query('INSERT INTO pro_dossier_sales(id,lead,seller,buyer,price,transferable,exclusive_cycles,seller_house,buyer_house) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, lead, p.id, buyer, price, transfer, duration, sellerHouse, buyerHouse])
    await writing(db, p, buyer, 'Offre de relevé géographique', 'Une offre de consultation vous attend à la Bourse des découvertes.')
    return
  }
  requireThat(sale && [sale.seller, sale.buyer].includes(p.id), 'cession', 'Cession indisponible.')
  if (f.operation === 'acheter-dossier' && sale.state === 'réglée' && sale.buyer === p.id)
    return
  requireThat(sale.state === 'offerte', 'cession', 'Cette offre est close.')
  if (f.operation === 'retirer-cession') {
    await db.query("UPDATE pro_dossier_sales SET state='retirée' WHERE id=$1", [id])
    return
  }
  const vendor = await profile(db, sale.seller)
  requireThat(f.operation === 'acheter-dossier' && sale.buyer === p.id && vendor && await mayContact(db, sale.seller, p.id) &&
    (!sale.buyer_house || (await authority(db, a, sale.buyer_house)).manage) && (!sale.seller_house || (await authority(db, { id: vendor.account, elevated: false }, sale.seller_house)).manage) &&
    await owns(sale.lead, sale.seller, sale.seller_house, true) && !await owns(sale.lead, p.id, sale.buyer_house, false), 'cession', 'Cette cession ne peut plus être exécutée.')
  requireThat(!await restricted(sale.lead, sale.seller, sale.seller_house), 'exclusivité', 'Une exclusivité de cession de ce vendeur est en cours.')
  const from = sale.buyer_house ? houseAccount(sale.buyer_house) : personalAccount(p.id), to = sale.seller_house ? houseAccount(sale.seller_house) : personalAccount(sale.seller)
  requireThat(await available(db, from, 'C') >= sale.price, 'provision', 'Le compte bénéficiaire ne couvre pas ce prix.')
  await post(db, { id: 'cession-dossier/' + id, kind: 'cession professionnelle', label: 'Cession de dossier', actor: a.id, cycle: n, detail: { cession: id } }, [{ asset: 'C', units: sale.price, from, to }])
  if (sale.buyer_house)
    await db.query('INSERT INTO pro_house_dossiers VALUES($1,$2,$3)', [sale.lead, sale.buyer_house, sale.transferable])
  else
    await db.query('INSERT INTO pro_dossier_rights VALUES($1,$2,$3)', [sale.lead, p.id, sale.transferable])
  await db.query("UPDATE pro_dossier_sales SET state='réglée',agreement_cycle=$2 WHERE id=$1", [id, n])
}
