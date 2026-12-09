import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { one, pool, rows, transaction } from '../lib/db'
import { installReferenceWorlds, migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

test('Le pilote conserve ses autorisations et ses réglages Oracle à l’installation du Gouvernement', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  const db = pool()
  try {
    const all = (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()
    const previous = all.filter(name => !/^(116|117|118)-/.test(name))
    assert.equal(all.length - previous.length, 3)
    const account = await transaction(async client => {
      await client.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for (const name of previous) {
        await client.query(await readFile('migrations/' + name, 'utf8'))
        await client.query('INSERT INTO migrations(name) VALUES($1)', [name])
      }
      await client.query("INSERT INTO campaign(kind) VALUES('test')")
      await installReferenceWorlds(client)
      const fixture = await one(client, `INSERT INTO accounts(email,alias,hash,kind,terms)
        VALUES('administration@example.test','Régie d’essai','fixture','test','V0.4') RETURNING id`)
      await client.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [fixture!.id])
      await client.query("INSERT INTO approved_registrations(email,approved_by) VALUES('recrue@example.test',$1)", [fixture!.id])
      await client.query(`INSERT INTO oracle_budget_policies(version,mode,budget_cents,margin,daily_limit,
        monthly_limit,concurrency,changed_by,reason)
        VALUES(1,'suspendue',1000,20,5,20,3,$1,'Vérification de migration')`, [fixture!.id])
      return fixture!.id
    })
    await migrate()
    await migrate()
    assert.deepEqual((await rows(db, 'SELECT name FROM migrations ORDER BY name')).map(row => row.name), all)
    assert.equal((await one(db, "SELECT approved_by FROM approved_registrations WHERE email='recrue@example.test'"))?.approved_by, account)
    assert.ok(await one(db, "SELECT 1 FROM mandates WHERE account=$1 AND role='régie'", [account]))
    assert.equal((await one(db, 'SELECT mode FROM oracle_budget_policies WHERE version=1'))?.mode, 'suspendue')
    assert.deepEqual(await rows(db, 'SELECT document FROM imperial_appointments'), [])
    assert.deepEqual(await rows(db, 'SELECT id FROM oracle_verses'), [])
    assert.ok(await one(db, "SELECT 1 FROM pg_views WHERE viewname='approved_dynasties'"))
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
