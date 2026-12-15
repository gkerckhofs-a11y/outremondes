import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { one, pool, transaction } from '../lib/db'
import { possessionAction } from '../lib/possessions'
import { possessionQrAction } from '../lib/possession-qr'
import { possessionTradeAction } from '../lib/possession-trade'
import { configureIndividualModule } from '../lib/individual-modules'
import { installReferenceWorlds, migrate } from '../lib/setup'
import { installWelcome } from '../lib/welcome-catalogue'
import { amber, landFixture, publishStep } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>
const catalogue = [
  'possession_models', 'possession_model_versions', 'possessions',
  'possession_reservations', 'possession_movements', 'possession_qr_labels',
  'possession_trades', 'pro_contract_deliveries',
]
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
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

async function migratedDatabase(last = Infinity) {
  const instance = await startCluster()
  const db = new pg.Pool({ connectionString: instance.url })
  await db.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
  for (const name of (await readdir('migrations')).filter(f => f.endsWith('.sql') && Number(f.slice(0, 3)) <= last).sort()) {
    await db.query(await readFile('migrations/' + name, 'utf8'))
    await db.query('INSERT INTO migrations(name) VALUES($1)', [name])
  }
  await db.query("INSERT INTO campaign(kind) VALUES('test')")
  await installReferenceWorlds(db)
  await installWelcome(db)
  return { db, close: async () => { await closeTestPool(db); await instance.stop() } }
}

test('La restauration du pilote A prépare un registre B vide et conserve les données antérieures', async () => {
  const prior = await migratedDatabase(23), target = await migratedDatabase(28)
  try {
    await prior.db.query("INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('migration@example.test','Compte de recette','essai','pilote',true)")
    const copy = await snapshot(prior.db)
    await restore(target.db, copy)
    const result = await snapshot(target.db)
    assert.deepEqual(result.data.accounts, copy.data.accounts)
    for (const table of catalogue) assert.deepEqual(result.data[table], [], table)
  } finally {
    await prior.close()
    await target.close()
  }
})

test('La restauration du pilote B prépare les tables de voyage et d’exploration', async () => {
  const prior = await migratedDatabase(28), target = await migratedDatabase()
  try {
    await prior.db.query(`WITH account AS (
      INSERT INTO accounts(email,alias,hash,terms,verified)
      VALUES('migration-b@example.test','Régie de recette','essai','pilote',true) RETURNING id
    ) INSERT INTO individual_module_settings(module,enabled,parameters,updated_by)
      SELECT 'possessions',true,'{}',id FROM account`)
    const copy = await snapshot(prior.db)
    await restore(target.db, copy)
    const result = await snapshot(target.db)
    assert.deepEqual(result.data.individual_module_settings, copy.data.individual_module_settings)
    for (const table of ['civil_locations', 'civil_journeys', 'exploration_sites', 'exploration_site_versions',
      'exploration_site_access', 'individual_expeditions', 'individual_expedition_choices', 'individual_expedition_shares'])
      assert.deepEqual(result.data[table], [], table)
  } finally {
    await prior.close()
    await target.close()
  }
})

test('La sauvegarde restaure les lots issus de divisions, les QR, les offres, les missives et le registre financier', async () => {
  const { staff, lord, other } = fixture
  const modele = randomUUID(), objet = randomUUID(), id = randomUUID()
  await pool().query('UPDATE people SET published=true WHERE id=ANY($1::uuid[])', [[lord.person, other.person]])
  await transaction(async db => {
    await possessionAction(db, staff, { operation: 'créer-modèle', modele, nom: 'Fragment des Verrières', categorie: 'relique',
      description: 'Un fragment patiné.', rarete: 'Rare', empilable: 'oui', legalite: 'licite', cessible: 'oui' })
    await possessionAction(db, staff, { operation: 'publier-modèle', modele, version: '1', revision: '1' })
    await possessionAction(db, staff, { operation: 'attribuer', objet, modele, version: '1', personnage: lord.person,
      quantite: '4', identifie: 'oui', provenance: 'Recette inscrite par la régie de ' + amber, condition: 'Intact', cycle: '1' })
    await possessionQrAction(db, lord, { operation: 'émettre', portée: 'public', possession: objet, cycle: '1' })
    await possessionTradeAction(db, lord, { operation: 'proposer', mode: 'cadeau', visibilite: 'privée', id, cycle: '1',
      destinataire: other.person, objet, quantite: '2', message: 'Échange avant la sauvegarde.' })
    await possessionTradeAction(db, other, { operation: 'accepter', id, cycle: '1' })
  })
  const source = await snapshot(pool()), target = await migratedDatabase()
  try {
    await restore(target.db, source)
    const restored = await snapshot(target.db)
    for (const table of [...catalogue, 'individual_cycle_modules', 'political_messages', 'eco_moves'])
      assert.deepEqual(restored.data[table], source.data[table], table)
    const received = await one(target.db, 'SELECT id,quantity FROM possessions WHERE parent_item=$1 AND owner=$2', [objet, other.person])
    assert.ok(received?.id)
    assert.equal(received.quantity, 2)
  } finally {
    await target.close()
  }
})

test('Le casting préserve une invitation historique et une réservation canonique acceptée à la restauration', async () => {
  for (const last of [130, 131, 168]) {
    const source = await migratedDatabase(last)
    try {
      const target = await migratedDatabase()
      try {
        const {id: issuer} = (await one<{id:string}>(source.db,`
          INSERT INTO accounts(email,alias,hash,terms,verified)
          VALUES('casting-archive@example.test','Régie de recette','essai','pilote',true) RETURNING id`))!
        await source.db.query(`INSERT INTO invitations(digest,house,issuer,email,expires)
          VALUES('ancienne-invitation','aelys',$1,'ancienne@example.test','2099-01-01T00:00:00Z')`,[issuer])
        if (last >= 131) {
          const {id: person} = (await one<{id:string}>(source.db,`
            INSERT INTO people(house,historical,state,sheet)
            VALUES('aelys',false,'distribution','{"nom":"Personnage de recette","vie":"vivant"}') RETURNING id`))!
          await source.db.query(`INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at,approved_by)
            VALUES('casting-archive','recette','[]','[]',now(),$1)`,[issuer])
          await source.db.query(`INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status)
            VALUES($1,'AE-ARCHIVE','casting-archive','aelys','{"vie":"vivant"}',$1,'réservé')`,[person])
          await source.db.query(`INSERT INTO invitations(digest,house,issuer,email,expires,canonical_role,canonical_accepted_at)
            VALUES('reservation-canonique','aelys',$1,'candidat@example.test','2099-01-01T00:00:00Z',$2,'2026-01-01T00:00:00Z')`,[issuer,person])
        }
        if (last === 168) await source.db.query('UPDATE invitations SET canonical_approved_by=issuer WHERE canonical_role IS NOT NULL')
        const original = await snapshot(source.db)
        await restore(target.db, original)
        const restored = await snapshot(target.db)
        assert.deepEqual(restored.data.invitations, original.data.invitations.map(row => ({
          canonical_role: null, canonical_accepted_at: null, canonical_approved_by: null, ...(row as object),
        })))
        assert.deepEqual(restored.data.dynasty_roles, original.data.dynasty_roles)
      } finally {
        await target.close()
      }
    } finally {
      await source.close()
    }
  }
})
