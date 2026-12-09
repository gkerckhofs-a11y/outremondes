import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { before, after, test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { awardAura } from '../lib/aura'
import { ownAuraRadiance, publishAuraRadiance, visibleAuraRadiance, visibleAuraRadiances } from '../lib/aura-radiance'
import { one, pool, rows, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { landFixture, amber, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>
before(async () => {
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  fixture=await landFixture()
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await pool().query('INSERT INTO aura_radiance_policies(version,thresholds) VALUES($1,$2)',
    ['recette-1',[10,25,50,100,200]])
  await transaction(db => awardAura(db,fixture.lord.person,25,'rayonnement/test','Attribution de recette'))
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(96,'publié')")
})
after(async () => { if(cluster) { await closeTestPool(pool()); await cluster.stop() } })

test('Publication réservée à la Régie, après clôture, idempotente et par catégorie', async () => {
  await assert.rejects(transaction(db=>publishAuraRadiance(db,fixture.lord,96,'recette-1')),
    {code:'mandat_absent'})
  await assert.rejects(transaction(db=>publishAuraRadiance(db,fixture.staff,97,'recette-1')),
    {code:'aura_cycle'})
  await transaction(db=>publishAuraRadiance(db,fixture.staff,96,'recette-1'))
  await transaction(db=>publishAuraRadiance(db,fixture.staff,96,'recette-1'))
  assert.equal((await one(pool(),'SELECT tier FROM aura_snapshots WHERE person=$1 AND cycle=96',
    [fixture.lord.person]))?.tier,'Influent')
  assert.deepEqual(((r)=>r && {tier:r.tier,nextThreshold:r.nextThreshold,pointsToNext:r.pointsToNext})(
    await ownAuraRadiance(pool(),fixture.lord,fixture.lord.person)),
    {tier:'Influent',nextThreshold:50,pointsToNext:25})
  await assert.rejects(ownAuraRadiance(pool(),fixture.member,fixture.lord.person),{code:'aura_accès'})
  assert.equal((await rows(pool(),'SELECT * FROM aura_radiance_batches WHERE cycle=96')).length,1)
  await assert.rejects(pool().query('UPDATE aura_snapshots SET tier=$1 WHERE cycle=96',['Discret']),
    /immuable/)
})

test('Un scrutin à l’Aura bloque la projection globale, même sans mise', async () => {
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(97,'publié')")
  const document=randomUUID(), poll=randomUUID()
  await pool().query(`INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,fingerprint)
    VALUES($1,'alliance',$2,'Proposition de recette','Un texte',$3,$4,'débat',$5)`,
    [document,fixture.lord.id,amber,opal,'c'.repeat(64)])
  await pool().query(`INSERT INTO political_polls(id,document,constituency,closes_at)
    VALUES($1,$2,$3,now()+interval '1 hour')`,[poll,document,amber])
  await pool().query(`INSERT INTO aura_poll_policies(poll,quorum_numerator,quorum_denominator,
    majority_numerator,majority_denominator,strict_majority,show_totals,rule_version)
    VALUES($1,1,2,1,2,true,false,'recette')`,[poll])
  await assert.rejects(transaction(db=>publishAuraRadiance(db,fixture.staff,97,'recette-1')),
    {code:'aura_scrutin_ouvert'})
  assert.equal(await one(pool(),'SELECT 1 FROM aura_snapshots WHERE cycle=97'),undefined)
  await pool().query("UPDATE political_polls SET result='rejeté' WHERE id=$1",[poll])
  await transaction(db=>publishAuraRadiance(db,fixture.staff,97,'recette-1'))
})

test('La fiche n’expose que le palier publié aux joueurs actifs et jamais aux visiteurs', async () => {
  assert.equal(await visibleAuraRadiance(pool(),null,fixture.lord.person),null)
  assert.equal(await visibleAuraRadiance(pool(),fixture.member,fixture.lord.person),undefined)
  await pool().query('UPDATE people SET published=true WHERE id=$1',[fixture.lord.person])
  await pool().query('UPDATE houses SET listed=true WHERE id=$1',[amber])
  const visible=await visibleAuraRadiance(pool(),fixture.member,fixture.lord.person)
  assert.deepEqual(Object.keys(visible??{}).sort(),['cycle','published_at','tier'])
  assert.equal(visible?.tier,'Influent')
  assert.deepEqual([...await visibleAuraRadiances(pool(),fixture.member,[fixture.lord.person,fixture.other.person])],
    [[fixture.lord.person,'Influent']])
  await pool().query('UPDATE accounts SET suspended=true WHERE id=$1',[fixture.member.id])
  assert.equal(await visibleAuraRadiance(pool(),fixture.member,fixture.lord.person),null)
  await pool().query('UPDATE accounts SET suspended=false WHERE id=$1',[fixture.member.id])
  await pool().query('UPDATE people SET published=false WHERE id=$1',[fixture.lord.person])
  assert.equal(await visibleAuraRadiance(pool(),fixture.member,fixture.lord.person),undefined)
})

test('Les 48 versets du Souffle restent textuellement inchangés', async () => {
  const book=JSON.parse(await readFile('data/books/monde-3.json','utf8'))
  const verses:string[]=[]
  const walk=(value:unknown):void=>{
    if(typeof value==='string' && /^(?:(?:I|II|III|IV), )?[1-4]\. /.test(value)) verses.push(value)
    else if(Array.isArray(value)) value.forEach(walk)
    else if(value && typeof value==='object') Object.values(value).forEach(walk)
  }
  walk(book)
  assert.equal(verses.length,48)
  assert.equal(createHash('sha256').update(verses.join('\n')).digest('hex'),
    'e7081cf42083db0dd578fcf7142221983717c432287e8c1773580849edc32d61')
})

test('La sauvegarde restaure la politique et les instantanés sans les republier', async () => {
  const copy=await snapshot(pool()), restored=await startCluster()
  const destination=new pg.Pool({connectionString:restored.url})
  try {
    await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for(const name of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
      await destination.query(await readFile('migrations/'+name,'utf8'))
      await destination.query('INSERT INTO migrations(name) VALUES($1)',[name])
    }
    await destination.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(destination,copy)
    const roundtrip=await snapshot(destination)
    for(const table of ['aura_radiance_policies','aura_radiance_batches','aura_snapshots'])
      assert.deepEqual(roundtrip.data[table],copy.data[table],table)
  } finally { await closeTestPool(destination); await restored.stop() }
})
