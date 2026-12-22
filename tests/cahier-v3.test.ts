import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { migrate } from '../lib/setup'
import { one,pool,transaction } from '../lib/db'
import { available,houseAccount } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { fiscalAction,levyAmount } from '../lib/feudal-tax'
import { supplyOrProject } from '../lib/economy-orders'
import { staffEconomy } from '../lib/economy-cycle'
import { warAction } from '../lib/war-command'
import { formationExercise } from '../lib/formation-exercise'
import { warTable } from '../lib/war-table'
import { closeTestPool,startCluster } from './cluster'
import { a0,a1,amber,firstArmy,freeze,landFixture,opal,publishStep,simulate } from './campagne-terrestre'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Ouverture fiscale · hommage signé, mandat, bornes, concurrence, conservation et avis uniques',async()=>{
  for(const module of ['fiscalité','cohortes']) await transaction(db=>configureIndividualModule(db,f.staff,{module,actif:'oui'}))
  const clause='Le forfait féodal est plafonné à un crédit par fief.'
  await pool().query('UPDATE houses SET overlord=$2 WHERE id=$1',[opal,amber])
  await pool().query("INSERT INTO homages(house,version,overlord,clauses,decision,signer) VALUES($1,1,$2,$3,'accepté',$4)",[opal,amber,clause,f.lord.id])
  const recognize={operation:'reconnaître',vassal:opal,hommage:'1',plafond:'1',motif:clause}
  await assert.rejects(transaction(db=>fiscalAction(db,f.lord,recognize)),{code:'mandat_absent'})
  await transaction(db=>fiscalAction(db,f.staff,recognize))
  const policy={operation:'politique',vassal:opal,hommage:'1',taux:'1',debut:'1',version:'0',motif:'Acte de protection'}
  await assert.rejects(transaction(db=>fiscalAction(db,f.member,policy)),{code:'mandat'})
  await assert.rejects(transaction(db=>fiscalAction(db,f.lord,{...policy,taux:'2'})),{code:'clause'})
  await transaction(db=>fiscalAction(db,f.lord,policy))
  await assert.rejects(transaction(db=>fiscalAction(db,f.lord,policy)),{code:'version'})
  const result=await simulate(1,'ouvrir')
  assert.equal((await one(pool(),'SELECT count(*)::int n FROM fiscal_assessments'))!.n,0)
  const open=()=>transaction(db=>staffEconomy(db,f.staff,{operation:'ouvrir',cycle:'1',empreinte:result.hash}))
  await Promise.all([open(),open()])
  const bill=await one(pool(),'SELECT count(*)::int n,sum(levy)::int levy,sum(net)::int net FROM fiscal_assessments WHERE cycle=1 AND vassal=$1',[opal])
  assert.deepEqual(bill,{n:2,levy:2,net:7})
  assert.equal(await available(pool(),houseAccount(amber),'C')-await available(pool(),houseAccount(opal),'C'),4)
  assert.equal(levyAmount(0,1,1,false),0);assert.equal(levyAmount(4,1,1,true),0)
  await assert.rejects(transaction(db=>fiscalAction(db,f.lord,{...policy,version:'1'})),{code:'clause'})
  await transaction(db=>fiscalAction(db,f.lord,{...policy,debut:'2',version:'1',exemption:'2'}))
})
test('Cohortes · recrutement séparé du chantier, licenciement choisi, annulation du renfort après dissolution et exemption au cycle suivant',async()=>{
  const make=(model:string)=>transaction(db=>supplyOrProject(db,f.lord,{operation:'projet',cycle:'1',fief:a0,id:randomUUID(),modèle:model}))
  await make('légion/légion');await make('fortification/fortification')
  const chosen=await one(pool(),'SELECT id FROM war_units WHERE army=$1',[firstArmy(amber)])
  const choice={operation:'entretien',cycle:'1',groupe:firstArmy(amber),unite:chosen!.id,version:'0',choix:'licencier',priorite:'1'}
  await assert.rejects(transaction(db=>warAction(db,f.member,choice)),{code:'mandat'})
  await transaction(db=>warAction(db,f.lord,choice))
  await freeze(f.staff,1);await publishStep(f.staff,1,'publier')
  assert.equal((await one(pool(),'SELECT retired FROM war_units WHERE id=$1',[chosen!.id]))!.retired,'licenciement')
  assert.equal((await one(pool(),'SELECT place FROM war_groups WHERE id=$1',[firstArmy(amber)]))!.place,null)
  await publishStep(f.staff,2,'ouvrir')
  assert.equal((await one(pool(),'SELECT sum(levy)::int levy FROM fiscal_assessments WHERE cycle=2'))!.levy,0)
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM war_units u JOIN war_groups g ON u.army=g.id WHERE g.place=$1 AND u.retired IS NULL",[a0]))!.n,0)
  const cancelled=await one(pool(),"SELECT id,state,reason FROM eco_projects WHERE cycle=1 AND fief=$1 AND task='légion'",[a0])
  assert.equal(cancelled?.state,'écarté')
  assert.match(cancelled!.reason,/formation en station a changé/)
  assert.ok(!await one(pool(),'SELECT 1 FROM eco_operations WHERE id=$1',['ouvrage/'+cancelled!.id]))
  await assert.rejects(transaction(db=>warAction(db,f.lord,{...choice,groupe:firstArmy(opal),cycle:'2'})),{code:'groupe'})
})
test('Atlas · 12 Portes, réserves filtrées sur le serveur et absence de puissance dans la projection commune',async()=>{
  const publicView=await warTable(pool(),f.lord,false,true),staff=await warTable(pool(),f.staff,true)
  assert.equal(publicView.study,undefined);assert.equal(staff.study?.local.length,179);assert.equal(staff.study?.gates.length,4)
  assert.equal(publicView.links.length,12);assert.equal(staff.worlds.length,145)
  assert.equal(publicView.worlds.length,145)
  assert.equal(publicView.worlds.filter(w=>w.state==='inexplorée').length,24)
  assert.equal(new Set(publicView.worlds.map(w=>w.id)).size,145)
  assert.ok(!JSON.stringify(publicView).includes('acc-prevaine'))
  assert.ok(publicView.worlds.every(w=>w.counter?.strength===undefined))
  assert.ok(!publicView.worlds.some(w=>w.id===a1))
  await assert.rejects(warTable(pool(),f.lord,true),{code:'mandat'})
})

