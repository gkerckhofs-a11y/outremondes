import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { closeTestPool, startCluster } from './cluster'
import { restore, snapshot } from '../lib/backup'
import { one, rows } from '../lib/db'

test('V0.4 → V0.5 · sauvegarde avant migration, titres attestés, relecture, rejouabilité et restauration', async () => {
  const cluster = await startCluster(),
    legacy = new pg.Pool({ connectionString: cluster.url }),
    targets = [legacy]
  try {
    const migration = '005-noblesse-v05.sql',
      names = (await readdir('migrations')).filter((f) => f.endsWith('.sql')).sort()
    const sql = await readFile('migrations/' + migration, 'utf8')
    async function schema(db: pg.Pool, list: string[]) {
      await db.query(
        'CREATE TABLE migrations(name text PRIMARY KEY,applied_at timestamptz DEFAULT now())',
      )
      for (const name of list) {
        await db.query(await readFile('migrations/' + name, 'utf8'))
        await db.query('INSERT INTO migrations(name) VALUES($1)', [name])
      }
      await db.query("INSERT INTO campaign(kind) VALUES('test')")
    }
    await schema(
      legacy,
      names.filter((n) => n < migration),
    )
    const reg = randomUUID(),
      a = randomUUID(),
      b = randomUUID(),
      p = randomUUID(),
      q = randomUUID(),
      act = randomUUID()
    for (const id of [reg, a, b])
      await legacy.query(
        "INSERT INTO accounts(id,email,alias,verified,hash,terms) VALUES($1,$2,$3,true,'hash test','V0.4')",
        [id, id + '@example.test', id],
      )
    await legacy.query(
      "INSERT INTO houses(id,name,state,listed,founder) VALUES('ancienne','Ancienne','reconnu',true,$1)",
      [a],
    )
    for (const [person, account] of [
      [p, a],
      [q, b],
    ]) {
      await legacy.query(
        `INSERT INTO people(id,account,house,state,sheet,revision,profession,skills,rules,active_at,published)
        VALUES($1,$2,'ancienne','actif',$3,8,'DIPLOMATE',ARRAY['PROTOCOLE','CONTRATS','CHRONIQUE','HERALDIQUE'],'V0.4',now(),true)`,
        [
          person,
          account,
          {
            nom: person === p ? 'Lord ancien' : 'Cadet présumé',
            pronoms: 'Anciens pronoms privés',
            prétention: person === q ? 'Prétention ambiguë privée' : '',
          },
        ],
      )
      await legacy.query(
        "INSERT INTO sheet_versions(person,revision,sheet,state) SELECT id,4,sheet,'soumis' FROM people WHERE id=$1",
        [person],
      )
      await legacy.query("INSERT INTO seats(account,house,state) VALUES($1,'ancienne','actif')", [
        account,
      ])
    }
    // An invitation from a pre-V5.4 backup has no proposed job or mandate.
    await legacy.query(
      "INSERT INTO invitations(digest,house,issuer,email,expires) VALUES($1,'ancienne',$2,$3,now()+interval '7 days')",
      ['a'.repeat(64), a, 'invite@example.test'],
    )
    await legacy.query(
      "INSERT INTO acts(id,house,kind,actor,details) VALUES($1,'ancienne','reconnaissance',$2,'{}')",
      [act, reg],
    )
    await legacy.query("INSERT INTO titles(house,person,act) VALUES('ancienne',$1,$2)", [p, act])
    await legacy.query(
      "INSERT INTO family(a,b,kind,proposed_by,consent_a,consent_b,state) VALUES($1,$2,'union',$3,true,true,'reconnu')",
      [p, q, a],
    )
    await legacy.query(
      "INSERT INTO fiefs(id,name,system_name,holder,controller,ancestral) VALUES('monde','Monde','Système','ancienne','ancienne','ancienne')",
    )
    await legacy.query(
      "INSERT INTO grants(kind,beneficiary,goods,source) VALUES('trésor','ancienne',$1,$2)",
      [{ crédits: 6 }, act],
    )
    const before = await snapshot(legacy)
    assert.equal(before.campaign?.reference_rules, undefined)
    await legacy.query(sql)
    await legacy.query('INSERT INTO migrations(name) VALUES($1)', [migration])
    const after = await snapshot(legacy)
    for (const [table, oldRows] of Object.entries(before.data)) {
      const afterRows = after.data[table] as Record<string, unknown>[]
      assert.deepEqual(
        table === 'titles'
          ? afterRows.map(({ ended_at, ...t }) => {
              assert.equal(ended_at, null)
              return t
            })
          : afterRows,
        oldRows,
        table,
      )
    }
    const single = await rows(legacy, 'SELECT person,kind,source FROM nobility_recognitions')
    assert.deepEqual(single, [{ person: p, kind: 'TITLE', source: act }])
    assert.deepEqual(await rows(legacy, 'SELECT person,status FROM lineage_declarations'), [
      { person: q, status: 'LEGACY_REVIEW' },
    ])
    assert.deepEqual(await rows(legacy, "SELECT * FROM noble_lineages WHERE id='ancienne'"), [])
    await legacy.query(sql)
    assert.deepEqual(await snapshot(legacy), after)
    const identityMigration = '006-identite-rp.sql'
    const identitySql = await readFile('migrations/' + identityMigration, 'utf8')
    await legacy.query(identitySql)
    await legacy.query('INSERT INTO migrations(name) VALUES($1)', [identityMigration])
    const upgraded = await snapshot(legacy)
    assert.deepEqual(upgraded.data, after.data)
    assert.deepEqual(
      (await one(legacy, 'SELECT public_rp_identity(sheet) identity FROM people WHERE id=$1', [p]))
        ?.identity,
      {},
    )
    await legacy.query(identitySql)
    assert.deepEqual(await snapshot(legacy), upgraded)
    // Restore all three generations to separate, empty migrated targets.
    for (const [name, backup] of [
      ['restore_old', before],
      ['restore_new', after],
      ['restore_identity', upgraded],
    ] as const) {
      await cluster.pg.createDatabase(name)
      const dest = new pg.Pool({ connectionString: cluster.url.replace(/\/postgres$/, '/' + name) })
      targets.push(dest)
      await schema(dest, names)
      await restore(dest, backup)
      const recovered = await snapshot(dest)
      assert.equal(recovered.campaign?.reference_rules, 'V0.5')
      assert.deepEqual(recovered.migrations, names)
      for (const [table, data] of Object.entries(upgraded.data))
        if (table === 'houses' || table === 'fiefs') {
          const original = new Set(data.map((r: any) => r.id))
          assert.deepEqual(
            recovered.data[table].filter((r: any) => original.has(r.id)),
            data,
            table,
          )
        } else if (table === 'people') {
          assert.deepEqual(recovered.data[table], data.map(row => ({
            ...row as Record<string, unknown>, seeking_house: false,
          })), table)
        } else if (table === 'accounts') {
          assert.deepEqual(recovered.data[table], data.map(row => ({
            ...row as Record<string, unknown>, google_subject: null,
          })), table)
        } else if (table === 'seats') {
          // Migration 129 adds optional recruitment proposals. No rights or
          // issuer may be fabricated when restoring an older membership.
          assert.deepEqual(recovered.data[table], data.map(row => ({
            ...row as Record<string, unknown>, proposed_mandate: null, proposed_issuer: null,
          })), table)
        } else if (table === 'invitations') {
          // Older invitations stay ordinary: no role or consent is fabricated by migration 131.
          assert.deepEqual(recovered.data[table], data.map(row => ({
            ...row as Record<string, unknown>, proposed_job: null, proposed_mandate: null,
            canonical_role: null, canonical_accepted_at: null, canonical_approved_by: null,
          })), table)
        } else assert.deepEqual(recovered.data[table], data, table)
      assert.ok(recovered.data.political_seats.every((seat: any) => seat.holder === null))
      // Restoring pre-V5.4 data must not start a founding or public campaign.
      assert.deepEqual(
        await rows(dest, 'SELECT singleton,mode,changed_by FROM launch_v54'),
        [{ singleton: true, mode: 'legacy', changed_by: null }],
      )
      for (const [table, data] of Object.entries(recovered.data))
        if (!(table in upgraded.data))
          assert.equal(
            data.length,
            (
              { welcome_worlds: 120, reception_policies: 120, welcome_settings: 1, political_seats: 9, launch_v54: 1 } as Record<
                string,
                number
              >
            )[table] || 0,
            table,
          )
      assert.equal((await one(dest, 'SELECT rules FROM people WHERE id=$1', [p]))?.rules, 'V0.4')
      await assert.rejects(restore(dest, backup), /neuve/)
    }
  } finally {
    await Promise.all(targets.map(closeTestPool))
    await cluster.stop()
  }
})
