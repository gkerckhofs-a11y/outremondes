import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { snapshot } from '../lib/backup'
import { one, pool, transaction } from '../lib/db'
import { frontierAction, frontierGroups } from '../lib/frontier-groups'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Le registre des confins reste privé, versionné et sans effet stratégique', async () => {
  const instance = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND:'test', DATABASE_URL:instance.url })
  const db = pool()
  try {
    await migrate()
    const member = await makeFixtureActor('varkhan','Lecteur de recette')
    const staff = { ...member, elevated:true }
    const rival = { ...await makeFixtureActor('ordan','Tiers de recette'), elevated:true }
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
    const company = randomUUID()
    await db.query('INSERT INTO corsair_companies VALUES($1,$2,$3,15,1,2,2,24,$4)',
      [company,'Aile de recette','meros',staff.id])
    const id = randomUUID()
    const draft = { id, operation:'créer', nom:'Aile de recette', famille:'corsaires', compagnie:company, profil:'Notes réservées.' }
    await assert.rejects(frontierGroups(db,member), /mandat/u)
    await assert.rejects(frontierGroups(db,rival), /mandat/u)
    await assert.rejects(transaction(c=>frontierAction(c,member,draft)), /mandat/u)
    await assert.rejects(transaction(c=>frontierAction(c,staff,{...draft,famille:'pirates'})), /compagnie/u)
    await transaction(c=>frontierAction(c,staff,draft))
    await assert.rejects(transaction(c=>frontierAction(c,staff,draft)), /déjà enregistré/u)
    await assert.rejects(transaction(c=>frontierAction(c,staff,{...draft,id:randomUUID(),nom:'Autre nom'})), /déjà enregistré/u)
    const update = { ...draft, operation:'modifier', revision:'1', historique:'Service attesté.' }
    await transaction(c=>frontierAction(c,staff,update))
    await assert.rejects(transaction(c=>frontierAction(c,staff,update)), /a évolué/u)
    await transaction(c=>frontierAction(c,staff,{ id, operation:'archiver', revision:'2' }))
    const [[group],[existing]] = await frontierGroups(db,staff)
    assert.equal(group.archived,true)
    assert.equal(existing.id,company)
    assert.equal(group.corsair_company,company)
    assert.equal(group.profile,draft.profil)
    assert.equal(group.history,update.historique)
    assert.equal((await snapshot(db)).data.frontier_groups?.length,1)
    assert.equal(Number((await one(db,"SELECT count(*) n FROM events WHERE target=$1 AND action LIKE 'confins.%'",[id]))?.n),3)
    assert.equal(Number((await one(db,'SELECT count(*) n FROM corsair_commissions'))?.n),0)
    assert.equal(Number((await one(db,'SELECT count(*) n FROM eco_moves'))?.n),0)
    await transaction(c=>frontierAction(c,staff,{ id, operation:'rouvrir', revision:'3' }))
    assert.equal((await frontierGroups(db,staff))[0][0].archived,false)
  } finally {
    await closeTestPool(db)
    await instance.stop()
  }
})
