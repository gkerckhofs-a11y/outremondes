import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { configureIndividualModule } from '../lib/individual-modules'
import {
  listPossessions, listTradeablePossessionModels, possessionAction, possessionForOwner,
  possessionHistory, releasePossession, reservePossession,
  staffPossessionModels, transferPossession,
} from '../lib/possessions'
import { migrate } from '../lib/setup'
import { landFixture, publishStep } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  fixture = await landFixture()
  await transaction(db => configureIndividualModule(db, fixture.staff, { module: 'possessions', actif: 'oui' }))
  await publishStep(fixture.staff, 1, 'ouvrir')
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

const action = (actor: Actor, f: Fields) => transaction(db => possessionAction(db, actor, f))
const template = {
  nom: 'Fragment d’Orvanite', categorie: 'composant-mineral', description: 'Un reflet de cuivre dans le cristal.',
  rarete: 'Peu courant', empilable: 'oui', legalite: 'licite', cessible: 'oui',
}
const version = (modele: string, revision = 1, n = 1) => ({ modele, version: String(n), revision: String(revision) })
const publish = (modele: string, revision = 1, n = 1) =>
  action(fixture.staff, { operation: 'publier-modèle', ...version(modele, revision, n) })
async function catalogue(overrides: Fields = {}) {
  const modele = randomUUID()
  await action(fixture.staff, { operation: 'créer-modèle', modele, ...template, ...overrides })
  await publish(modele)
  return modele
}
const mintFields = (modele: string, personnage: string, overrides: Fields = {}): Fields => ({
  operation: 'attribuer', objet: randomUUID(), modele, version: '1', personnage, quantite: '1',
  provenance: 'Don de la galerie de Solance', condition: 'Intact', identifie: 'oui', ...overrides,
})
async function mint(modele: string, personnage: string, overrides: Fields = {}) {
  const fields = mintFields(modele, personnage, overrides)
  await action(fixture.staff, fields)
  return fields.objet
}
test('La régie prépare des modèles versionnés et conserve la description des exemplaires déjà attribués', async () => {
  const { staff, member } = fixture, model = randomUUID()
  const create = { operation: 'créer-modèle', modele: model, ...template }
  await assert.rejects(action(member, create), { code: 'mandat_absent' })
  await assert.rejects(action(staff, { ...create, nom: 'Nacre noire' }), { code: 'possession-stratégique' })
  await action(staff, create)
  await action(staff, create)
  await assert.rejects(action(staff, { ...create, nom: 'Un modèle différent' }), { code: 'possession-référence' })
  await assert.rejects(mint(model, member.person), { code: 'possession-modèle' })
  await action(staff, { operation: 'sauver-modèle', ...version(model), ...template, nom: 'Cristal des Verrières' })
  await assert.rejects(publish(model), { code: 'possession-version' })
  await publish(model, 2)
  const old = await mint(model, member.person)
  await assert.rejects(pool().query('UPDATE possession_model_versions SET name=$2 WHERE model=$1', [model, 'Remplacement interdit']))
  await action(staff, { operation: 'sauver-modèle', ...version(model, 2), ...template, nom: 'Cristal du Levant', empilable: 'non' })
  const choices = (await staffPossessionModels(pool(), staff)).filter(row => row.id === model)
  assert.deepEqual(choices.map(row => [row.version, !!row.publishedAt]).sort(), [[1, true], [2, false]])
  assert.equal((await listTradeablePossessionModels(pool())).find(row => row.id === model)?.name, 'Cristal des Verrières')
  await assert.rejects(mint(model, member.person, { version: '2' }), { code: 'possession-modèle' })
  await publish(model, 1, 2)
  await assert.rejects(mint(model, member.person), { code: 'possession-modèle' })
  await assert.rejects(mint(model, member.person, { version: '2', quantite: '2' }), { code: 'possession-modèle' })
  assert.equal((await possessionForOwner(pool(), member.person, old))?.name, 'Cristal des Verrières')
  const current = await mint(model, member.person, { version: '2' })
  assert.equal((await possessionForOwner(pool(), member.person, current))?.name, 'Cristal du Levant')
})

test('La fiche privée masque un objet inconnu jusqu’à une identification séparée', async () => {
  const { staff, member, other } = fixture
  const model = await catalogue({ nom: 'Pierre confidentielle', illustration: '/art/sceau.webp', effets: 'Éveille le vitrail secret' })
  const item = await mint(model, member.person, { identifie: 'non', estimation: '700', sourceEstimation: 'Ancien expert' })
  const ownerView = await possessionForOwner(pool(), member.person, item)
  assert.equal(ownerView?.name, 'Objet non identifié')
  for (const key of ['model', 'category', 'illustration', 'estimate', 'effects', 'rarity', 'provenance', 'stackable'] as const)
    assert.equal(ownerView?.[key], null, key)
  assert.equal(ownerView?.canTransfer, false)
  assert.equal(await possessionForOwner(pool(), other.person, item), null)
  const { id: _opaqueId, ...privateFields } = ownerView!
  assert.doesNotMatch(JSON.stringify(privateFields), /Pierre confidentielle|sceau.webp|vit[rR]ail secret|700|Ancien expert/)
  await assert.rejects(transaction(db => reservePossession(db, { ref: randomUUID(), item, owner: member.person, quantity: 1 })),
    { code: 'possession-cession' })
  await action(staff, { operation: 'identifier', objet: item, motif: 'Expertise jouée auprès du greffe.' })
  const revealed = await possessionForOwner(pool(), member.person, item)
  assert.equal(revealed?.name, 'Pierre confidentielle')
  assert.equal(revealed?.estimate?.amount, 700)
  assert.equal(revealed?.estimate?.source, 'Ancien expert')
  assert.equal(revealed?.lastPrice, null)
  assert.equal(revealed?.model, model)
})

