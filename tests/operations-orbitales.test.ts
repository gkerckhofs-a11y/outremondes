import {renderToReadableStream} from 'react-dom/server'
import {WarPalace} from '../ui/war-palace'
import {warAction} from '../lib/war-command'
import { houseBudgetForecast } from '../lib/house-budget-forecast'
import { orbitalOrderSheet, landingOrderSheet } from '../lib/orbital-order'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one, pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { available, houseAccount, post } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { supplyOrProject } from '../lib/economy-orders'
import { navalAction, porters } from '../lib/war-orbit'
import { readFile } from 'node:fs/promises'
import { installWelcome } from '../lib/welcome-catalogue'
import { installReferenceWorlds } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'
import { a0, a1, amber, b0, b1, firstArmy, freeze, landFixture, opal, publishStep, warrant } from './campagne-terrestre'
import { snapshot, restore } from '../lib/backup'
import pg from 'pg'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query("UPDATE fiefs SET system_name=CASE WHEN holder=$1 THEN 'Meros' ELSE 'Solance' END WHERE id=ANY($2)",[amber,[a0,a1,b0,b1]])
  await transaction(async db=>{
    for(const module of ['orbite','cohortes','gloire']) await configureIndividualModule(db,f.staff,{module,actif:'oui'})
    await post(db,{id:'dotation/scénario-orbital',cycle:null,kind:'essai',label:'Approvisionnement du scénario',detail:{}},[
      {asset:'C',units:20,from:'source:essai',to:houseAccount(amber)},
      {asset:'V',units:8,from:'source:essai',to:houseAccount(amber),fief:a0},
      {asset:'N',units:3,from:'source:essai',to:porters,fief:a0}])
  })
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Le chantier, l’escadre puis la projection utilisent les ouvertures et les écritures du cycle',async()=>{
  const project=(n:number,model:string,id=randomUUID())=>transaction(db=>supplyOrProject(db,f.lord,{operation:'projet',cycle:String(n),fief:a0,id,modèle:model+'/'+model}))
  await publishStep(f.staff,1,'ouvrir')
  await assert.rejects(project(1,'escadre'),{code:'projet'})
  const dock=randomUUID()
  await Promise.all([project(1,'chantier naval',dock),project(1,'chantier naval',dock)])
  await freeze(f.staff,1);await publishStep(f.staff,1,'publier');await publishStep(f.staff,2,'ouvrir')
  const ship=randomUUID()
  await Promise.all([project(2,'escadre',ship),project(2,'escadre',ship)])
  const prepared=await houseBudgetForecast(pool(),f.lord,amber)
  assert.ok(prepared?.forecast?.lines.some(l=>l.source==='renfort'&&l.asset==='C'&&l.cycle===3&&l.status==='conditionnel'))
  assert.equal(await houseBudgetForecast(pool(),f.other,amber),undefined)
  await freeze(f.staff,2);await publishStep(f.staff,2,'publier')
  const funded=await houseBudgetForecast(pool(),f.lord,amber)
  assert.ok(funded?.forecast?.lines.some(l=>l.source==='renfort'&&l.asset==='C'&&l.cycle===3&&l.status==='ferme'))
  await publishStep(f.staff,3,'ouvrir')
  const fleet='flottille-'+ship
  assert.equal((await one(pool(),'SELECT orbit FROM war_groups WHERE id=$1',[fleet]))?.orbit,'meros')
  assert.equal((await one(pool(),'SELECT count(*)::int n FROM war_units WHERE army=$1 AND retired IS NULL',[fleet]))?.n,1)
  await warrant(f.staff,amber,3,12)
  const admiral=await WarPalace({a:f.lord,q:{salon:'etat-major',formation:fleet,candidat:f.officer.person}})
  const html=await new Response(await renderToReadableStream(admiral)).text()
  assert.match(html,new RegExp('id="charge-'+fleet+'"[^>]*open'))
  assert.match(html.replaceAll('<!-- -->',''),/Amiral en poste/)
  assert.match(html,new RegExp('value="'+f.officer.id+'" selected'))
  const nomination={operation:'officiers',cycle:'3',groupe:fleet,version:'0',officier:f.officer.id,suppleant:f.deputy.id}
  await assert.rejects(transaction(db=>warAction(db,f.member,nomination)),{code:'mandat'})
  await transaction(db=>warAction(db,f.lord,nomination))
  assert.equal((await one(pool(),'SELECT officer FROM war_commands WHERE cycle=3 AND army=$1',[fleet]))?.officer,f.officer.id)
  const sheet=await orbitalOrderSheet(pool(),f.lord.id,fleet,3)
  assert.ok(sheet?.options.find(o=>o.action==='attaquer')?.targets.some(t=>t.id==='solance'))
  assert.equal(await orbitalOrderSheet(pool(),f.other.id,fleet,3),undefined)
  if(process.env.OUTRECIEL_V121_BROWSER){
    await pool().query("UPDATE houses SET listed=true WHERE id=$1",[amber])
    const {verifyOrbitalMap}=await import('./orbital-navigation')
    await verifyOrbitalMap(f.lord.id,{fleetLabel:'Flottille de Maison d’Ambre'})
  }
  const landing=await landingOrderSheet(pool(),f.lord.id,firstArmy(amber),3)
  assert.ok(landing?.options.find(o=>o.action==='attaquer')?.targets.some(t=>t.id===b1))
  assert.ok(landing?.options.find(o=>o.action==='attaquer')?.groups.some(g=>g.id===fleet))
  const fleetOrder={operation:'ordre',ordre:'transporter',cycle:'3',groupe:fleet,cible:b1,principal:firstArmy(amber),version:'0'}
  await assert.rejects(transaction(db=>navalAction(db,f.member,fleetOrder)),{code:'mandat'})
  const balance=await available(pool(),houseAccount(amber),'C')
  await transaction(db=>navalAction(db,f.lord,{...fleetOrder,brouillon:'oui'}))
  assert.equal((await one(pool(),'SELECT author,instructions FROM war_order_drafts WHERE army=$1',[fleet]))?.author,f.lord.id)
  assert.equal(await one(pool(),'SELECT 1 FROM war_orders WHERE cycle=3 AND army=$1',[fleet]),undefined)
  assert.equal(await available(pool(),houseAccount(amber),'C'),balance)
  const baseline=await houseBudgetForecast(pool(),f.lord,amber)
  const simulation=await houseBudgetForecast(pool(),f.lord,amber,true)
  assert.equal(baseline?.forecast?.lines.some(l=>l.status==='brouillon'),false)
  assert.equal(simulation?.forecast?.current.draft,-4)
  assert.equal(simulation?.forecast?.closing,baseline?.forecast?.closing)
  await transaction(db=>navalAction(db,f.lord,fleetOrder))
  assert.equal(await one(pool(),'SELECT 1 FROM war_order_drafts WHERE army=$1',[fleet]),undefined)
  await assert.rejects(transaction(db=>navalAction(db,f.lord,fleetOrder)),{code:'version'})
  await transaction(db=>navalAction(db,f.staff,{operation:'passage',cycle:'3',groupe:fleet,destination:'solance',depot:a0,actif:'oui'}))
  await transaction(db=>navalAction(db,f.lord,{operation:'embarquer',cycle:'3',groupe:firstArmy(amber),ordre:'attaquer',cible:b1,flottille:fleet,version:'0'}))
  if(process.env.OUTRECIEL_V121_BROWSER){
    const {verifyOrbitalMap}=await import('./orbital-navigation')
    await verifyOrbitalMap(f.lord.id,{embarked:firstArmy(amber)})
  }
  await freeze(f.staff,3)
  await Promise.all([publishStep(f.staff,3,'publier'),publishStep(f.staff,3,'publier')])
  assert.equal((await one(pool(),'SELECT place FROM war_groups WHERE id=$1',[firstArmy(amber)]))?.place,b1)
  assert.equal((await one(pool(),'SELECT orbit FROM war_groups WHERE id=$1',[fleet]))?.orbit,'meros')
  assert.equal((await one(pool(),'SELECT holder FROM fiefs WHERE id=$1',[b1]))?.holder,opal)
  assert.equal(await available(pool(),porters,'N',a0),2)
  assert.equal(await available(pool(),porters,'C'),3)
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM eco_moves WHERE resource='C' AND debit=$1 AND credit='puits:manœuvre' AND operation IN (SELECT id FROM eco_operations WHERE cycle=3)",[houseAccount(amber)]))?.n,1)
  const archive=await snapshot(pool())
  await cluster.pg.createDatabase('restauration')
  const url=cluster.url.replace(/postgres$/,'restauration'),target=new pg.Pool({connectionString:url})
  try {
    await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for(const name of archive.migrations){
      await target.query(await readFile('migrations/'+name,'utf8'))
      await target.query('INSERT INTO migrations(name) VALUES($1)',[name])
    }
    await target.query("INSERT INTO campaign(kind) VALUES('test')")
    await installReferenceWorlds(target);await installWelcome(target);await restore(target,archive)
    assert.equal(await available(target,porters,'N',a0),2)
    assert.equal((await one(target,'SELECT orbit FROM war_groups WHERE id=$1',[fleet]))?.orbit,'meros')
    assert.deepEqual((await snapshot(target)).data.war_passages,archive.data.war_passages)
  } finally {await closeTestPool(target)}
})

