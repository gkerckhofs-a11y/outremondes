import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one, pool, transaction, type Actor, type Db, type Fields } from '../lib/db'
import { available, checkBooks, personalAccount, post } from '../lib/economy-ledger'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { expirePossessionTrades, possessionTradeAction, possessionTradeDesk } from '../lib/possession-trade'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let staff: Actor
const play = (actor: Actor, f: Fields, cycle = 1) =>
  transaction((db) => possessionTradeAction(db, actor, { ...f, cycle: String(cycle) }))
const desk = (actor: Actor, selected?: string) => possessionTradeDesk(pool(), actor, selected)
const money = (person: string) => available(pool(), personalAccount(person), 'C')

async function member(db: Db, house: string, name: string, credits = 0, published = true) {
  const id = randomUUID(), person = randomUUID()
  await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,$3,'essai','pilote',true)",
    [id, id + '@example.test', name])
  await db.query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')", [id, house])
  await db.query("INSERT INTO people(id,account,house,state,sheet,published) VALUES($1,$2,$3,'actif',$4,$5)",
    [person, id, house, { nom: name }, published])
  if (credits) await post(db, {
    id: 'dotation-échange/' + person, cycle: 1, kind: 'dotation', label: 'Soutien de recette', detail: { person },
  }, [{ asset: 'C', units: credits, from: 'source:recette', to: personalAccount(person) }])
  return { id, person, elevated: false }
}

function players() {
  return transaction(async (db) => ({
    seller: await member(db, 'valdrenn', 'Aubeline Valdrenn', 9),
    buyer: await member(db, 'varkhan', 'Orvan Varkhan', 8),
    other: await member(db, 'sereim', 'Ariane Sereïm', 1),
  }))
}

async function stock(owner: string, quantity: number, title: string, legal = 'licite') {
  const model = randomUUID(), item = randomUUID()
  await transaction(async (db) => {
    await db.query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)', [model, staff.id])
    await db.query(`INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,
      legal_status,transferable,published_at)
      VALUES($1,1,$2,'manuscrit','Pièce d’essai','courante',true,$3,true,statement_timestamp())`,
    [model, title, legal])
    await db.query(`INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance)
      VALUES($1,$2,1,true,$3,$4,true,'Bon état','Lot de recette')`, [item, model, owner, quantity])
  })
  return { model, item }
}

function sale(item: string, recipient: string) {
  return {
    id: randomUUID(), operation: 'proposer', mode: 'vente', visibilite: 'privée',
    objet: item, destinataire: recipient, quantite: '2', credits: '5',
    message: 'Deux exemplaires à lire au prochain salon.',
  }
}

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
  await transaction(async (db) => {
    staff = { ...await member(db, 'valdrenn', 'Régie des possessions'), elevated: true }
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    await configureIndividualModule(db, staff, { module: 'possessions', actif: 'oui' })
    await snapshotIndividualModules(db, 1)
  })
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

test('La vente par missive réserve le lot et livre atomiquement sans frais ni répétition', async () => {
  const { seller, buyer, other } = await players()
  const { item } = await stock(seller.person, 4, 'Carnet de Solance')
  const offer = sale(item, buyer.person)
  assert.equal(await play(seller, offer), 'ouverte')
  assert.equal(await play(seller, offer), 'ouverte')
  await assert.rejects(play(seller, { ...offer, credits: '6' }), { code: 'référence' })
  await assert.rejects(pool().query('UPDATE possession_trades SET credits=6 WHERE id=$1', [offer.id]), /immuables/)
  const card = (await desk(buyer))?.offers.find(({ id }) => id === offer.id)
  assert.equal(card?.notes, offer.message)
  assert.equal(card?.canAccept, true)
  assert.ok(card?.messageId)
  assert.deepEqual(await one(pool(), 'SELECT author,recipient,body FROM political_messages WHERE id=$1', [card.messageId]),
    { author: seller.id, recipient: buyer.id, body: offer.message })
  assert.equal((await desk(other, offer.id))?.offers.some(({ id }) => id === offer.id), false)
  await assert.rejects(play(other, { id: offer.id, operation: 'accepter' }), { code: 'échange' })
  await assert.rejects(play(seller, { ...sale(item, buyer.person), quantite: '3' }))
  assert.equal((await desk(seller))?.holdings.find(({ id }) => id === item)?.available, 2)

  const click = { id: offer.id, operation: 'accepter' }
  assert.deepEqual(await Promise.all([play(buyer, click), play(buyer, click)]), ['acceptée', 'acceptée'])
  assert.equal(await money(buyer.person), 3)
  assert.equal(await money(seller.person), 14)
  assert.deepEqual(await one(pool(), `SELECT p.owner,p.quantity,p.ownership_revision FROM possession_trades t
    JOIN possessions p ON p.id=t.received_item WHERE t.id=$1`, [offer.id]),
  { owner: buyer.person, quantity: 2, ownership_revision: 1 })
  assert.equal((await one(pool(), 'SELECT quantity FROM possessions WHERE id=$1', [item]))?.quantity, 2)
  assert.equal((await one(pool(), 'SELECT count(*)::int AS count FROM eco_moves WHERE operation=$1',
    ['possession-échange/' + offer.id + '/verser']))?.count, 1)
  await assert.rejects(play(buyer, { ...click, operation: 'refuser' }), { code: 'échange' })
  await checkBooks(pool(), 1)
})

