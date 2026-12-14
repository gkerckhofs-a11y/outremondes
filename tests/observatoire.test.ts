import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { pool } from '../lib/db'
import { gates, systems } from '../lib/gate-network'
import { observatoryData } from '../lib/observatoire'
import { migrate } from '../lib/setup'
import { registeredSystemId } from '../lib/stellar-register'
import { chartSystem, sectorAnchor } from '../lib/territory-geometry'
import { warTable } from '../lib/war-table'
import { atlasOpeningPlan, prepareAtlasVisibility } from '../scripts/audit-atlas-v51'
import { a0, amber, professionFixture } from './campagne-professions'
import { startCluster, closeTestPool } from './cluster'

test('Observatoire impérial sur PostgreSQL isolé', async t => {
  const instance = await startCluster()
  Object.assign(process.env, {
    CAMPAIGN_KIND: 'test', DATABASE_URL: instance.url, OUTRECIEL_V51_COLLECTIVE: '1',
  })
  const db = pool()
  try {
    await migrate()
    await t.test('La projection conserve les emplacements sans exposer les signaux anonymes', async () => {
      const [chart, visible, result] = await Promise.all([
        warTable(db, null, false, true), chartedWorlds(db), observatoryData(db),
      ])
      assert.ok(chart.worlds.some(w => w.state === 'inexplorée'))
      assert.doesNotMatch(JSON.stringify(result), /signal-|Signal \d/)
      const known = new Set(visible.map(w => w.id))
      assert.deepEqual(new Set(result.atlas.flatMap(s => s.bodies.map(b => b.id))), known)
      for (const s of result.atlas) {
        const worlds = chart.worlds.filter(w => w.system === s.name)
        const expected = chartSystem(s.name, worlds, 1, 1).cells
          .filter(c => known.has(c.world.id)).map(c => [c.world.id, c.x, c.y])
        assert.deepEqual(s.bodies.map(b => [b.id, b.x, b.y]), expected)
      }
    })

    await prepareAtlasVisibility()
    await t.test('Les deux cartes et les fiches respectent le registre d’ouverture', async () => {
      const { historic, selected } = atlasOpeningPlan()
      const { atlas, gates: links } = await observatoryData(db)
      const bodies = atlas.flatMap(s => s.bodies)
      assert.deepEqual(new Set(bodies.map(b => b.id)), new Set([...historic, ...selected]))
      assert.deepEqual(links, gates.map(({ a, b }) => ({ a, b })))
      assert.deepEqual(atlas.map(s => s.id), systems.map(s => s.id))
      for (const s of atlas) {
        assert.ok(s.traced)
        assert.deepEqual(s.xy, sectorAnchor(s.name, false, { x: -1, y: -1 }))
        assert.deepEqual(s.mob, sectorAnchor(s.name, true, { x: -1, y: -1 }))
      }
      for (const b of bodies) {
        assert.deepEqual(Object.keys(b).sort(), [
          'biome', 'holder', 'houseImage', 'houseName', 'id', 'landscape', 'liegeName', 'name', 'resource', 'text', 'x', 'y',
        ])
        assert.ok(b.x > 0 && b.x < 1 && b.y > 0 && b.y < 1)
        assert.ok(b.name && b.biome && b.text && b.resource)
      }
      const ronce = bodies.find(b => b.id === 'ronce')!
      assert.equal(ronce.landscape, true)
      assert.match(ronce.text, /plateaux de Ronce/)
      assert.match(ronce.resource, /construction/)
      assert.match(bodies.find(b => b.id === 'acc-aulneve')!.resource, /rizières/)
    })

    const { staff, lord, lead } = await professionFixture()
    await t.test('Seules la titulaire publique et sa suzeraine directe publiée figurent sur les deux cartes', async () => {
      const image = randomUUID()
      const target = atlasOpeningPlan().frontiers.find(f => f.purpose === 'expansion')!.id
      const worlds = ['ronce', target]
      const liege = 'essai-ambre-suzeraine'
      const liegeName = 'Maison des Reflets'
      // Exercise both publicWorlds and the register fallback for an unedited world.
      assert.equal((await publicWorlds(db, 'ronce')).length, 1)
      assert.equal((await publicWorlds(db, target)).length, 0)
      await db.query("INSERT INTO houses(id,name,state,listed,overlord) VALUES($1,$2,'reconnu',true,'varkhan')", [liege, liegeName])
      await db.query("INSERT INTO media(id,owner,bytes) VALUES($1,$2,'test')", [image, staff.id])
      await db.query('UPDATE houses SET image=$1 WHERE id=$2', [image, amber])
      const checkTitles = async (hasHolder: boolean, hasLiege: boolean) => {
        const [charted, { atlas }] = await Promise.all([chartedWorlds(db), observatoryData(db)])
        const expected = hasHolder ? [amber, 'Maison d’Ambre', image] : [null, null, null]
        for (const id of worlds) {
          const notice = charted.find(w => w.id === id)!
          const planet = atlas.flatMap(s => s.bodies).find(w => w.id === id)!
          assert.equal(notice.liege, hasLiege ? liege : null)
          for (const w of [notice, planet]) {
            assert.deepEqual([w.holder, w.houseName, w.houseImage], expected)
            assert.equal(w.liegeName, hasLiege ? liegeName : null)
          }
        }
      }
      await checkTitles(false, false)
      await db.query('UPDATE fiefs SET holder=$1 WHERE id=ANY($2)', [amber, worlds])
      await checkTitles(true, false)
      await db.query('UPDATE houses SET overlord=$1 WHERE id=$2', [liege, amber])
      await checkTitles(true, true)
      await db.query('UPDATE houses SET listed=false WHERE id=$1', [liege])
      await checkTitles(true, false)
      await db.query("UPDATE houses SET listed=true,state='projet' WHERE id=$1", [liege])
      await checkTitles(true, false)
      await db.query("UPDATE houses SET state='historique' WHERE id=$1", [liege])
      await checkTitles(true, true)
      await db.query('UPDATE houses SET listed=false WHERE id=$1', [amber])
      await checkTitles(false, false)
    })

    await t.test('Seule la notice publiée ajoute le nouveau système, sans position ni Porte fictive', async () => {
      const expedition = randomUUID()
      const name = 'Système des Lueurs'
      const id = registeredSystemId(name)
      await db.query("INSERT INTO fiefs(id,name,system_name) VALUES('recette-lueur','Lueur',$1)", [name])
      await db.query(`INSERT INTO collective_expeditions_v51(id,leader,cycle,title,scenario,state,phase)
        VALUES($1,$2,1,'Mission achevée',$3,'retour',3)`, [expedition, lord.person, lead])
      await db.query(`INSERT INTO collective_missions_v51(expedition,world,stages,registrar,source)
        VALUES($1,$2,'["un","deux","trois"]',$3,'Dossier de recette')`, [expedition, a0, staff.id])
      await db.query(`INSERT INTO collective_discoveries_v51
        (expedition,world,system_name,kind,dossier,public_notice,recognized_at,recognized_by)
        VALUES($1,'recette-lueur',$2,'système','ARCHIVES PRIVÉES','Une nouvelle lumière.',now(),$3)`,
        [expedition, name, staff.id])
      const before = await observatoryData(db)
      assert.doesNotMatch(JSON.stringify(before), /Lueur|recette-lueur|ARCHIVES PRIVÉES/)
      await db.query('UPDATE collective_discoveries_v51 SET published_at=now() WHERE expedition=$1', [expedition])
      const after = await observatoryData(db)
      const added = after.atlas.find(s => s.id === id)!
      assert.ok(added && !added.traced)
      assert.equal(added.xy, null)
      assert.equal(added.mob, null)
      assert.equal(added.bodies.length, 1)
      assert.equal(added.bodies[0].text, 'Une nouvelle lumière.')
      assert.equal(added.bodies[0].biome, '')
      assert.equal(added.bodies[0].landscape, false)
      assert.deepEqual(after.gates, before.gates)
      assert.deepEqual(after.atlas.filter(s => s.id !== id), before.atlas)
      assert.doesNotMatch(JSON.stringify(after), /ARCHIVES PRIVÉES|Dossier de recette|Mission achevée/)
    })
  } finally {
    await closeTestPool(db)
    await instance.stop()
  }
})
