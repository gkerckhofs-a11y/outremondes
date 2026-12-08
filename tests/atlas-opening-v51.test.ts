import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { pool } from '../lib/db'
import { migrate } from '../lib/setup'
import { atlasOpeningPlan, auditAtlas, prepareAtlasVisibility } from '../scripts/audit-atlas-v51'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { warTable } from '../lib/war-table'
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
  for (const banner of new Set(plan.frontiers.map(world=>world.banner))) {
    const worlds=plan.frontiers.filter(world=>world.banner===banner)
    for (const purpose of ['accueil','expansion']) {
      const group=worlds.filter(world=>world.purpose===purpose)
      assert.equal(group.length,4)
      assert.equal(new Set(group.map(world=>world.profile)).size,4)
    }
  }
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
  await assert.rejects(prepareAtlasVisibility(), { code: 'atlas_conflit' })
  assert.equal((await pool().query('SELECT enabled FROM atlas_visibility_settings_v51')).rows[0].enabled, false)
  await pool().query('UPDATE welcome_worlds SET published=false WHERE fief=$1', [id])
  await pool().query("UPDATE atlas_reviews SET approved=false WHERE asset='p/'||$1", [id])
})

test('Le filtre fermé conserve l’Atlas actuel ; activé en recette, il masque les autres fiches', async () => {
  const before = await chartedWorlds(pool())
  assert.ok(before.length > 73)
  await prepareAtlasVisibility()
  const after = await chartedWorlds(pool())
  assert.equal(after.length, 73)
  const plan = atlasOpeningPlan()
  const hidden = before.find(w => !plan.selected.has(w.id) && !plan.historic.has(w.id))!
  assert.ok(hidden)
  assert.deepEqual(await chartedWorlds(pool(), hidden.id), [])
  assert.deepEqual(await publicWorlds(pool(), hidden.id), [])
  assert.equal((await pool().query('SELECT atlas_visible_v51($1) visible', [hidden.id])).rows[0].visible, false)
  assert.equal((await pool().query('SELECT atlas_visible_v51($1) visible', [[...plan.historic][0]])).rows[0].visible, true)
  const eligible = await pool().query('SELECT purpose,count(*)::int AS n FROM atlas_frontiers_v51 GROUP BY purpose ORDER BY purpose')
  assert.deepEqual(eligible.rows,[{purpose:'accueil',n:24},{purpose:'expansion',n:24}])
  const expansion = plan.frontiers.find(world=>world.purpose==='expansion')!
  const accueil = plan.frontiers.find(world=>world.purpose==='accueil')!
  assert.equal((await chartedWorlds(pool(),expansion.id))[0].status,'Zone d’expansion')
  assert.equal((await pool().query('SELECT atlas_accueil_v51($1) AS eligible',[expansion.id])).rows[0].eligible,false)
  assert.equal((await pool().query('SELECT atlas_accueil_v51($1) AS eligible',[accueil.id])).rows[0].eligible,true)
  const map = await warTable(pool(), null)
  assert.equal(map.worlds.length, 73)
  assert.ok(!map.worlds.some(w => w.id === hidden.id || w.id.startsWith('signal-')))
})

test('Un titre déjà acquis interdit de reclasser un monde en cible d’expansion',async()=>{
  const plan=atlasOpeningPlan()
  const expansion=plan.frontiers.find(world=>world.purpose==='expansion')!
  await pool().query('UPDATE fiefs SET holder=$2 WHERE id=$1',[expansion.id,expansion.banner])
  try {
    await assert.rejects(prepareAtlasVisibility(),{code:'atlas_conflit'})
  } finally {
    await pool().query('UPDATE fiefs SET holder=NULL WHERE id=$1',[expansion.id])
  }
})