test('Un blocus publié cible le fret de la planète et disparaît si la flottille tient ensuite sa position',async()=>{
  await publishStep(f.staff,4,'ouvrir')
  // An enemy fief in the controlled orbital zone, with a supply depot in the same system.
  await pool().query("UPDATE fiefs SET system_name='Meros' WHERE id=$1",[b0])
  await warrant(f.staff,amber,4)
  const fleet=(await one(pool(),"SELECT id FROM war_groups WHERE orbit='meros'"))!.id
  const fields={operation:'ordre',ordre:'bloquer',cycle:'4',groupe:fleet,cible:b0,version:'0'}
  await assert.rejects(transaction(db=>navalAction(db,f.lord,{...fields,cible:a0})),{code:'blocus'})
  await transaction(db=>navalAction(db,f.lord,fields))
  await freeze(f.staff,4);await publishStep(f.staff,4,'publier')
  assert.equal((await one(pool(),'SELECT army FROM war_blockades WHERE cycle=4 AND fief=$1',[b0]))?.army,fleet)
  assert.equal(await available(pool(),porters,'N',a0),2)
  await publishStep(f.staff,5,'ouvrir');await freeze(f.staff,5);await publishStep(f.staff,5,'publier')
  assert.equal(await one(pool(),'SELECT 1 FROM war_blockades WHERE cycle=5'),undefined)
})
