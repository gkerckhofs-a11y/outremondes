import { auraEnabled, awardAura, resolveAura } from './aura'
import { personMayReceiveAura } from './legal-access'
import { prepareProfessionalAura, professionalAuraPrice, releaseProfessionalAura } from './professional-aura'
import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { openForOrders, personalAccount } from './economy-ledger'
import { closeContractItem, contractItemReady, holdContractItem, type DeliverableContract } from './possession-delivery'
import { amount, current, escrow, finishSlots, mayContact, payerFor, civilProfile, reserveSlot, stillPayer, uuid, writing, type Professional } from './professional'

const commissionAuraCode = 'commande-cycle'
export const commissionAuraPrice = (db: Db) => professionalAuraPrice(db, commissionAuraCode)

type Contract = DeliverableContract & {
  listing: string | null
  state: string
  terms: string
  rights: string
  price: number
  significant: boolean
  skill: string
  delivery: string
  revision: number
  reservation: string | null
  aura_state: string | null
}

async function recognizeCompletedService(db: Db, contract: Contract) {
  const reward = (await professionalAuraPrice(db, 'service-rendu'))?.terms
  if (!reward) return
  const proof = await one(db, `SELECT 1 FROM pro_contracts c JOIN people p ON p.id=c.provider
    JOIN accounts a ON a.id=p.account JOIN people client ON client.id=c.client
    WHERE c.id=$1 AND c.state='réglée' AND btrim(c.delivery)<>'' AND p.state='actif'
      AND a.verified AND NOT a.suspended AND p.account<>client.account
      AND NOT EXISTS(SELECT FROM aura_wallets w WHERE w.person=p.id AND w.closed_at IS NOT NULL)`, [contract.id])
  if (!proof || !await personMayReceiveAura(db,contract.provider)) return
  const event = 'service/' + contract.provider + '/' + contract.cycle
  if (await one(db, 'SELECT 1 FROM eco_operations WHERE id=$1', ['aura/attribution/' + event])) return
  await awardAura(db, contract.provider, reward.points, event, 'Service professionnel rendu', contract.cycle)
  await audit(db, null, 'aura-service-reconnu', contract.id, reward.version)
}

type Proposal = Pick<Contract,'id'|'cycle'|'provider'|'skill'|'payer'|'price'|'terms'|'rights'|'significant'> &
  ({listing:string;mission?:never}|{mission:string;listing?:never})

