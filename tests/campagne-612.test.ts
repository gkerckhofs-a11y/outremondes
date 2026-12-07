import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pool, transaction, one } from '../lib/db'
import { migrate } from '../lib/setup'
import { startCluster, closeTestPool } from './cluster'
import { landFixture, publishStep } from './campagne-terrestre'
import { installComplaintes, publicChants, editorialSettings } from '../lib/complaintes'
import { rumorAction } from '../lib/rumors'
import { configurePremium, pilotPremium } from '../lib/premium'
import { auctionAction, finishAuctions } from '../lib/auctions'
import { configureIndividualModule } from '../lib/individual-modules'
import { possessionAction } from '../lib/possessions'
import { available, post, personalAccount } from '../lib/economy-ledger'
let cluster: Awaited<ReturnType<typeof startCluster>>, f: Awaited<ReturnType<typeof landFixture>>
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  f = await landFixture()
  await pool().query(
    "INSERT INTO mandates(account,role) VALUES($1,'finance'),($1,'canon'),($1,'modération')",
    [f.staff.id],
  )
  await transaction((db) => configureIndividualModule(db, f.staff, { module: 'possessions', actif: 'oui' }))
  await publishStep(f.staff, 1, 'ouvrir')
})
after(async () => {
  if (cluster) {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
test('Les quatre éditions datées de 612 conservent leurs attributions et leur retrait après un redémarrage', async () => {
  await transaction(installComplaintes)
  const songs = await publicChants(pool())
  assert.equal(songs.length, 4)
  assert.ok(songs.every((x) => x.composed === 612 && x.evoked === 612 && x.body.includes('\n\n')))
  await pool().query('UPDATE works SET hidden=true WHERE id=$1', [songs[0].id])
  await transaction(installComplaintes)
  assert.equal((await publicChants(pool())).length, 3)
  await assert.rejects(
    transaction((db) => editorialSettings(db, f.member, { operation: 'retirer', id: randomUUID() })),
  )
})
test('Le pseudonyme du Courtisan est récurrent, la modération précède la lecture', async () => {
  await pool().query("UPDATE people SET profession='COURTISAN' WHERE id=$1", [f.member.person])
  const write = { operation: 'proposer', texte: 'Une lanterne brûle au palais.', signature: 'La Plume' }
  await assert.rejects(transaction((db) => rumorAction(db, f.officer, write)))
  await transaction((db) => rumorAction(db, f.member, write))
  await transaction((db) => rumorAction(db, f.member, { ...write, signature: 'Autre nom' }))
  assert.equal((await one(pool(), 'SELECT count(*)::int n FROM rumor_signatures'))?.n, 1)
  const r = await one(pool(), 'SELECT id,state FROM rumor_pages LIMIT 1')
  assert.equal(r?.state, 'soumis')
  await assert.rejects(transaction((db) => rumorAction(db, f.member, { operation: 'publier', id: r!.id })))
  await transaction((db) => rumorAction(db, f.staff, { operation: 'publier', id: r!.id }))
  await transaction((db) => rumorAction(db, f.staff, { operation: 'retirer', id: r!.id }))
  assert.equal((await one(pool(), "SELECT count(*)::int n FROM rumor_pages WHERE state='publié'"))?.n, 0)
})
test('Droits indépendants au cycle, grâce individuelle et maintien des mandats', async () => {
  const base = {
    cycle: '2',
    motif: 'Campagne de recette',
    confirmer: 'oui',
    operation: 'politique',
    regime: 'restreint',
  }
  assert.equal(await pilotPremium(pool(), 'individuel', f.member.id, 1), true)
  await assert.rejects(transaction((db) => configurePremium(db, f.member, { ...base, offre: 'maison' })))
  await transaction((db) => configurePremium(db, f.staff, { ...base, offre: 'maison' }))
  assert.equal(await pilotPremium(pool(), 'maison', 'essai-ambre', 1), true)
  assert.equal(await pilotPremium(pool(), 'maison', 'essai-ambre', 2), false)
  assert.equal(await pilotPremium(pool(), 'individuel', f.member.id, 2), true)
  await transaction((db) => configurePremium(db, f.staff, { ...base, offre: 'individuel' }))
  await transaction((db) =>
    configurePremium(db, f.staff, {
      ...base,
      operation: 'invitation',
      offre: 'individuel',
      titulaire: f.member.id,
      fin: '2',
    }),
  )
  assert.equal(await pilotPremium(pool(), 'individuel', f.member.id, 2), true)
  assert.equal(await pilotPremium(pool(), 'individuel', f.member.id, 3), false)
})
test('La vente réserve le lot, rembourse le premier enchérisseur et verse une seule fois la commission convenue', async () => {
  const model = randomUUID(),
    item = randomUUID(),
    id = randomUUID()
  await transaction(async (db) => {
    await db.query("UPDATE people SET published=true,profession='NEGOCIANT' WHERE id=$1", [f.officer.person])
    await possessionAction(db, f.staff, {
      operation: 'créer-modèle',
      modele: model,
      nom: 'Broche test',
      categorie: 'prestige',
      description: 'Ornement',
      rarete: 'Commune',
      empilable: 'non',
      legalite: 'licite',
      cessible: 'oui',
    })
    await possessionAction(db, f.staff, {
      operation: 'publier-modèle',
      modele: model,
      version: '1',
      revision: '1',
    })
    await possessionAction(db, f.staff, {
      operation: 'attribuer',
      objet: item,
      modele: model,
      version: '1',
      personnage: f.lord.person,
      quantite: '1',
      provenance: 'Recette',
      condition: 'Intact',
      identifie: 'oui',
    })
    for (const buyer of [f.member, f.other])
      await post(
        db,
        { id: 'essai/' + buyer.id, cycle: 1, kind: 'essai', label: 'Dotation de test', detail: {} },
        [{ asset: 'C', units: 20, from: 'source:essai', to: personalAccount(buyer.person) }],
      )
  })
  const fields = { id, cycle: '1' }
  await transaction((db) =>
    auctionAction(db, f.lord, {
      ...fields,
      operation: 'mandater',
      negociant: f.officer.person,
      objet: item,
      minimum: '5',
      commission: '10',
      heures: '1',
    }),
  )
  await assert.rejects(transaction((db) => auctionAction(db, f.member, { ...fields, operation: 'ouvrir' })))
  await transaction((db) => auctionAction(db, f.officer, { ...fields, operation: 'ouvrir' }))
  await transaction((db) => auctionAction(db, f.member, { ...fields, operation: 'enchérir', prix: '8' }))
  await transaction((db) => auctionAction(db, f.other, { ...fields, operation: 'enchérir', prix: '10' }))
  assert.equal(await available(pool(), personalAccount(f.member.person), 'C'), 20)
  const before = await available(pool(), personalAccount(f.officer.person), 'C')
  await transaction((db) => finishAuctions(db, 1))
  await transaction((db) => finishAuctions(db, 1))
  assert.equal(await available(pool(), personalAccount(f.officer.person), 'C'), before + 1)
  assert.equal(
    (await one(pool(), 'SELECT owner FROM possessions WHERE id=$1', [item]))?.owner,
    f.other.person,
  )
})
