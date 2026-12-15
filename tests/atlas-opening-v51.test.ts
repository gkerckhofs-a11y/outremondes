import portraits from '../data/portraits-mondes.json'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { one, pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { atlasOpeningPlan, auditAtlas, prepareAtlasVisibility } from '../scripts/audit-atlas-v51'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { warTable } from '../lib/war-table'
import { frontierDefenceAction, frontierDefences, simulateFrontierDefence } from '../lib/frontier-defence'
import { makeFixtureActor } from './campagne-terrestre'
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
  assert.deepEqual(new Set(Object.keys(portraits)),new Set(after.map(w=>w.id)))
  assert.equal(new Set(after.map(w=>w.record.geography)).size,73)
  for(const w of after) assert.equal(w.record.geography,portraits[w.id as keyof typeof portraits],w.name)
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

test('La Régie versionne et simule les cibles d’expansion sans modifier le plateau public',async()=>{
  const staff={...await makeFixtureActor('varkhan','Régie de la frontière'),elevated:true}
  const player=await makeFixtureActor('varkhan','Joueur de la frontière')
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
  const worlds=await frontierDefences(pool())
  assert.equal(worlds.length,24)
  const [expansion]=worlds
  const {frontiers}=atlasOpeningPlan()
  const accueil=frontiers.find(world=>world.purpose==='accueil')!
  const change={monde:expansion.id,force:'3',source:'Retours de la campagne de recette',version:'0'}
  const set=(actor:typeof staff,fields=change)=>transaction(db=>frontierDefenceAction(db,actor,fields))
  assert.deepEqual(simulateFrontierDefence(expansion).map(result=>result.losses),[1,1,0])
  await assert.rejects(set(player),{code:'mandat_absent'})
  await assert.rejects(set(staff,{...change,monde:accueil.id}),{code:'frontière'})
  await assert.rejects(set(staff,{...change,force:'4'}),{code:'résistance'})
  const fieldBefore=await one(pool(),'SELECT holder,controller,ancestral FROM fiefs WHERE id=$1',[expansion.id])
  const atlasBefore=await chartedWorlds(pool(),expansion.id)
  await set(staff)
  await assert.rejects(set(staff),{code:'version'})
  const updated=(await frontierDefences(pool())).find(world=>world.id===expansion.id)!
  assert.equal(updated.strength,3)
  assert.equal(updated.revision,1)
  assert.deepEqual(simulateFrontierDefence(updated).map(result=>result.control),[false,false,false])
  assert.deepEqual(await one(pool(),'SELECT holder,controller,ancestral FROM fiefs WHERE id=$1',[expansion.id]),fieldBefore)
  assert.deepEqual(await chartedWorlds(pool(),expansion.id),atlasBefore)
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
  await assert.rejects(set(staff,{...change,version:'1'}),{code:'cycle'})
  await pool().query("UPDATE eco_cycles SET state='publié' WHERE number=1")
  await set(staff,{...change,version:'1',force:'2'})
  assert.equal((await one(pool(),'SELECT count(*)::int AS n FROM frontier_defences_v51 WHERE world=$1',[expansion.id]))?.n,2)
})
