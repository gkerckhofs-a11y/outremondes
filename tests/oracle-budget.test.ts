import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { one, pool, transaction, type Fields } from '../lib/db'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { oracleBudgetOverview, reserveOracleSimulation } from '../lib/oracle-budget'
import { oracleAction, oracleBudgetAction, oracleRecueil } from '../lib/oracle-recipe'
import { migrate } from '../lib/setup'
import { landFixture, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Budget Oracle : quotas par compte, réservations concurrentes, panne et arrêt', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{
    DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',
    OUTRECIEL_ORACLE_RECETTE:'1',OUTRECIEL_V51_LEGAL:'1',
  })
  const db = pool()
  try {
    await migrate()
    const {staff,lord,other,officer,member} = await landFixture()
    for (const actor of [staff,lord,other,officer,member]) {
      await transaction(c=>acceptLegalTerms(c,actor.id,{majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
    }
    const admin = (f:Fields,actor:FixtureActor=staff) => transaction(c=>oracleBudgetAction(c,actor,f))
    const local = (f:Fields) => transaction(c=>oracleAction(c,lord,f))
    const ledger = async () => oracleBudgetOverview(db)
    const reserve = (actor:FixtureActor,id:string) => transaction(c=>reserveOracleSimulation(c,actor.id,id,'attente'))
    const setup = async (extra:Fields={}) => admin({
      operation:'paramétrer',version:String((await ledger()).policy.version),mode:'recette',budget:'1,00',
      journalier:'5',mensuel:'20',concurrence:'3',marge:'20',motif:'Séance de recette',...extra,
    })
    const simulate = (scenario:string,id=randomUUID())=>admin({operation:'simuler',scenario,id})

    assert.deepEqual([(await ledger()).policy.mode,(await ledger()).cap],['désactivée',8_000_000])
    await assert.rejects(simulate('réussite'),{code:'oracle_budget'})
    await assert.rejects(admin({operation:'suspendre'},lord),{code:'mandat_absent'})
    await assert.rejects(setup({budget:'10,01'}),{code:'oracle_budget'})
    const verse = randomUUID()
    await local({operation:'interroger',id:verse,question:'Comment devenir baronne ?'})
    await local({operation:'conserver',id:verse})
    assert.equal((await ledger()).usage.count,0)
    await setup({budget:'0,01',concurrence:'4'})
    await assert.rejects(setup({version:'0'}),{code:'oracle_budget'})

    // À 0,01 € et 20 % de marge, trois réservations de 2050 µ€ tiennent dans 8000 µ€.
    const queued = await Promise.allSettled([lord,other,officer,member].map(actor=>reserve(actor,randomUUID())))
    assert.equal(queued.filter(r=>r.status==='fulfilled').length,3)
    const reserved = await ledger()
    assert.equal(reserved.usage.pending,3)
    assert.equal(reserved.usage.reserved,6150)
    assert.equal(reserved.remaining,1850)
    const first = reserved.recent[0]
    await admin({operation:'rapprocher',id:first.id,decision:'non-facturée',motif:'Absence de débit confirmée'})
    await admin({operation:'rapprocher',id:first.id,decision:'facturée',motif:'Rejeu sans effet'})
    assert.equal((await ledger()).usage.spent,0)
    assert.equal((await ledger()).usage.reserved,4100)
    for (const row of (await ledger()).recent.filter(x=>x.actual===null)) {
      await admin({operation:'rapprocher',id:row.id,decision:'facturée',motif:'Mesures synthétiques reçues'})
    }
    assert.equal((await ledger()).usage.spent,3000)
    assert.equal((await ledger()).usage.reserved,0)

    await setup({budget:'1',concurrence:'1',journalier:'2',mensuel:'2'})
    const incident=randomUUID()
    await simulate('panne',incident)
    await simulate('panne',incident)
    await assert.rejects(simulate('panne'),{code:'oracle_budget'})
    await assert.rejects(reserve(member,randomUUID()),{code:'oracle_budget'})
    assert.equal((await ledger()).usage.pending,1)
    assert.equal((await ledger()).recent.find(x=>x.id===incident)?.state,'incertaine')
    const duringOutage = await snapshot(db)
    const recovered = await startCluster(), destination = new pg.Pool({connectionString:recovered.url})
    try {
      await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for (const migration of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
        await destination.query(await readFile('migrations/'+migration,'utf8'))
        await destination.query('INSERT INTO migrations(name) VALUES($1)',[migration])
      }
      await destination.query("INSERT INTO campaign(kind) VALUES('test')")
      await restore(destination,duringOutage)
      const replayed = await oracleBudgetOverview(destination)
      assert.equal(replayed.usage.reserved,2050)
      assert.equal(replayed.usage.pending,1)
      assert.equal(replayed.recent.find(x=>x.id===incident)?.state,'incertaine')
    } finally { await closeTestPool(destination); await recovered.stop() }

    const month=(await ledger()).usage.month
    await db.query(`UPDATE oracle_generation_ledger
      SET day=(month-interval '1 month')::date,month=(month-interval '1 month')::date
      WHERE id=$1`,[incident])
    assert.equal((await ledger()).usage.reserved,0)
    assert.equal((await ledger()).usage.pending,1)
    await admin({operation:'rapprocher',id:incident,decision:'facturée',motif:'Mesures tardives de recette'})
    assert.equal((await ledger()).usage.month,month)
    assert.equal((await ledger()).usage.spent,3000)
    assert.equal((await ledger()).recent.find(x=>x.id===incident)?.actual,1500)

    await simulate('échec-facturé')
    assert.equal((await ledger()).usage.errors,1)
    assert.equal((await ledger()).usage.spent,4500)
    const replay = randomUUID()
    await simulate('réussite',replay)
    await simulate('réussite',replay)
    await assert.rejects(simulate('réussite'),{code:'oracle_budget'})
    assert.equal((await ledger()).usage.spent,6000)
    await setup({journalier:'3',mensuel:'3'})
    const anomaly = randomUUID()
    await simulate('dépassement',anomaly)
    const final=await ledger()
    assert.equal(final.policy.mode,'suspendue')
    assert.equal(final.recent.find(x=>x.id===anomaly)?.state,'anomalie')
    assert.equal(final.recent.find(x=>x.id===anomaly)?.actual,3300)
    await assert.rejects(simulate('réussite'),{code:'oracle_budget'})
    await assert.rejects(local({operation:'interroger',id:randomUUID(),question:'Qu’est-ce que Solance ?'}),{code:'oracle_budget'})
    assert.equal((await oracleRecueil(db,lord.person)).length,1)
    await setup({mode:'désactivée'})
    await local({operation:'interroger',id:randomUUID(),question:'Qu’est-ce que Solance ?'})
    assert.equal((await oracleRecueil(db,lord.person)).length,1)

    const copy=await snapshot(db)
    assert.equal(copy.data.oracle_generation_ledger.length,7)
    assert.equal(Object.hasOwn(copy.data.oracle_generation_ledger[0] as object,'question'),false)
    assert.equal((await one(db,"SELECT count(*)::int count FROM oracle_budget_policies WHERE mode='suspendue'"))?.count,1)
  } finally { await closeTestPool(db); await cluster.stop() }
})
