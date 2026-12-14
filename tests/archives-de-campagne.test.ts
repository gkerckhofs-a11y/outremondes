import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import pg from 'pg'
import { snapshot, restore } from '../lib/backup'
import { campaignExercise, exerciseLegion } from '../lib/campaign-exercise'
import { publishedCampaigns, readCampaignChapter } from '../lib/campaign-replay'
import { one, pool, transaction } from '../lib/db'
import { configureIndividualModule } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { a0,a1,amber,appoint,b0,b1,firstArmy,freeze,landFixture,opal,order,publishStep,simulate,warrant } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

test('L’exercice de Ronce enchaîne les trois verdicts du résolveur et conserve le titre du fief occupé',()=>{
  const chapters=campaignExercise()
  assert.deepEqual(chapters.map(c=>c.dispatches.find(e=>e.army===exerciseLegion)?.verdict),['victoire','statu quo','défaite'])
  assert.deepEqual(chapters[1].start,chapters[0].end)
  assert.deepEqual(chapters[2].start,chapters[1].end)
  assert.equal(chapters[0].start.find(w=>w.id==='ronce')?.controller?.id,'ordan')
  assert.equal(chapters[0].end.find(w=>w.id==='ronce')?.controller?.id,'valdrenn')
  assert.ok(chapters.every(c=>[c.start,c.end].every(frame=>frame.find(w=>w.id==='ronce')?.holder?.id==='ordan')))
  assert.equal(chapters[2].dispatches.find(e=>e.retreat)?.destination,'ilyne')
  assert.equal(chapters[2].end.find(w=>w.id==='ronce')?.controller?.id,'ordan')
  assert.ok(!JSON.stringify(chapters).includes('units'))
})

let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query('UPDATE houses SET listed=true WHERE id=ANY($1)',[[amber,opal]])
  await pool().query(`INSERT INTO world_editions(fief,house,author,version,name,capital,palace,story,rights,status)
    SELECT id,holder,$1,1,name,'Capitale','Palais','Histoire','Essai','publié' FROM fiefs WHERE id=ANY($2)`,[f.staff.id,[a0,a1,b0,b1]])
  await pool().query("INSERT INTO war_sites(fief,source) VALUES('acc-prevaine','Réserve de recette')")
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('Le cycle gelé ou simulé est privé, la publication conserve positions, titre et commandant au gel',async()=>{
  for (const module of ['cohortes','orbite']) await transaction(db=>configureIndividualModule(db,f.staff,{module,actif:'oui'}))
  await publishStep(f.staff,1,'ouvrir')
  await warrant(f.staff,amber,1)
  await appoint(f.lord,f.officer,f.deputy)
  await order(f.officer)
  await freeze(f.staff,1)
  assert.equal(await readCampaignChapter(pool(),1),null)
  await simulate(1,'publier')
  assert.deepEqual(await publishedCampaigns(pool()),[])
  assert.equal((await one(pool(),'SELECT public_arrival FROM war_freezes WHERE cycle=1'))?.public_arrival,null)
  await Promise.all([publishStep(f.staff,1,'publier'),publishStep(f.staff,1,'publier')])
  const chapter=await readCampaignChapter(pool(),1)
  assert.ok(chapter && !chapter.partial)
  assert.deepEqual(await publishedCampaigns(pool()),[1])
  const atStart=chapter.start.find(w=>w.id===a0)!, atEnd=chapter.end.find(w=>w.id===b1)!
  assert.equal(atStart.force?.commander,'Capitaine Astrée')
  assert.equal(atStart.force?.id,firstArmy(amber))
  assert.equal(chapter.start.find(w=>w.id===b1)?.controller?.id,opal)
  assert.equal(atEnd.controller?.id,amber)
  assert.equal(atEnd.holder?.id,opal)
  assert.equal(atEnd.force?.id,firstArmy(amber))
  assert.equal(chapter.end.filter(p=>p.orbital).length,9)
  assert.deepEqual(chapter.dispatches.find(e=>e.army===firstArmy(amber)),
    {army:firstArmy(amber),origin:a0,destination:b1,site:b1,retreat:false,verdict:'victoire'})
  const json=JSON.stringify(chapter)
  for(const key of ['instructions','dépôt','strength','forcesAdverses','pertes','impayées','acc-prevaine',f.officer.id])
    assert.ok(!json.includes(key),key)
  assert.ok(![...chapter.start,...chapter.end].some(w=>w.force?.squadrons!==undefined))
  await pool().query('UPDATE fiefs SET controller=holder WHERE id=$1',[b1])
  await pool().query("UPDATE war_groups SET display_name='Nom ultérieur' WHERE id=$1",[firstArmy(amber)])
  await pool().query("UPDATE houses SET name='Maison renommée' WHERE id=$1",[amber])
  assert.deepEqual(await readCampaignChapter(pool(),1),chapter)
})