test('Le troc exige une instance détenue du modèle convenu et les deux transferts se règlent ensemble', async () => {
  const { seller, buyer } = await players()
  const offered = await stock(seller.person, 1, 'Chronique de Veyr')
  const requested = await stock(buyer.person, 3, 'Carte des comptoirs')
  const mismatched = await stock(buyer.person, 2, 'Carnet des Passeurs')
  const id = randomUUID()
  await play(seller, { id, operation: 'proposer', mode: 'troc', destinataire: buyer.person, objet: offered.item,
    quantite: '1', contrepartie: requested.model, quantite_demandee: '2' })
  await assert.rejects(play(buyer, { id, operation: 'accepter', objet: mismatched.item }), { code: 'contrepartie' })
  assert.equal((await one(pool(), 'SELECT state FROM possession_trades WHERE id=$1', [id]))?.state, 'ouverte')
  assert.equal((await one(pool(), 'SELECT owner FROM possessions WHERE id=$1', [offered.item]))?.owner, seller.person)
  assert.equal((await one(pool(), 'SELECT quantity FROM possessions WHERE id=$1', [mismatched.item]))?.quantity, 2)
  const acceptance = { id, operation: 'accepter', objet: requested.item }
  assert.equal(await play(buyer, acceptance), 'acceptée')
  assert.equal(await play(buyer, acceptance), 'acceptée')
  await assert.rejects(play(buyer, { ...acceptance, objet: mismatched.item }), { code: 'échange' })
  assert.equal((await one(pool(), 'SELECT owner FROM possessions WHERE id=$1', [offered.item]))?.owner, buyer.person)
  assert.deepEqual(await one(pool(), `SELECT p.owner,p.quantity FROM possession_trades t
    JOIN possessions p ON p.id=t.sender_received_item WHERE t.id=$1`, [id]), { owner: seller.person, quantity: 2 })
  assert.equal(await money(buyer.person), 8)
  assert.equal(await money(seller.person), 9)
})

