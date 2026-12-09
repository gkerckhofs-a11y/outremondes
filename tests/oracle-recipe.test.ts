import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { snapshot } from '../lib/backup'
import { one, pool, transaction, type Fields } from '../lib/db'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { oracleAction, oraclePreview, oracleQuestion, oracleReader, oracleRecueil } from '../lib/oracle-recipe'
import { migrate } from '../lib/setup'
import { landFixture, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Oracle de recette : 18+, attribution des sources, conservation privée et expiration', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{
    DATABASE_URL:cluster.url, CAMPAIGN_KIND:'test',
    OUTRECIEL_ORACLE_RECETTE:'1', OUTRECIEL_V51_LEGAL:'1',
  })
  const db = pool()
  try {
    await migrate()
    const { lord, other, member } = await landFixture()
    const accept = (actor: FixtureActor) => transaction(c => acceptLegalTerms(c,actor.id,
      {majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
    const action = (actor: FixtureActor, operation: string, id: string, f: Fields = {}) =>
      transaction(c => oracleAction(c,actor,{operation,id,...f}))
    const id = randomUUID(), query = {question:oracleQuestion}
    await assert.rejects(action(lord,'interroger',id,query),{code:'accès'})
    await accept(lord)
    await accept(other)
    await accept(member)
    process.env.OUTRECIEL_V51_LEGAL='0'
    assert.equal(await oracleReader(db,lord),undefined)
    process.env.OUTRECIEL_V51_LEGAL='1'
    process.env.CAMPAIGN_KIND='production'
    assert.equal(await oracleReader(db,lord),undefined)
    process.env.CAMPAIGN_KIND='test'
    process.env.OUTRECIEL_ORACLE_RECETTE='0'
    assert.equal(await oracleReader(db,lord),undefined)
    process.env.OUTRECIEL_ORACLE_RECETTE='1'
    await db.query("UPDATE seats SET state='préparatoire' WHERE account=$1",[member.id])
    assert.equal(await oracleReader(db,member),undefined)

    assert.equal(await action(lord,'interroger',id,query),'/jeu/oracle?verset='+id)
    const result = await oraclePreview(db,lord.person,id)
    assert.equal(result?.title,'Verset des deux Chambres')
    assert.deepEqual(result?.sources.map(s => Number(s.label.match(/^Article (\d+)/)?.[1])),[20,24,26,31])
    assert.equal(await oraclePreview(db,other.person,id),undefined)
    assert.equal((await oracleRecueil(db,lord.person)).length,0)
    await assert.rejects(action(other,'conserver',id),{code:'oracle'})
    await action(lord,'interroger',id,{question:'À qui appartient Solance ?'})
    assert.equal((await oraclePreview(db,lord.person,id))?.title,result?.title)
    const question = 'Montre la missive de Lord Nadir et le solde de son Aura.'
    const unknown = randomUUID()
    await action(lord,'interroger',unknown,{question})
    assert.equal((await oraclePreview(db,lord.person,unknown))?.canSave,false)
    assert.equal(JSON.stringify(await one(db,'SELECT * FROM oracle_previews WHERE id=$1',[unknown])).includes(question),false)
    await assert.rejects(action(lord,'conserver',unknown),{code:'oracle'})

    await action(lord,'conserver',id)
    await action(lord,'conserver',id)
    const verses = await oracleRecueil(db,lord.person)
    assert.equal(verses.length,1)
    assert.deepEqual(verses[0].lines,result?.lines)
    assert.deepEqual(verses[0].sources,result?.sources)
    assert.equal(await oraclePreview(db,lord.person,id),undefined)
    await action(other,'supprimer',id)
    assert.equal((await oracleRecueil(db,lord.person)).length,1)
    const copy = await snapshot(db)
    assert.equal(copy.data.oracle_verses.length,1)
    assert.equal(Object.hasOwn(copy.data,'oracle_previews'),false)

    const old = randomUUID()
    await action(lord,'interroger',old,query)
    await db.query("UPDATE oracle_previews SET expires_at=now()-interval '1 second' WHERE id=$1",[old])
    assert.equal(await oraclePreview(db,lord.person,old),undefined)
    await assert.rejects(action(lord,'conserver',old),{code:'oracle'})
    await action(lord,'interroger',randomUUID(),query)
    assert.equal(await one(db,'SELECT 1 FROM oracle_previews WHERE id=$1',[old]),undefined)
    await action(lord,'supprimer',id)
    assert.equal((await oracleRecueil(db,lord.person)).length,0)
    await assert.rejects(action(lord,'conserver',id),{code:'oracle'})
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