export async function proposeCommission(db:Db, client:Professional, c:Proposal) {
  await db.query(`INSERT INTO pro_contracts(id,cycle,listing,mission,client,provider,skill,payer,price,terms,rights,significant)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [c.id,c.cycle,c.listing??null,c.mission??null,client.id,c.provider,c.skill,c.payer,c.price,c.terms,c.rights,c.significant])
  await writing(db,client,c.provider,'Commande de service',c.terms)
}

export async function commission(db: Db, a: Actor, p: Professional, f: Fields, workshop = false) {
  const id = uuid(f.id), n = await openForOrders(db, Number(f.cycle))
  const prior = await one<Contract>(db, `SELECT c.*,to_jsonb(d) AS possession_delivery,f.reservation,r.state AS aura_state FROM pro_contracts c
    LEFT JOIN pro_contract_deliveries d ON d.contract=c.id LEFT JOIN contract_aura_funding_v51 f ON f.contract=c.id
    LEFT JOIN aura_reservations r ON r.reference=f.reservation WHERE c.id=$1 FOR UPDATE OF c`, [id])
  const lineage=await one(db,'SELECT 1 FROM lineage_orders WHERE id=$1 OR contract=$1',[id])
  requireThat(Boolean(lineage)===workshop,'commande','Ouvrez cette commande dans son espace de travail.')
  if (f.operation === 'commander') {
    const listing = await one(db, `SELECT l.* FROM pro_listings l JOIN civil_players pp ON pp.id=l.person
      WHERE l.id=$1 AND l.kind='service' AND l.active AND l.skill=ANY(pp.skills)`, [uuid(f.annonce)])
    requireThat(listing && listing.person !== p.id && await mayContact(db, p.id, listing.person), 'annonce', 'Cette offre est indisponible.')
    const price = amount(f.prix), payer = await payerFor(db, p, a, f.compte), terms = field(f, 'livrable', 1000), rights = field(f, 'diffusion', 350)
    requireThat(['ordinaire', 'cycle'].includes(f.portee), 'commande', 'Choisissez la portée de la commande.')
    const significant = f.portee === 'cycle'
    if (prior) {
      requireThat(prior.client === p.id && prior.listing === listing.id && prior.cycle === n && prior.terms === terms && prior.rights === rights &&
        prior.price === price && prior.payer === payer && prior.significant === significant, 'référence', 'Cette référence appartient à une autre commande.')
      return
    }
    await proposeCommission(db,p,{id,cycle:n,listing:listing.id,provider:listing.person,skill:listing.skill,payer,price,terms,rights,significant})
    return
  }
  requireThat(prior && prior.cycle === n && [prior.provider, prior.client].includes(p.id), 'commande', 'Commande indisponible.')
  const c = prior, isProvider = c.provider === p.id
  current(c, f)
  const fees = [{ asset: 'C' as const, units: c.price }]
  let state: string
  if (f.operation === 'signer-commande') {
    requireThat(isProvider && c.state === 'proposée' && p.skills.includes(c.skill) && await stillPayer(db, c.client, c.payer) && await mayContact(db, p.id, c.client), 'signature', 'Les parties, la compétence et le paiement doivent être habilités.')
    if (await one(db,`SELECT 1 FROM pro_missions m JOIN pro_contracts c ON c.mission=m.id
      WHERE c.id=$1 AND m.corps IS NOT NULL AND NOT EXISTS(
        SELECT FROM military_roster r WHERE r.id=c.provider AND (m.corps='legion' OR r.guard))`,[id]))
      requireThat(false,'corps','La qualification militaire requise n’est plus active.')
    if (c.significant) {
      const reservation = 'commande/' + id
      const terms = await prepareProfessionalAura(db, p, n, f, commissionAuraCode, reservation)
      if (terms) await db.query('INSERT INTO contract_aura_funding_v51 VALUES($1,$2,$3)', [id, reservation, terms.version])
      else await reserveSlot(db, n, [p.id], 'commande', id)
    }
    await escrow(db, n, id, 'commande', 'réserver', c.payer, personalAccount(p.id), fees)
    state = 'signée'
  }
  else if (f.operation === 'livrer') {
    requireThat(isProvider && c.state === 'signée' && p.skills.includes(c.skill), 'livraison', 'Une commande signée par le prestataire est requise.')
    const proof = field(f, 'preuve', 1600)
    if (f.objet) {
      const quantity = amount(f.quantite)
      requireThat(quantity > 0, 'quantité', 'Indiquez une quantité positive.')
      await holdContractItem(db, c, uuid(f.objet), quantity)
    }
    await db.query('UPDATE pro_contracts SET delivery=$1 WHERE id=$2', [proof, id])
    state = 'livrée'
  }
  else if (f.operation === 'recevoir') {
    requireThat(!isProvider && c.state === 'livrée' && await stillPayer(db, p.id, c.payer), 'réception', 'Le commanditaire habilité doit constater la remise.')
    requireThat(await contractItemReady(db, c), 'livraison', 'La réservation du bien n’est plus disponible.')
    if (!c.significant) {
      await escrow(db, n, id, 'commande', 'régler', c.payer, personalAccount(c.provider), fees)
      await closeContractItem(db, c, true)
    }
    state = c.significant ? 'confirmée' : 'réglée'
  }
  else {
    requireThat(f.operation === 'annuler-commande' && ['proposée', 'signée', 'livrée', 'confirmée'].includes(c.state), 'annulation', 'Cette commande est close.')
    if (c.state !== 'proposée')
      await escrow(db, n, id, 'commande', 'rendre', c.payer, personalAccount(c.provider), fees)
    await closeContractItem(db, c, false)
    if (c.reservation) await releaseProfessionalAura(db, c.reservation)
    await finishSlots(db, n, 'commande', id, false)
    state = 'annulée'
  }
  await db.query('UPDATE pro_contracts SET state=$2,revision=revision+1 WHERE id=$1', [id, state])
  if (state === 'réglée' && !workshop) await recognizeCompletedService(db, c)
}
export async function sealContracts(db: Db, n: number) {
  const list = await rows<Contract & { skills: string[] | null }>(db, `SELECT c.*,p.skills,to_jsonb(d) AS possession_delivery,f.reservation,r.state AS aura_state
    FROM pro_contracts c LEFT JOIN civil_players p ON p.id=c.provider
    LEFT JOIN pro_contract_deliveries d ON d.contract=c.id LEFT JOIN contract_aura_funding_v51 f ON f.contract=c.id
    LEFT JOIN aura_reservations r ON r.reference=f.reservation
    WHERE c.cycle=$1 AND c.state IN ('proposée','signée','livrée','confirmée') ORDER BY c.id`, [n])
  for (const c of list) {
    const ok = c.state === 'confirmée' && c.significant && c.skills?.includes(c.skill) && await stillPayer(db, c.client, c.payer) && await contractItemReady(db, c) &&
      (c.reservation ? c.aura_state === 'reserved' && await auraEnabled(db) :
        await one(db, "SELECT 1 FROM pro_slots WHERE cycle=$1 AND person=$2 AND kind='commande' AND ref=$3 AND state='réservée'", [n, c.provider, c.id]))
    await db.query("INSERT INTO pro_seals VALUES($1,'commande',$2,$3,$4)", [n, c.id, !!ok, ok ? '' : 'Commande sans remise confirmée ou droits valides au gel.'])
  }
}
export async function settleContracts(db: Db, n: number) {
  const results = []
  for (const c of await rows<Contract & { accepted: boolean; verdict: string }>(db, `SELECT c.*,s.accepted,s.reason AS verdict,to_jsonb(d) AS possession_delivery,f.reservation,r.state AS aura_state
    FROM pro_seals s JOIN pro_contracts c ON c.id=s.ref LEFT JOIN pro_contract_deliveries d ON d.contract=c.id
    LEFT JOIN contract_aura_funding_v51 f ON f.contract=c.id LEFT JOIN aura_reservations r ON r.reference=f.reservation
    WHERE s.cycle=$1 AND s.kind='commande' ORDER BY c.id`, [n])) {
    let accepted = c.accepted && await contractItemReady(db, c)
    if (c.reservation) {
      const provider = accepted && await civilProfile(db, c.provider)
      accepted = Boolean(provider && provider.skills.includes(c.skill) && c.aura_state === 'reserved' && await auraEnabled(db)
        && await stillPayer(db, c.client, c.payer))
      if (accepted && provider) await resolveAura(db, { id: provider.account, elevated: false }, c.provider, c.reservation, 'committed')
      else await releaseProfessionalAura(db, c.reservation)
    }
    const reason = c.accepted && !accepted ? 'La remise, les droits ou les fonds ne sont plus disponibles. Les réserves sont libérées.' : c.verdict
    if (c.state !== 'proposée')
      await escrow(db, n, c.id, 'commande', accepted ? 'régler' : 'rendre', c.payer, personalAccount(c.provider), [{ asset: 'C', units: c.price }])
    await closeContractItem(db, c, accepted)
    await finishSlots(db, n, 'commande', c.id, accepted)
    if (accepted)
      await db.query(`INSERT INTO pro_evidence(id,person,cycle,skill,title,proof,party,reference)
      VALUES($1,$2,$3,$4,$5,$6,$7,$1)`, ['commande/' + c.id, c.provider, n, c.skill, c.terms, c.delivery, c.client])
    const state = accepted ? 'réglée' : 'expirée'
    await db.query('UPDATE pro_contracts SET state=$2,reason=$3,revision=revision+1 WHERE id=$1', [c.id, state, reason])
    if (accepted) await recognizeCompletedService(db, c)
    results.push({ commande: c.id, résultat: state })
  }
  return results
}