test('Un cadeau demande réception, et blocage ou modération empêchent le transfert sans bloquer la restitution', async () => {
  const { seller, buyer } = await players()
  const gift = { id: randomUUID(), operation: 'proposer', mode: 'cadeau-crédits', destinataire: buyer.person,
    credits: '4', message: 'Un coup de pouce pour le voyage.' }
  await play(seller, gift)
  assert.equal(await money(seller.person), 5)
  assert.equal(await money(buyer.person), 8)
  await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)', [buyer.id, seller.id])
  await assert.rejects(play(seller, { ...gift, id: randomUUID() }), { code: 'destinataire' })
  await assert.rejects(play(buyer, { id: gift.id, operation: 'accepter' }), { code: 'destinataire' })
  assert.equal(await play(buyer, { id: gift.id, operation: 'refuser' }), 'refusée')
  assert.equal(await money(seller.person), 9)
  await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2', [buyer.id, seller.id])
  const offered = await stock(seller.person, 1, 'Carte personnelle')
  const objectGift = { id: randomUUID(), operation: 'proposer', mode: 'cadeau', destinataire: buyer.person,
    objet: offered.item, quantite: '1', message: 'Un lieu secret est mentionné dans la missive.' }
  await play(seller, objectGift)
  await pool().query('UPDATE political_messages SET hidden=true WHERE id=(SELECT message FROM possession_trades WHERE id=$1)',
    [objectGift.id])
  const card = (await desk(buyer))?.offers.find(({ id }) => id === objectGift.id)
  assert.equal(card?.itemName, null)
  assert.equal(card?.messageId, null)
  assert.equal(card?.notes, '')
  await assert.rejects(play(buyer, { id: objectGift.id, operation: 'accepter' }), { code: 'destinataire' })
  await play(seller, { id: objectGift.id, operation: 'retirer' })
  assert.equal((await desk(seller))?.holdings.find(({ id }) => id === offered.item)?.available, 1)

  const confirmed = { ...gift, id: randomUUID() }
  await play(seller, confirmed)
  await play(buyer, { id: confirmed.id, operation: 'accepter' })
  assert.equal(await money(seller.person), 5)
  assert.equal(await money(buyer.person), 12)
})

test('Le marché affiche les ventes licites et crée une missive de reçu seulement à la remise', async () => {
  const { seller, buyer, other } = await players()
  const illicit = await stock(seller.person, 3, 'Manuscrit prohibé', 'interdit')
  const publicOffer = { ...sale(illicit.item, buyer.person), visibilite: 'publique', destinataire: '', message: '' }
  await assert.rejects(play(seller, publicOffer))
  const publicStock = await stock(seller.person, 3, 'Atlas autorisé')
  const offered = { ...publicOffer, objet: publicStock.item }
  await play(seller, offered)
  assert.equal((await one(pool(), 'SELECT message FROM possession_trades WHERE id=$1', [offered.id]))?.message, null)
  const card = (await desk(other))?.publicOffers.find(({ id }) => id === offered.id)
  assert.equal(card?.itemName, 'Atlas autorisé')
  assert.equal(card?.senderName, null)
  assert.equal(card?.canAccept, false)
  await assert.rejects(play(other, { id: offered.id, operation: 'accepter' }), { code: 'provision' })
  assert.equal(await play(buyer, { id: offered.id, operation: 'accepter' }), 'acceptée')
  assert.ok((await desk(buyer))?.offers.find(({ id }) => id === offered.id)?.messageId)
  assert.equal((await desk(other))?.publicOffers.some(({ id }) => id === offered.id), false)
})

test('Une offre en vitrine reste locale même depuis le marché général', async () => {
  const {seller,buyer}=await players()
  const item=await stock(seller.person,3,'Charte de navigation')
  const listing={...sale(item.item,buyer.person),visibilite:'publique',destinataire:'',message:''}
  await play(seller,listing)
  const shop=randomUUID()
  await pool().query("INSERT INTO comptoir_shops(id,owner,name,world) VALUES($1,$2,'Archives du Port','ronce')",[shop,seller.person])
  await pool().query("INSERT INTO comptoir_shop_offers(offer,shop) VALUES($1,$2)",[listing.id,shop])
  assert.equal((await desk(buyer))?.publicOffers.some(o=>o.id===listing.id),false)
  await assert.rejects(play(buyer,{id:listing.id,operation:'accepter'}),{code:'commerce-distance'})
  await pool().query("INSERT INTO civil_locations(person,initial_world,world) VALUES($1,'ronce','ronce')",[buyer.person])
  assert.ok((await desk(buyer))?.publicOffers.some(o=>o.id===listing.id))
  assert.equal(await play(buyer,{id:listing.id,operation:'accepter'}),'acceptée')
})

