import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { one, pool, transaction } from '../lib/db'
import { available, checkBooks, personalAccount } from '../lib/economy-ledger'
import { configureIndividualModule, individualModule } from '../lib/individual-modules'
import { listPossessions } from '../lib/possessions'
import { migrate } from '../lib/setup'
import { commissionFields, play, professionFixture } from './campagne-professions'
import { freeze, publishStep, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof professionFixture>>
const cycle = 2

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  fixture = await professionFixture()
  await transaction(db => configureIndividualModule(db, fixture.staff, { module: 'possessions', actif: 'oui' }))
  assert.equal(await individualModule(pool(), 'possessions', 1), null)
  await freeze(fixture.staff, 1)
  await publishStep(fixture.staff, 1, 'publier')
  await publishStep(fixture.staff, cycle, 'ouvrir')
  assert.ok(await individualModule(pool(), 'possessions', cycle))
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

async function stock(owner: FixtureActor, quantity: number) {
  const model = randomUUID(), item = randomUUID()
  await transaction(async (db) => {
    await db.query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)', [model, fixture.staff.id])
    await db.query(`INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,
      legal_status,transferable,published_at) VALUES($1,1,'Éditions de la complainte','manuscrit',
      'Copies destinées au commanditaire.','courante',true,'licite',true,statement_timestamp())`, [model])
    await db.query(`INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance)
      VALUES($1,$2,1,true,$3,$4,true,'Bon état','Lot de recette')`, [item, model, owner.person, quantity])
  })
  return item
}

async function signed(client: FixtureActor, options: { cycle?: number; significant?: boolean; collective?: boolean } = {}) {
  const id = randomUUID(), n = String(options.cycle ?? cycle)
  await play(client, commissionFields(id, fixture.listing, n, {
    prix: '1', portee: options.significant ? 'cycle' : 'ordinaire', compte: options.collective ? 'maison' : 'personnel',
  }))
  await play(fixture.artist, { operation: 'signer-commande', id, cycle: n, version: '1' })
  return id
}

const deliver = (id: string, item: string, quantity: number, n = cycle) => play(fixture.artist,
  { operation: 'livrer', id, cycle: String(n), version: '2', objet: item, quantite: String(quantity), preuve: 'La complainte est remise avec ses copies.' })
const receive = (client: FixtureActor, id: string, n = cycle) => play(client,
  { operation: 'recevoir', id, cycle: String(n), version: '3' })
const cancel = (client: FixtureActor, id: string, version: string) => play(client,
  { operation: 'annuler-commande', id, cycle: String(cycle), version })
const balance = (actor: FixtureActor) => available(pool(), personalAccount(actor.person), 'C')
const holding = async (actor: FixtureActor, item: string) => (await listPossessions(pool(), actor.person)).find(value => value.id === item)
const delivery = (id: string) => one(pool(), 'SELECT * FROM pro_contract_deliveries WHERE contract=$1', [id])

test('La commande ordinaire réserve un lot, le divise au règlement et refuse une seconde réception', async () => {
  const buyer = fixture.scholar, seller = fixture.artist
  const item = await stock(seller, 5)
  const paidBefore = await balance(buyer), receivedBefore = await balance(seller)
  const id = await signed(buyer)
  await deliver(id, item, 3)
  assert.equal((await holding(seller, item))?.available, 2)
  assert.equal(await holding(buyer, item), undefined)
  assert.equal(await balance(buyer), paidBefore - 1)
  assert.equal(await balance(seller), receivedBefore)

  const attempts = await Promise.allSettled([receive(buyer, id), receive(buyer, id)])
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  const received = (await delivery(id))!.received_item
  assert.notEqual(received, item)
  assert.equal((await holding(buyer, received))?.quantity, 3)
  assert.equal((await holding(seller, item))?.quantity, 2)
  assert.equal(await balance(buyer), paidBefore - 1)
  assert.equal(await balance(seller), receivedBefore + 1)
  const moves = await one(pool(), "SELECT count(*)::int n FROM possession_movements WHERE ref=(SELECT hold FROM pro_contract_deliveries WHERE contract=$1) AND kind='transfer'", [id])
  assert.equal(moves?.n, 1)
  await checkBooks(pool(), cycle)
})

