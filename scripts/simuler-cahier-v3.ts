import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { configureIndividualModule } from '../lib/individual-modules'
import { distributionAction } from '../lib/individual-distribution'
import { available, checkBooks, houseAccount } from '../lib/economy-ledger'
import { closeTestPool, startCluster } from '../tests/cluster'
import { migrate } from '../lib/setup'
import { one, pool, rows, transaction } from '../lib/db'
import { forecast, staffEconomy, type CycleStep } from '../lib/economy-cycle'

const size = Number(process.argv[2] || 30)
assert.ok([6,20,30,60,96,120].includes(size),'Échelle attendue : 6, 20, 30, 60, 96 ou 120 Maisons.')
const titled = Math.min(96,size)
const tax = !process.argv.includes('--sans-impot')
const cluster = await startCluster()
Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
try {
  await migrate()
  const actor = await transaction(async db => {
    const account = await one(db, "INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('regie@example.test','Régie de simulation','-','test',true) RETURNING id")
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [account!.id])
    await db.query(`INSERT INTO houses(id,name,state,mode) SELECT 'sim-'||i,'Essai '||i,'reconnu',
      CASE WHEN i%2=0 THEN 'Conservation' ELSE 'Expansion' END FROM generate_series(1,$1::int) i`, [size])
    await db.query(`INSERT INTO accounts(email,alias,hash,terms,verified)
      SELECT 'sim-'||i||'@example.test','Intendance '||i,'-','test',true FROM generate_series(1,$1::int) i`, [size])
    await db.query(`INSERT INTO people(account,house,state) SELECT id,split_part(email,'@',1),'actif'
      FROM accounts WHERE email LIKE 'sim-%'`)
    await db.query("INSERT INTO seats SELECT account,house,'actif',now() FROM people WHERE house LIKE 'sim-%'")
    await db.query(`INSERT INTO fiefs(id,name,system_name,kind,holder,controller,ancestral)
      SELECT 'fief-'||id,name,'Système synthétique','titré',id,id,id FROM houses WHERE id LIKE 'sim-%' AND substr(id,5)::int <= $1`, [titled])
    await db.query(`INSERT INTO acts(house,kind,actor,details) SELECT id,'reconnaissance',$1,'{}'
      FROM houses WHERE id LIKE 'sim-%'`, [account!.id])
    await db.query("INSERT INTO acts(house,kind,actor,details) SELECT holder,'investiture',$1,jsonb_build_object('planète',id) FROM fiefs WHERE holder LIKE 'sim-%'", [account!.id])
    await db.query(`INSERT INTO eco_world_records(fief,house,title_since,source,profile)
      SELECT 'fief-sim-'||i,'sim-'||i,now(),'Simulation annuelle isolée',
      (ARRAY['Agricole','Industriel','Minier rare','Mixte','Stratégique stérile'])[1+(i%5)] FROM generate_series(1,$1::int) i`, [titled])
    await db.query(`INSERT INTO grants(kind,beneficiary,goods,source)
      SELECT 'trésor',house,'{"crédits":6}'::jsonb,id::text FROM acts WHERE kind='reconnaissance'
      UNION ALL SELECT 'premier-fief',house,'{"vivres":4,"alliages":2,"Nacre":1,"légion":1}'::jsonb,id::text FROM acts WHERE kind='investiture'
      UNION ALL SELECT 'personnage',id::text,'{"crédits":3}'::jsonb,'Activation synthétique' FROM people WHERE house LIKE 'sim-%'`)
    const staff = { id: account!.id, elevated: true }
    await db.query(`INSERT INTO titles(house,person,act)
      SELECT a.house,p.id,a.id FROM acts a JOIN people p ON p.house=a.house WHERE a.kind='reconnaissance' AND p.house LIKE 'sim-%'`)
    // A chain of up to twelve levels, and a wide root. Worlds beyond the 96th founder slot remain in the queue.
    await db.query(`UPDATE houses h SET overlord='sim-' || CASE WHEN i<=12 THEN i-1 WHEN i%3=0 THEN 1 ELSE 2+i%10 END
      FROM generate_series(2,$1::int) i WHERE h.id='sim-'||i`,[size])
    await db.query(`INSERT INTO welcome_waitlist(house,banner,protected) SELECT 'sim-'||i,'valdrenn',true
      FROM generate_series($1::int+1,$2::int) i`,[titled,size])
    await db.query(`INSERT INTO homages(house,version,overlord,clauses,decision,signer)
      SELECT p.house,1,h.overlord,'Un crédit par fief productif','accepté',p.account
      FROM people p JOIN houses h ON h.id=p.house WHERE h.overlord LIKE 'sim-%'`)
    await db.query(`INSERT INTO fiscal_rights(vassal,homage,liege,ceiling,basis,registrar)
      SELECT house,1,overlord,1,clauses,$1 FROM homages WHERE house LIKE 'sim-%'`,[staff.id])
    await db.query(`INSERT INTO fiscal_policies(vassal,homage,revision,first_cycle,rate,exempt_until,reason,signer)
      SELECT r.vassal,1,1,1,1,CASE WHEN substr(r.vassal,5)::int%7=0 THEN 2 END,'Essai de forfait',p.account
      FROM fiscal_rights r JOIN people p ON p.house=r.liege`)
    await db.query(`INSERT INTO war_sites(fief,source) SELECT id,'Site militaire de simulation' FROM fiefs WHERE holder LIKE 'sim-%'`)
    for(const module of ['distribution','cohortes',...(tax?['fiscalité']:[])])
      await configureIndividualModule(db,staff,{module,actif:'oui'})
    return staff
  })
  const sample = await rows(pool(),"SELECT account,id,house FROM pro_players WHERE house IN ('sim-1','sim-2','sim-3','sim-4','sim-5') ORDER BY house")
  assert.equal(sample.length,5)
  let distributions=0
  for(let n=1;n<=26;n++) {
    for(const step of ['ouvrir','publier'] as CycleStep[]) {
      if(step==='publier')await transaction(db=>staffEconomy(db,actor,{operation:'geler',cycle:String(n)}))
      const report=await transaction(db=>forecast(db,n,step))
      const command={operation:step,cycle:String(n),empreinte:report.hash}
      await transaction(db=>staffEconomy(db,actor,command))
      if(n===1 || n===26)await transaction(db=>staffEconomy(db,actor,command))
      if(step==='ouvrir')for(const p of sample) {
        const funds=await available(pool(),houseAccount(p.house),'C')
        // One credit of allowance when the House can retain two credits for commitments.
        if(funds<3)continue
        const leader={id:p.account,elevated:false}, form={id:randomUUID(),cycle:String(n),version:'1',motif:'Allocation de la campagne de recette',['montant_'+p.id]:'1'}
        await transaction(async db=>{
          await distributionAction(db,leader,{...form,operation:'préparer'})
          await distributionAction(db,leader,{...form,operation:'confirmer'})
        })
        distributions++
      }
    }
    await checkBooks(pool(),n)
  }
  const metrics=await one(pool(),`SELECT
    (SELECT count(*)::int FROM eco_cycles WHERE state='publié') AS cycles,
    (SELECT coalesce(sum(levy),0)::int FROM fiscal_assessments) AS prelevements,
    (SELECT coalesce(sum(quantity),0)::int FROM eco_moves WHERE resource='C' AND operation LIKE 'impôt-féodal/%'
      AND debit LIKE 'maison:%' AND credit LIKE 'maison:%') AS reversements,
    (SELECT sum(total)::int FROM eco_balances WHERE owner LIKE 'maison:sim-%' AND resource='C') AS tresors,
    (SELECT sum(total)::int FROM eco_balances WHERE owner LIKE 'personne:%' AND resource='C') AS bourses,
    (SELECT count(*)::int FROM war_units WHERE retired IS NULL) AS cohortes_finales,
    (SELECT count(*)::int FROM eco_moves) AS ecritures,
    (SELECT count(*)::int FROM welcome_waitlist WHERE protected AND house LIKE 'sim-%') AS maisons_protegees_en_attente,
    (SELECT count(*)::int FROM fiscal_assessments f JOIN welcome_waitlist w ON w.house=f.vassal WHERE w.protected) AS avis_maisons_en_attente,
    (SELECT count(*)::int FROM fiscal_assessments f JOIN houses h ON h.id=f.vassal WHERE h.overlord<>f.liege) AS erreurs_lien_direct`)
  assert.equal(metrics!.cycles,26);assert.equal(metrics!.prelevements,metrics!.reversements)
  assert.equal(metrics!.maisons_protegees_en_attente,size-titled);assert.equal(metrics!.avis_maisons_en_attente,0)
  assert.equal(metrics!.erreurs_lien_direct,0); assert.equal(metrics!.bourses,3*size+distributions)
  console.log(JSON.stringify({maisons:size,fiefs:titled,en_attente:size-titled,fiscalite:tax,distributions,...metrics}))
} finally { await closeTestPool(pool()); await cluster.stop() }
