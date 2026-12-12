import test from 'node:test'
import assert from 'node:assert/strict'
import { pool, one } from '../lib/db'
import { migrate } from '../lib/setup'
import { palaceContext, palaceTabs, warHref } from '../lib/palace-routes'
import { closeTestPool, startCluster } from './cluster'
import { amber, appoint, firstArmy, freeze, landFixture, order, publishStep, warrant } from './campagne-terrestre'

test('Le palais conserve un onglet Salle de guerre et la continuité des routes militaires',()=>{
  assert.equal(palaceTabs.length,8)
  assert.equal(palaceContext('/jeu/ma-maison',new URLSearchParams('onglet=archives'),'aelys'),'archives')
  const target=new URL(warHref('rapports'),'http://example.test')
  assert.equal(palaceContext(target.pathname,target.searchParams,'aelys'),'guerre')
  assert.equal(palaceContext('/jeu/flottilles',new URLSearchParams(),'aelys'),'guerre')
  assert.equal(palaceContext('/jeu/politique',new URLSearchParams('vue=conseil&salon=guerre'),'aelys'),'guerre')
  assert.equal(palaceContext('/jeu/politique',new URLSearchParams('vue=conseil&salon=salle'),'aelys'),'conseil')
})

test('Un brouillon de légion est personnel, ne débite rien et ne déplace aucune unité',async()=>{
  const cluster=await startCluster()
  process.env.DATABASE_URL=cluster.url
  process.env.CAMPAIGN_KIND='test'
  const db=pool(), army=firstArmy(amber)
  try {
    await migrate()
    const {lord,other,staff,officer,deputy}=await landFixture()
    await publishStep(staff,1,'ouvrir')
    await warrant(staff,amber,1)
    await appoint(lord,officer,deputy)
    const ledger=()=>one(db,'SELECT count(*) n FROM eco_moves')
    const position=()=>one(db,'SELECT place FROM war_groups WHERE id=$1',[army])
    const before=[await ledger(),await position()]
    await assert.rejects(order(other,{operation:'brouillon'}))
    await order(officer,{operation:'brouillon'})
    assert.deepEqual([await ledger(),await position()],before)
    assert.equal((await one(db,'SELECT author FROM war_order_drafts'))!.author,officer.id)
    assert.equal(await one(db,'SELECT 1 FROM war_orders'),undefined)
    await order(officer)
    assert.equal(await one(db,'SELECT 1 FROM war_order_drafts'),undefined)
    assert.deepEqual([await ledger(),await position()],before)
    await freeze(staff,1)
    await assert.rejects(order(officer,{operation:'brouillon',version:'1'}))
  } finally {await closeTestPool(db);await cluster.stop()}
})
