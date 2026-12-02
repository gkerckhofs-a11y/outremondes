import { field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { openForOrders, personalAccount } from './economy-ledger'
import { amount, current, escrow, finishSlots, mayContact, payerFor, profile, reserveSlot, stillPayer, uuid, writing, type Professional } from './professional'
export async function commission(db: Db, a: Actor, p: Professional, f: Fields) {
  const id = uuid(f.id), n = await openForOrders(db, Number(f.cycle))
  const prior = await one(db, 'SELECT * FROM pro_contracts WHERE id=$1', [id])
  if (f.operation === 'commander') {
    const listing = await one(db, `SELECT l.* FROM pro_listings l JOIN pro_players pp ON pp.id=l.person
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
    await db.query(`INSERT INTO pro_contracts(id,cycle,listing,client,provider,skill,payer,price,terms,rights,significant)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [id, n, listing.id, p.id, listing.person, listing.skill, payer, price, terms, rights, significant])
    await writing(db, p, listing.person, 'Commande de service', terms)
    return
  }
  requireThat(prior && prior.cycle === n && [prior.provider, prior.client].includes(p.id), 'commande', 'Commande indisponible.')
  const c = prior, isProvider = c.provider === p.id
  current(c, f)
  const fees = [{ asset: 'C' as const, units: c.price }]
  let state: string
  if (f.operation === 'signer-commande') {
    requireThat(isProvider && c.state === 'proposée' && p.skills.includes(c.skill) && await stillPayer(db, c.client, c.payer) && await mayContact(db, p.id, c.client), 'signature', 'Les parties, la compétence et le paiement doivent être habilités.')
    if (c.significant)
      await reserveSlot(db, n, [p.id], 'commande', id)
    await escrow(db, n, id, 'commande', 'réserver', c.payer, personalAccount(p.id), fees)
    state = 'signée'
  }
  else if (f.operation === 'livrer') {
    requireThat(isProvider && c.state === 'signée' && p.skills.includes(c.skill), 'livraison', 'Une commande signée par le prestataire est requise.')
    await db.query('UPDATE pro_contracts SET delivery=$1 WHERE id=$2', [field(f, 'preuve', 1600), id])
    state = 'livrée'
  }
  else if (f.operation === 'recevoir') {
    requireThat(!isProvider && c.state === 'livrée' && await stillPayer(db, p.id, c.payer), 'réception', 'Le commanditaire habilité doit constater la remise.')
    if (!c.significant)
      await escrow(db, n, id, 'commande', 'régler', c.payer, personalAccount(c.provider), fees)
    state = c.significant ? 'confirmée' : 'réglée'
  }
  else {
    requireThat(f.operation === 'annuler-commande' && ['proposée', 'signée', 'livrée', 'confirmée'].includes(c.state), 'annulation', 'Cette commande est close.')
    if (c.state !== 'proposée')
      await escrow(db, n, id, 'commande', 'rendre', c.payer, personalAccount(c.provider), fees)
    await finishSlots(db, n, 'commande', id, false)
    state = 'annulée'
  }
  await db.query('UPDATE pro_contracts SET state=$2,revision=revision+1 WHERE id=$1', [id, state])
}
export async function sealContracts(db: Db, n: number) {
  const list = await rows(db, `SELECT c.*,p.skills FROM pro_contracts c LEFT JOIN pro_players p ON p.id=c.provider
    WHERE c.cycle=$1 AND c.state IN ('proposée','signée','livrée','confirmée') ORDER BY c.id`, [n])
  for (const c of list) {
    const ok = c.state === 'confirmée' && c.significant && c.skills?.includes(c.skill) && await stillPayer(db, c.client, c.payer) &&
      await one(db, "SELECT 1 FROM pro_slots WHERE cycle=$1 AND person=$2 AND kind='commande' AND ref=$3 AND state='réservée'", [n, c.provider, c.id])
    await db.query("INSERT INTO pro_seals VALUES($1,'commande',$2,$3,$4)", [n, c.id, !!ok, ok ? '' : 'Commande sans remise confirmée ou droits valides au gel.'])
  }
}
export async function settleContracts(db: Db, n: number) {
  const results = []
  for (const c of await rows(db, `SELECT c.*,s.accepted,s.reason AS verdict FROM pro_seals s JOIN pro_contracts c ON c.id=s.ref
    WHERE s.cycle=$1 AND s.kind='commande' ORDER BY c.id`, [n])) {
    if (c.state !== 'proposée')
      await escrow(db, n, c.id, 'commande', c.accepted ? 'régler' : 'rendre', c.payer, personalAccount(c.provider), [{ asset: 'C', units: c.price }])
    await finishSlots(db, n, 'commande', c.id, c.accepted)
    if (c.accepted)
      await db.query(`INSERT INTO pro_evidence(id,person,cycle,skill,title,proof,party,reference)
      VALUES($1,$2,$3,$4,$5,$6,$7,$1)`, ['commande/' + c.id, c.provider, n, c.skill, c.terms, c.delivery, c.client])
    await db.query('UPDATE pro_contracts SET state=$2,reason=$3,revision=revision+1 WHERE id=$1', [c.id, c.accepted ? 'réglée' : 'expirée', c.verdict])
    results.push({ commande: c.id, résultat: c.accepted ? 'réglée' : 'expirée' })
  }
  return results
}