test('Carte officielle anonyme · catalogue, titres, contrôle et batailles publiées',async()=>{
  const db=await pool().connect()
  try {
    await db.query('BEGIN')
    await db.query("UPDATE welcome_worlds SET published=false WHERE fief='acc-aulneve'")
    await db.query("UPDATE eco_cycles SET state='publié' WHERE state<>'publié'")
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(990,'publié'),(991,'gelé')")
    const report=(cycle:number,lieu:string)=>db.query('INSERT INTO war_reports(cycle,army,house,result) VALUES($1,$2,$3,$4)',
      [cycle,firstArmy(amber),amber,{bataille:{lieu,verdict:'statu quo'},ordre:'ordre-confidentiel-du-test'}])
    await report(990,'selas');await report(991,'ilyne')
    await db.query("UPDATE fiefs SET holder='ordan',controller='ordan' WHERE id='ronce'")
    let view=await warTable(db,null)
    assert.equal(view.systems.length,9);assert.equal(view.links.length,12)
    assert.equal(view.worlds.find(w=>w.id==='acc-aulneve')?.name,'Aulnève')
    assert.equal(view.worlds.find(w=>w.id==='acc-aulneve')?.art,false)
    assert.equal(view.worlds.find(w=>w.id==='ronce')?.state,'possession')
    assert.equal(view.worlds.find(w=>w.id==='selas')?.stalemate,990)
    assert.equal(view.worlds.find(w=>w.id==='selas')?.state,'disputée')
    assert.equal(view.worlds.find(w=>w.id==='ilyne')?.state,'libre')
    assert.doesNotMatch(JSON.stringify(view),/acc-prevaine|Pr[ée]vaine|ordre-confidentiel-du-test|routes proposées/i)
    assert.equal(view.worlds.filter(w=>w.system==='Meros' && w.state==='inexplorée').length,4)
    await db.query("UPDATE fiefs SET controller='valdrenn' WHERE id='ronce'")
    view=await warTable(db,null)
    const occupied=view.worlds.find(w=>w.id==='ronce')!
    assert.equal(occupied.state,'disputée');assert.equal(occupied.holder,'ordan');assert.equal(occupied.controllerId,'valdrenn')
    await db.query("UPDATE eco_cycles SET state='publié' WHERE number=991")
    await db.query("UPDATE fiefs SET holder=NULL,controller=NULL WHERE id='ronce'")
    view=await warTable(db,null)
    assert.equal(view.worlds.find(w=>w.id==='ronce')?.state,'libre')
    assert.equal(view.worlds.find(w=>w.id==='selas')?.stalemate,null)
    assert.equal(view.worlds.find(w=>w.id==='ilyne')?.stalemate,991)
    await db.query("UPDATE welcome_worlds SET opening='ouvert' WHERE fief='acc-prevaine'")
    view=await warTable(db,null)
    assert.equal(view.worlds.length,145);assert.ok(view.worlds.some(w=>w.id==='acc-prevaine'))
    assert.equal(view.worlds.filter(w=>w.state==='inexplorée').length,23)
    await assert.rejects(warTable(db,null,true),{code:'mandat'})
  } finally {await db.query('ROLLBACK');db.release()}
})

