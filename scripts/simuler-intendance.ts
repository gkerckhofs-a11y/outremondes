import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { closeTestPool, startCluster } from '../tests/cluster'
import { migrate } from '../lib/setup'
import { one, pool, rows, transaction } from '../lib/db'
import { forecast, staffEconomy, type CycleStep } from '../lib/economy-cycle'

const cluster = await startCluster()
Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
try {
  await migrate()
  const actor = await transaction(async db => {
    const account = await one(db, "INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('regie@example.test','Régie de simulation','-','test',true) RETURNING id")
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [account!.id])
    await db.query(`INSERT INTO houses(id,name,state,mode) SELECT 'sim-'||i,'Essai '||i,'reconnu',
      CASE WHEN i%2=0 THEN 'Conservation' ELSE 'Expansion' END FROM generate_series(1,100) i`)
    await db.query(`INSERT INTO accounts(email,alias,hash,terms,verified)
      SELECT 'sim-'||i||'@example.test','Intendance '||i,'-','test',true FROM generate_series(1,100) i`)
    await db.query(`INSERT INTO people(account,house,state) SELECT id,split_part(email,'@',1),'actif'
      FROM accounts WHERE email LIKE 'sim-%'`)
    await db.query("INSERT INTO seats SELECT account,house,'actif',now() FROM people WHERE house LIKE 'sim-%'")
    await db.query(`INSERT INTO fiefs(id,name,system_name,kind,holder,controller,ancestral)
      SELECT 'fief-'||id,name,'Système synthétique','titré',id,id,id FROM houses WHERE id LIKE 'sim-%'`)
    await db.query(`INSERT INTO acts(house,kind,actor,details) SELECT id,'reconnaissance',$1,'{}'
      FROM houses WHERE id LIKE 'sim-%'`, [account!.id])
    await db.query("INSERT INTO acts(house,kind,actor,details) SELECT holder,'investiture',$1,jsonb_build_object('planète',id) FROM fiefs WHERE holder LIKE 'sim-%'", [account!.id])
    await db.query(`INSERT INTO eco_world_records(fief,house,title_since,source,profile)
      SELECT 'fief-sim-'||i,'sim-'||i,now(),'Simulation annuelle isolée',
      (ARRAY['Agricole','Industriel','Minier rare','Mixte','Stratégique stérile'])[1+(i%5)] FROM generate_series(1,100) i`)
    await db.query(`INSERT INTO grants(kind,beneficiary,goods,source)
      SELECT 'trésor',house,'{"crédits":6}'::jsonb,id::text FROM acts WHERE kind='reconnaissance'
      UNION ALL SELECT 'premier-fief',house,'{"vivres":4,"alliages":2,"Nacre":1,"légion":1}'::jsonb,id::text FROM acts WHERE kind='investiture'
      UNION ALL SELECT 'personnage',id::text,'{"crédits":3}'::jsonb,'Activation synthétique' FROM people WHERE house LIKE 'sim-%'`)
    return { id: account!.id, elevated: true }
  })
  const times: number[] = []
  for (let n = 1; n <= 26; n++) {
    const start = performance.now()
    for (const step of ['ouvrir', 'publier'] as CycleStep[]) {
      if (step === 'publier') await transaction(db => staffEconomy(db, actor, { operation: 'geler', cycle: String(n) }))
      const report = await transaction(db => forecast(db, n, step))
      await transaction(db => staffEconomy(db, actor, { operation: step, cycle: String(n), empreinte: report.hash }))
    }
    times.push(performance.now() - start)
  }
  const totals = await rows(pool(), `SELECT resource, sum(total)::int AS units FROM eco_balances
    WHERE owner NOT LIKE 'source:%' AND owner NOT LIKE 'puits:%' GROUP BY resource ORDER BY resource`)
  assert.deepEqual(Object.fromEntries(totals.map(t => [t.resource, t.units])), { C: 9220, V: 1040, A: 920, N: 280 })
  const stats = await one(pool(), `SELECT (SELECT count(*)::int FROM eco_operations) AS operations,
    (SELECT count(*)::int FROM eco_moves) AS lignes,(SELECT count(*)::int FROM eco_cycles WHERE state='publié') AS cycles`)
  const sorted = [...times].sort((a, b) => a - b)
  console.log(JSON.stringify({    
maisons: 100, ...stats, solde: totals, secondes: Number((times.reduce((a, b) => a + b) / 1000).toFixed(2)),
    mediane_cycle_ms: Math.round((sorted[12] + sorted[13]) / 2), maximum_cycle_ms: Math.round(sorted.at(-1)!)  
}, null, 2))
} finally { await closeTestPool(pool()); await cluster.stop() }
