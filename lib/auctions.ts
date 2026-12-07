import { available, openForOrders, personalAccount, post, type Move } from './economy-ledger'
import { one, rows, requireThat, type Db, type Actor, type Fields } from './db'
import { amount, uuid, visitor, mayContact } from './professional'
import {
  releasePossession,
  reservePossession,
  transferablePossession,
  transferPossession,
} from './possessions'
import { requireIndividualModule } from './individual-modules'
import { pilotPremium } from './premium'
const escrow = (id: string) => 'séquestre:enchères/' + id
async function finish(db: Db, id: string) {
  const x = await one(
    db,
    "SELECT * FROM individual_auctions WHERE id=$1 AND state IN ('ouverte','proposée') FOR UPDATE",
    [id],
  )
  if (!x) return
  const lot = { ref: id, item: x.item, owner: x.seller, quantity: 1 }
  if (x.bidder) {
    await transferPossession(db, { ...lot, recipient: x.bidder, price: x.price })
    const fee = Math.floor((x.price * x.commission) / 100)
    await post(
      db,
      {
        id: 'enchères/' + id + '/clôture',
        cycle: x.cycle,
        kind: 'enchères',
        label: 'Adjudication et commission',
        detail: { vente: id },
      },
      [
        { asset: 'C', units: fee, from: escrow(id), to: personalAccount(x.broker) },
        { asset: 'C', units: x.price - fee, from: escrow(id), to: personalAccount(x.seller) },
      ],
    )
  } else await releasePossession(db, lot)
  await db.query("UPDATE individual_auctions SET state='close' WHERE id=$1", [id])
}
export async function finishAuctions(db: Db, cycle: number) {
  for (const x of await rows(
    db,
    "SELECT id FROM individual_auctions WHERE cycle=$1 AND state IN ('proposée','ouverte') ORDER BY id",
    [cycle],
  ))
    await finish(db, x.id)
}
export async function auctionAction(db: Db, a: Actor, f: Fields) {
  const p = await visitor(db, a),
    id = uuid(f.id),
    cycle = await openForOrders(db, Number(f.cycle))
  await requireIndividualModule(db, 'possessions', cycle)
  const x = await one(
    db,
    'SELECT *,deadline<=now() expired FROM individual_auctions WHERE id=$1 FOR UPDATE',
    [id],
  )
  if (f.operation === 'mandater') {
    const broker = await one(
      db,
      "SELECT id FROM pro_players WHERE id=$1 AND published AND profession='NEGOCIANT'",
      [uuid(f.negociant)],
    )
    const floor = amount(f.minimum),
      fee = amount(f.commission, 100),
      item = uuid(f.objet),
      hours = amount(f.heures, 168)
    requireThat(
      !x && broker && p.id !== broker.id && floor > 0 && hours > 0 && (await mayContact(db, p.id, broker.id)),
      'mandat',
      'Choisissez un négociant disponible et une mise à prix positive.',
    )
    const holding = await transferablePossession(db, p.id, item)
    requireThat(
      holding.legalStatus === 'licite' && holding.identified,
      'objet',
      'Seul un bien licite identifié peut être proposé.',
    )
    await reservePossession(db, { ref: id, item, owner: p.id, quantity: 1 })
    await db.query(
      `INSERT INTO individual_auctions(id,cycle,seller,broker,item,label,minimum,commission,deadline,state)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8,least(ends,now()+$9*interval '1 hour'),'proposée' FROM eco_cycles WHERE number=$2`,
      [id, cycle, p.id, broker.id, item, holding.name, floor, fee, hours],
    )
    return
  }
  requireThat(x && x.cycle === cycle, 'vente', 'Cette vente est indisponible.')
  if (f.operation === 'clore') {
    requireThat(x.expired, 'délai', 'La vente est encore ouverte.')
    await finish(db, id)
    return
  }
  if (f.operation === 'retirer') {
    requireThat(
      (p.id === x.seller || p.id === x.broker) && !x.bidder && ['proposée', 'ouverte'].includes(x.state),
      'mandat',
      'Ce lot est déjà engagé.',
    )
    await releasePossession(db, { ref: id, item: x.item, owner: x.seller, quantity: 1 })
    await db.query("UPDATE individual_auctions SET state='annulée' WHERE id=$1", [id])
    return
  }
  requireThat(!x.expired, 'délai', 'La vente est terminée.')
  if (f.operation === 'ouvrir') {
    requireThat(
      p.id === x.broker &&
        p.profession === 'NEGOCIANT' &&
        x.state === 'proposée' &&
        (await pilotPremium(db, 'individuel', a.id, cycle)),
      'mandat',
      'Le négociant mandaté doit accepter la vente.',
    )
    await db.query("UPDATE individual_auctions SET state='ouverte' WHERE id=$1", [id])
    return
  }
  const bid = amount(f.prix)
  requireThat(
    f.operation === 'enchérir' &&
      x.state === 'ouverte' &&
      ![x.seller, x.broker].includes(p.id) &&
      (await mayContact(db, p.id, x.seller)) &&
      (await mayContact(db, p.id, x.broker)),
    'vente',
    'Cette enchère est indisponible.',
  )
  if (x.bidder === p.id && x.price === bid) return
  requireThat(
    bid >= x.minimum && bid > x.price,
    'prix',
    'Dépassez la meilleure enchère et respectez la mise à prix.',
  )
  const wallet = personalAccount(p.id)
  requireThat(
    (await available(db, wallet, 'C')) + (x.bidder === p.id ? x.price : 0) >= bid,
    'crédits',
    'Crédits disponibles insuffisants.',
  )
  const moves: Move[] = []
  if (x.bidder) moves.push({ asset: 'C', units: x.price, from: escrow(id), to: personalAccount(x.bidder) })
  moves.push({ asset: 'C', units: bid, from: wallet, to: escrow(id) })
  await post(
    db,
    {
      id: 'enchères/' + id + '/' + bid,
      cycle,
      actor: a.id,
      kind: 'enchères',
      label: 'Réservation de la meilleure enchère',
      detail: { vente: id, prix: bid },
    },
    moves,
  )
  await db.query('UPDATE individual_auctions SET bidder=$2,price=$3 WHERE id=$1', [id, p.id, bid])
}