test('Manœuvres · trois Maisons, six formations, passage et repli rejouables sans changer la carte officielle',async()=>{
  const publicBoard=await warTable(pool(),null)
  const real=structuredClone(publicBoard)
  const sentinel=publicBoard.worlds.find(w=>w.id==='selas')!
  sentinel.liege='SECRET DU SCÉNARIO HÔTE';sentinel.blockaded=true;sentinel.stalemate=555
  const saved=structuredClone(publicBoard)
  const start=formationExercise(publicBoard,'deploiement'),end=formationExercise(publicBoard,'bilan')
  assert.deepEqual(publicBoard,saved)
  assert.deepEqual(await warTable(pool(),null),real)
  const tally=(s:typeof start)=>s.drill.units.map(u=>[u.id,u.location,u.size])
  assert.deepEqual(tally(start),[
    ['legion-valdrenn','ilyne',3],['flotte-valdrenn','meros',3],['legion-ordan','ronce',2],
    ['flotte-ordan','orvane',2],['legion-sereim','nevane',2],['flotte-sereim','halys',2]])
  assert.deepEqual(tally(end),[
    ['legion-valdrenn','ronce',2],['flotte-valdrenn','meros',3],['legion-ordan','selas',1],
    ['flotte-ordan','orvane',2],['legion-sereim','nevane',2],['flotte-sereim','solance',2]])
  for (const scene of [start,end]) {
    assert.equal(scene.board.worlds.length,publicBoard.worlds.length)
    assert.equal(scene.board.worlds.filter(w=>w.counter).length,3)
    assert.equal(scene.board.orbitalZones.filter(z=>z.fleet).length,3)
    assert.equal(scene.board.worlds.filter(w=>w.state==='inexplorée').length,24)
    assert.doesNotMatch(JSON.stringify(scene),/SECRET DU SCÉNARIO HÔTE|acc-prevaine/)
    assert.deepEqual(scene.board.cycles,[]);assert.equal(scene.board.study,undefined)
    assert.ok(scene.board.worlds.every(w=>!w.counter?.sheet && !w.counter?.command && !w.blockaded && w.stalemate===null))
  }
  const ronce=end.board.worlds.find(w=>w.id==='ronce')!
  assert.equal(ronce.state,'disputée');assert.equal(ronce.holder,'ordan');assert.equal(ronce.counter?.houseId,'valdrenn')
  assert.deepEqual(formationExercise(publicBoard,'deploiement'),start)
})