test('Les réservations concurrentes, leur restitution et le transfert partiel conservent le stock', async () => {
  const { staff, member, other, lord } = fixture
  const model = await catalogue()
  const fields = mintFields(model, member.person, { quantite: '5' })
  for (let i = 0; i < 2; i++) await action(staff, fields)
  const item = fields.objet
  await assert.rejects(action(staff, { ...fields, quantite: '7' }), { code: 'possession-référence' })
  const hold = { ref: randomUUID(), item, owner: member.person, quantity: 3 }
  const otherHold = { ...hold, ref: randomUUID() }
  const reserve = (input: typeof hold) => transaction(db => reservePossession(db, input))
  const results = await Promise.allSettled([reserve(hold), reserve(otherHold)])
  const won = results[0].status === 'fulfilled' ? hold : otherHold
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((await possessionForOwner(pool(), member.person, item))?.available, 2)
  await reserve(won)
  await assert.rejects(reserve({ ...won, quantity: 4 }), { code: 'possession-référence' })
  for (let i = 0; i < 2; i++) await transaction(db => releasePossession(db, won))
  assert.equal((await possessionForOwner(pool(), member.person, item))?.available, 5)

  const split = { ...hold, ref: randomUUID(), quantity: 2, recipient: other.person, price: 7 }
  await reserve(split)
  assert.equal((await possessionForOwner(pool(), member.person, item))?.reserved, 2)
  await assert.rejects(action(staff, { operation: 'retirer-objet', objet: item, etat: 'consumed', motif: 'Test' }),
    { code: 'possession-réservation' })
  const prepared = () => transaction(db => transferPossession(db, split))
  const transferred = await prepared()
  assert.notEqual(transferred, item)
  assert.equal(await prepared(), transferred)
  await assert.rejects(transaction(db => transferPossession(db, { ...split, recipient: lord.person })), { code: 'possession-référence' })
  const buyer = await possessionForOwner(pool(), other.person, transferred)
  const seller = await possessionForOwner(pool(), member.person, item)
  assert.equal(buyer?.available, 2)
  assert.equal(seller?.available, 3)
  assert.equal(buyer?.lastPrice?.amount, 7)
  assert.equal(buyer?.lastPrice?.quantity, 2)
  assert.equal(buyer?.estimate, null)
  assert.equal(buyer?.ownershipRevision, 1)
  assert.equal((await possessionHistory(pool(), other.person, transferred)).length, 1)
  assert.deepEqual(await possessionHistory(pool(), lord.person, transferred), [])
})

test('Un objet unique conserve son identifiant au transfert et change de révision de propriété', async () => {
  const { member, other, staff } = fixture
  const model = await catalogue({ nom: 'Médaillon des Verrières', categorie: 'prestige', empilable: 'non' })
  const item = await mint(model, member.person)
  const transfer = { ref: randomUUID(), item, owner: member.person, quantity: 1, recipient: other.person }
  await transaction(db => reservePossession(db, transfer))
  assert.equal(await transaction(db => transferPossession(db, transfer)), item)
  assert.equal(await possessionForOwner(pool(), member.person, item), null)
  assert.equal((await possessionForOwner(pool(), other.person, item))?.ownershipRevision, 2)
  await action(staff, { operation: 'retirer-objet', objet: item, etat: 'consumed', motif: 'Accessoire employé au banquet fictif' })
  assert.equal((await possessionForOwner(pool(), other.person, item))?.available, 0)
  assert.equal((await listPossessions(pool(), other.person)).find(p => p.id === item)?.status, 'consumed')
  assert.equal((await one(pool(), 'SELECT count(*)::int AS n FROM possession_movements WHERE item=$1 AND kind=$2', [item, 'transfer']))?.n, 1)
})

test('La restauration conserve le catalogue, les lots, les réservations et le journal immuable', async () => {
  const copy = await snapshot(pool()), target = await startCluster(), dest = new pg.Pool({ connectionString: target.url })
  try {
    await dest.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const filename of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
      await dest.query(await readFile('migrations/' + filename, 'utf8'))
      await dest.query('INSERT INTO migrations(name) VALUES($1)', [filename])
    }
    await dest.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(dest, copy)
    const restored = await snapshot(dest)
    for (const table of ['possession_models', 'possession_model_versions', 'possessions', 'possession_reservations', 'possession_movements']) {
      assert.ok(copy.data[table].length > 0)
      assert.deepEqual(restored.data[table], copy.data[table], table)
    }
  } finally {
    await closeTestPool(dest)
    await target.stop()
  }
})