test('Une demande publique réserve la bourse de l’acheteur et rémunère le fournisseur de la quantité convenue', async () => {
  const { seller, buyer, other } = await players()
  const wanted = await stock(seller.person, 3, 'Atlas recherché')
  const unsuitable = await stock(seller.person, 2, 'Carnet différent')
  const request = { id: randomUUID(), operation: 'proposer', mode: 'demande', visibilite: 'publique',
    contrepartie: wanted.model, quantite_demandee: '2', credits: '6' }
  await assert.rejects(play(buyer, { ...request, credits: '9' }), { code: 'provision' })
  assert.equal(await money(buyer.person), 8)
  await play(buyer, request)
  assert.equal(await money(buyer.person), 2)
  assert.equal(await money(seller.person), 9)
  const publicCard = (await desk(seller))?.publicOffers.find(({ id }) => id === request.id)
  assert.equal(publicCard?.wantedName, 'Atlas recherché')
  assert.equal(publicCard?.wantedUnits, 2)
  assert.equal(publicCard?.canAccept, true)
  assert.equal((await desk(other))?.publicOffers.find(({ id }) => id === request.id)?.canAccept, false)
  await assert.rejects(play(seller, { operation: 'accepter', id: request.id, objet: unsuitable.item }), { code: 'contrepartie' })
  await pool().query('UPDATE people SET published=false WHERE id=$1', [seller.person])
  await assert.rejects(play(seller, { operation: 'accepter', id: request.id, objet: wanted.item }), { code: 'marché' })
  await pool().query('UPDATE people SET published=true WHERE id=$1', [seller.person])

  const supply = { operation: 'accepter', id: request.id, objet: wanted.item }
  assert.deepEqual(await Promise.all([play(seller, supply), play(seller, supply)]), ['acceptée', 'acceptée'])
  assert.equal(await money(buyer.person), 2)
  assert.equal(await money(seller.person), 15)
  assert.equal((await one(pool(), 'SELECT quantity FROM possessions WHERE id=$1', [wanted.item]))?.quantity, 1)
  assert.deepEqual(await one(pool(), `SELECT p.owner,p.quantity,m.author,m.recipient FROM possession_trades t
    JOIN possessions p ON p.id=t.sender_received_item JOIN political_messages m ON m.id=t.message WHERE t.id=$1`,
  [request.id]), { owner: buyer.person, quantity: 2, author: buyer.id, recipient: seller.id })

  const withdrawn = { ...request, id: randomUUID(), credits: '2' }
  await play(buyer, withdrawn)
  assert.equal(await money(buyer.person), 0)
  await play(buyer, { operation: 'retirer', id: withdrawn.id })
  assert.equal(await money(buyer.person), 2)
  assert.equal(await money(seller.person), 15)
  await checkBooks(pool(), 1)
})

test('Le cycle suivant accueille les échanges en cours et libère une échéance révolue une seule fois', async () => {
  const { seller, buyer } = await players()
  const item = await stock(seller.person, 4, 'Traité livré au prochain cycle')
  const open = sale(item.item, buyer.person)
  const expired = { id: randomUUID(), operation: 'proposer', mode: 'cadeau-crédits', destinataire: buyer.person, credits: '4' }
  await play(seller, open)
  await play(seller, expired)
  await transaction(async (db) => {
    await db.query('ALTER TABLE possession_trades DISABLE TRIGGER possession_trade_terms_immutable')
    await db.query(`UPDATE possession_trades SET created_at=statement_timestamp()-interval '8 days',
      expires_at=statement_timestamp()-interval '1 day' WHERE id=$1`, [expired.id])
    await db.query('ALTER TABLE possession_trades ENABLE TRIGGER possession_trade_terms_immutable')
    await configureIndividualModule(db, staff, { module: 'possessions', actif: 'non' })
    await db.query("UPDATE eco_cycles SET state='publié' WHERE number=1")
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(2,'ouvert')")
    await snapshotIndividualModules(db, 2)
    assert.equal(await expirePossessionTrades(db, 2), 1)
    assert.equal(await expirePossessionTrades(db, 2), 0)
  })
  const current = await desk(buyer)
  assert.equal(current?.canOffer, false)
  assert.equal(current?.offers.find(({ id }) => id === expired.id)?.state, 'expirée')
  assert.equal(await money(seller.person), 9)
  await assert.rejects(play(buyer, { id: open.id, operation: 'accepter' }), { code: 'cycle' })
  assert.equal(await play(buyer, { id: open.id, operation: 'accepter' }, 2), 'acceptée')
  assert.equal(await play(buyer, { id: open.id, operation: 'accepter' }, 2), 'acceptée')
  assert.equal(await money(seller.person), 14)
  assert.equal(await money(buyer.person), 3)
  await checkBooks(pool(), 2)
})