test('La propriété, la réservation et la provenance des fonds sont contrôlées avant la livraison', async () => {
  const buyer = fixture.scholar, seller = fixture.artist
  const ownItem = await stock(seller, 4), otherItem = await stock(fixture.peer, 1)
  const id = await signed(buyer)
  await assert.rejects(deliver(id, otherItem, 1))
  await assert.rejects(deliver(id, ownItem, 5))
  assert.equal(await delivery(id), undefined)
  assert.equal((await holding(seller, ownItem))?.available, 4)

  const collective = await signed(fixture.lord, { collective: true })
  await assert.rejects(deliver(collective, ownItem, 1), { code: 'propriété' })
  await cancel(fixture.lord, collective, '2')

  await deliver(id, ownItem, 3)
  assert.equal((await holding(seller, ownItem))?.available, 1)
  const second = await signed(fixture.peer)
  await assert.rejects(deliver(second, ownItem, 2))
  assert.equal(await delivery(second), undefined)
  await cancel(fixture.peer, second, '2')
  await cancel(buyer, id, '3')
  assert.equal((await holding(seller, ownItem))?.available, 4)
  assert.equal((await delivery(id))!.received_item, null)
  await checkBooks(pool(), cycle)
})

test('La clôture livre la commande importante confirmée et libère la remise non réceptionnée', async () => {
  const seller = fixture.artist, buyer = fixture.scholar, lateBuyer = fixture.peer
  const dueItem = await stock(seller, 1), lateItem = await stock(seller, 1)
  const accepted = await signed(buyer, { significant: true })
  const expires = await signed(lateBuyer)
  await deliver(accepted, dueItem, 1)
  await deliver(expires, lateItem, 1)
  await receive(buyer, accepted)
  assert.equal((await holding(seller, dueItem))?.available, 0)
  assert.equal(await holding(buyer, dueItem), undefined)
  const credits = await balance(seller), lateCredits = await balance(lateBuyer)

  await freeze(fixture.staff, cycle)
  await publishStep(fixture.staff, cycle, 'publier')
  await publishStep(fixture.staff, cycle, 'publier')
  assert.equal((await delivery(accepted))!.received_item, dueItem)
  assert.equal((await holding(buyer, dueItem))?.quantity, 1)
  assert.equal((await holding(seller, lateItem))?.available, 1)
  assert.equal(await holding(lateBuyer, lateItem), undefined)
  assert.equal(await balance(seller), credits + 1)
  assert.equal(await balance(lateBuyer), lateCredits + 1)
  await checkBooks(pool(), cycle)
})

test('Le retrait d’un participant après le gel rend le bien et les crédits sans bloquer la clôture', async () => {
  const next = cycle + 1, seller = fixture.artist, buyer = fixture.scholar
  await publishStep(fixture.staff, next, 'ouvrir')
  const item = await stock(seller, 1)
  const paidBefore = await balance(buyer), receivedBefore = await balance(seller)
  const id = await signed(buyer, { cycle: next, significant: true })
  await deliver(id, item, 1, next)
  await receive(buyer, id, next)
  await freeze(fixture.staff, next)
  await pool().query('UPDATE accounts SET suspended=true WHERE id=$1', [buyer.id])
  await publishStep(fixture.staff, next, 'publier')
  assert.equal((await one(pool(), 'SELECT state FROM pro_contracts WHERE id=$1', [id]))?.state, 'expirée')
  assert.equal((await holding(seller, item))?.available, 1)
  assert.equal(await balance(buyer), paidBefore)
  assert.equal(await balance(seller), receivedBefore)
  await checkBooks(pool(), next)
})
