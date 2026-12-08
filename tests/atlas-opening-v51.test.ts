import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { pool } from '../lib/db'
import { migrate } from '../lib/setup'
import { atlasOpeningPlan, auditAtlas } from '../scripts/audit-atlas-v51'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
})
after(async () => { if (cluster) { await closeTestPool(pool()); await cluster.stop() } })

test('La liste de départ correspond aux 25 historiques et 48 nouveaux mondes du catalogue', () => {
  const plan = atlasOpeningPlan()
  assert.deepEqual(plan.issues, [])
  assert.equal(plan.historic.size, 25)
  assert.equal(plan.selected.size, 48)
})

test('L’audit de recette relève toute publication déjà acquise hors de la liste de départ', async () => {
  const initial = await auditAtlas()
  assert.equal(initial.proposedHidden, 72)
  assert.equal(initial.readyForManualReview, true)
  const hidden = await pool().query(`SELECT f.id FROM fiefs f JOIN welcome_worlds w ON w.fief=f.id
    WHERE w.opening='réserve' ORDER BY f.id LIMIT 1`)
  assert.equal(hidden.rowCount, 1)
  const id = hidden.rows[0].id
  await pool().query('UPDATE welcome_worlds SET published=true WHERE fief=$1', [id])
  await pool().query("INSERT INTO atlas_reviews(asset,approved,reason) VALUES('p/'||$1,true,'publication antérieure') ON CONFLICT(asset) DO UPDATE SET approved=true", [id])
  const protectedReport = await auditAtlas()
  assert.equal(protectedReport.proposedHidden, 71)
  assert.equal(protectedReport.protectedOutsidePlan[0]?.id, id)
  assert.equal(protectedReport.readyForManualReview, false)
})
