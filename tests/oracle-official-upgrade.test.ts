import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { snapshot } from '../lib/backup'
import { one, pool, rows, transaction } from '../lib/db'
import { oracleEnabled } from '../lib/oracle-recipe'
import { installReferenceWorlds, migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

test('Le pilote conserve ses lignages en passant du schéma officiel au socle V5.1 avec l’Oracle', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, {
    DATABASE_URL: cluster.url,
    CAMPAIGN_KIND: 'test',
    OUTRECIEL_ORACLE_RECETTE: '0',
  })
  const db = pool()
  try {
    const all = (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()
    // 9e043edfb4ae2513b45a83943996e86f1cc4f093 avait livré les Lignages avant les lots V5.1.
    const official = all.filter(name => Number(name.slice(0, 3)) <= 51 ||
      name >= '111-' && name < '116-')
    assert.equal(official.length, 56)
    const fixture = await transaction(async client => {
      await client.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for (const name of official) {
        await client.query(await readFile('migrations/' + name, 'utf8'))
        await client.query('INSERT INTO migrations(name) VALUES($1)', [name])
      }
      await client.query("INSERT INTO campaign(kind) VALUES('test')")
      await installReferenceWorlds(client)
      const owner = await one(client, `INSERT INTO accounts(email,alias,hash,kind,terms)
        VALUES('duchesse@example.test','Duchesse d’essai','fixture','test','V0.4') RETURNING id`)
      const person = await one(client, `INSERT INTO people(account,house,published,state,sheet)
        VALUES($1,'ordan',true,'actif','{"nom":"Duchesse d’essai"}') RETURNING id`, [owner!.id])
      const partner = await one(client, `INSERT INTO people(historical,house,published,state,sheet)
        VALUES(true,'ordan',true,'historique','{"nom":"Compagnon d’essai"}') RETURNING id`)
      const union = await one(client, `INSERT INTO family(a,b,kind,proposed_by,state)
        VALUES(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid),'concubinage',$3,'reconnu') RETURNING id`,
      [person!.id, partner!.id, owner!.id])
      return { owner: owner!.id, person: person!.id, union: union!.id }
    })
    const before = await snapshot(db)
    assert.deepEqual(before.migrations, official)
    assert.equal(Object.hasOwn(before.data, 'oracle_verses'), false)

    await migrate()
    await migrate()
    assert.deepEqual((await rows(db, 'SELECT name FROM migrations ORDER BY name')).map(row => row.name), all)
    const after = await snapshot(db)
    for (const [table, id] of Object.entries({ accounts: fixture.owner, people: fixture.person, family: fixture.union })) {
      const match = (row: unknown) => (row as { id: string }).id === id
      const original = before.data[table].find(match)
      assert.ok(original)
      assert.deepEqual(after.data[table].find(match),
        table === 'people' ? { ...original as object, seeking_house: false } : original, table)
    }
    assert.deepEqual(after.data.oracle_verses, [])
    assert.equal(await oracleEnabled(db), false)
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
