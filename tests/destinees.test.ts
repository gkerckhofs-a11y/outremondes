import { test } from 'node:test'
import assert from 'node:assert/strict'
import { transaction, one, pool, type Fields, type Actor } from '../lib/db'
import { destinyAction, domains, rights } from '../lib/destinees'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
import { startCluster, closeTestPool } from './cluster'
test('Destinées · délégation, validation, concurrence et confidentialité', async () => {
  const cluster = await startCluster()
  try {
    Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
    await migrate()
    const { lord, other, staff, member, deputy } = await landFixture()
    const call = (a: Actor, operation: string, f: Fields = {}) =>
      transaction((db) => destinyAction(db, a, { operation, ...f }))
    const domain = domains[0],
      title = 'Le sceau',
      access = { domain, account: member.id, access: 'animation' }
    await assert.rejects(call(member, 'acces', access))
    await call(staff, 'acces', access)
    await assert.rejects(call(member, 'creer', { domain: domains[1], title }))
    const dossier = (await call(member, 'creer', { domain, title })).split('=')[1]
    const move = (a: Actor, op: string, n: number, f: Fields = {}) =>
      call(a, op, { dossier, revision: String(n), ...f })
    const step = { title, scene: 'Scène', location: 'Porte', story: 'Secret', followup: 'Remise' }
    await assert.rejects(move(member, 'etape', 1, { ...step, mode: 'suite', ordinal: '1' }))
    for (const [i, mode] of ['collectif', 'suite', 'unique'].entries())
      await move(member, 'etape', i + 1, { ...step, mode, ordinal: String(i + 1) })
    await assert.rejects(move(member, 'soumettre', 1))
    await move(member, 'soumettre', 4)
    await assert.rejects(move(member, 'lancer', 5))
    const scan = async (a: Actor, k: number) =>
      call(a, 'lire', {
        code:
          'OC-' +
          (await one(pool(), 'SELECT token FROM destiny_steps WHERE dossier=$1 AND ordinal=$2', [
            dossier,
            k,
          ]))!.token,
      })
    await assert.rejects(scan(lord, 1))
    await move(staff, 'lancer', 5)
    await assert.rejects(scan(lord, 2))
    await scan(lord, 1)
    await scan(lord, 1)
    await scan(other, 1)
    await scan(lord, 2)
    assert.equal(
      (await Promise.allSettled([scan(other, 3), scan(lord, 3)])).filter((x) => x.status === 'fulfilled')
        .length,
      1,
    )
    assert.equal((await one(pool(), 'SELECT count(*)::int n FROM destiny_finds'))!.n, 4)
    await assert.rejects(move(staff, 'cloturer', 6))
    for (let i = 1; i <= 3; i++) await move(staff, 'effectuer', 5 + i, { ordinal: String(i) })
    await move(staff, 'cloturer', 9)
    await assert.rejects(scan(deputy, 1))
    await call(staff, 'acces', { ...access, access: 'lecture' })
    await assert.rejects(call(member, 'creer', { domain, title }))
    await call(staff, 'acces', { ...access, access: 'retirer' })
    assert.deepEqual((await rights(pool(), member)).visible, [])
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