async function freshDatabase(name:string) {
  await cluster.pg.createDatabase(name)
  const url=new URL(cluster.url)
  url.pathname='/'+name
  await promisify(execFile)(process.execPath,['--import','tsx','scripts/database.ts','migrate'],{
    env:{...process.env,DATABASE_URL:url.href},
  })
  return new pg.Pool({connectionString:url.href})
}

test('Une occupation de fief ducal sur la cible empêche la restauration',async()=>{
  const target=await freshDatabase('occupation_cible')
  try {
    await target.query("UPDATE fiefs SET controller='ordan' WHERE id='veyr'")
    await assert.rejects(restore(target,await snapshot(pool())), /base cible contient une configuration/)
    assert.equal((await one(target,"SELECT controller FROM fiefs WHERE id='veyr'"))?.controller,'ordan')
  } finally {await closeTestPool(target)}
})

test('Une restauration sur une base neuve reproduit chaque position et chaque issue publiées',async()=>{
  const original=await readCampaignChapter(pool(),1)
  assert.ok(original && !original.partial)
  const archive=await snapshot(pool()), recovered=await freshDatabase('archives_restaurees')
  try {
    await restore(recovered,archive)
    assert.deepEqual(await publishedCampaigns(recovered),[1])
    assert.deepEqual(await readCampaignChapter(recovered,1),original)
  } finally {await closeTestPool(recovered)}
})

test('Une sauvegarde parallèle dépourvue des colonnes de relecture conserve les cycles joués',async()=>{
  const source=await freshDatabase('archives_anciennes')
  let archive:Awaited<ReturnType<typeof snapshot>>
  const following='099-revision-pilote-de-recette.sql'
  try {
    await restore(source,await snapshot(pool()))
    await source.query('ALTER TABLE war_freezes DROP COLUMN public_departure,DROP COLUMN public_arrival')
    await source.query('DELETE FROM migrations WHERE name=$1',['041-archives-de-campagne.sql'])
    await source.query('INSERT INTO migrations(name) VALUES($1)',[following])
    archive=await snapshot(source)
  } finally {await closeTestPool(source)}
  const recovered=await freshDatabase('archives_mises_a_niveau')
  try {
    await recovered.query('INSERT INTO migrations(name) VALUES($1)',[following])
    await restore(recovered,archive)
    assert.deepEqual(await publishedCampaigns(recovered),[1])
    assert.equal((await readCampaignChapter(recovered,1))?.partial,true)
  } finally {await closeTestPool(recovered)}
})

test('Un retrait de publication masque le monde et les mouvements concernés, y compris dans les archives',async()=>{
  await pool().query("UPDATE world_editions SET status='archivé' WHERE fief=$1",[b1])
  const hidden=await readCampaignChapter(pool(),1)
  assert.ok(hidden && !JSON.stringify(hidden).includes(b1))
  assert.ok(!hidden.dispatches.some(e=>e.army===firstArmy(amber)))
  await pool().query('UPDATE houses SET listed=false WHERE id=$1',[opal])
  assert.ok(!JSON.stringify(await readCampaignChapter(pool(),1)).includes(opal))
})

test('Les cycles antérieurs restent consultables sans attribuer rétroactivement titres ou force terrestre',async()=>{
  await pool().query('UPDATE war_freezes SET public_departure=NULL, public_arrival=NULL WHERE cycle=1')
  await pool().query(`UPDATE war_reports SET result=jsonb_build_object('origine','meros','position','ronce','repli',null,'bataille',null) WHERE cycle=1 AND army=$1`,[firstArmy(amber)])
  const c=await readCampaignChapter(pool(),1)
  assert.ok(c?.partial)
  assert.deepEqual(c.start.map(w=>w.id),['meros','ronce'])
  assert.equal(c.start[0].force?.commander,null)
  assert.equal(c.end.find(w=>w.id==='ronce')?.force?.id,firstArmy(amber))
  assert.ok(c.end.every(w=>w.holder===null && w.controller===null && w.fort===null))
})

test('Un ancien rapport orbital restitue le trajet inscrit sans inventer des escadres ou un commandement',async()=>{
  await pool().query("INSERT INTO war_groups(id,house,depot,orbital) VALUES('flottille-archive',$1,$2,true)",[amber,a0])
  await pool().query("INSERT INTO war_reports(cycle,army,house,result) VALUES(1,'flottille-archive',$1,$2)",[amber,
    {orbital:true,origine:'meros',position:'solance',repli:null,bataille:null}])
  const chapter=await readCampaignChapter(pool(),1)
  assert.ok(chapter?.partial)
  const fleet=chapter.start.find(w=>w.id==='orbite/meros')?.force
  assert.ok(fleet)
  assert.equal(fleet.name,'Flottille')
  assert.equal(fleet.squadrons,undefined)
  assert.equal(fleet.commander,null)
  assert.deepEqual(chapter.dispatches.find(e=>e.army==='flottille-archive'),
    {army:'flottille-archive',origin:'orbite/meros',destination:'orbite/solance',site:null,retreat:false,verdict:null})
})
