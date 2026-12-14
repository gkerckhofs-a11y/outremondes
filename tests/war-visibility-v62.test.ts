import assert from 'node:assert/strict'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {registeredSystems,registeredSystemId,registeredSystemHref} from '../lib/stellar-register'
import {mayReadStrength,visibleStrength} from '../lib/war-visibility'
import {systems,shortestRoutes} from '../lib/gate-network'
import {warTable} from '../lib/war-table'
import {chartedWorlds} from '../lib/atlas'
import {pool,transaction,one} from '../lib/db'
import {configureIndividualModule} from '../lib/individual-modules'
import {migrate} from '../lib/setup'
import {landFixture,amber,opal,a0,a1,b0,b1,firstArmy,publishStep} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'

test('Le registre des systèmes reconnaît les découvertes sans inventer des liaisons',()=>{
 const name='Système des Verrières'
 const registered=registeredSystems([{system:'Meros'},{system:name},{system:name}])
 assert.equal(registered.length,systems.length+1)
 assert.equal(registeredSystemId('Meros'),'meros')
 const discovered=registered.find(s=>s.name===name)!
 assert.equal(discovered.traced,false)
 assert.equal(discovered.id,registeredSystemId(name))
 assert.equal(registeredSystemHref(name),'/atlas/systemes/'+discovered.id)
 assert.deepEqual(shortestRoutes('meros',discovered.id),[])
 assert.equal(registeredSystems([]).some(s=>s.name===name),false)
})
test('Les effectifs ne sont pas transmis aux projections ou aux observateurs non habilités',()=>{
 for(const a of [{projection:true,registry:true},{projection:true,command:true},{projection:false},{projection:false,ownLord:false}]){
  assert.equal(mayReadStrength(a),false)
  assert.equal(visibleStrength(3,a),undefined)
 }
 for(const a of [{projection:false,registry:true},{projection:false,command:true},{projection:false,ownLord:true}]){
  assert.equal(mayReadStrength(a),true)
  assert.equal(visibleStrength(3,a),3)
 }
})
test('Registre vivant et brouillard de guerre : vérification des données réellement envoyées',async()=>{
 const instance=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:instance.url})
 const db=pool()
 try{
  await migrate()
  const f=await landFixture()
  await db.query('UPDATE houses SET listed=true WHERE id=ANY($1)',[[amber,opal]])
  await db.query(`INSERT INTO world_editions(fief,house,author,version,name,capital,palace,story,rights,status)
    SELECT id,holder,$1,1,name,'Capitale','Palais','Histoire','Essai','publié' FROM fiefs WHERE id=ANY($2)`,[f.staff.id,[a0,a1,b0,b1]])
  for(const module of ['cohortes','orbite'])await transaction(c=>configureIndividualModule(c,f.staff,{module,actif:'oui'}))
  await publishStep(f.staff,1,'ouvrir')
  // Only test data: no orbital movement or artificial gate is executed.
  await transaction(async c=>{
   await c.query("INSERT INTO war_groups(id,house,depot,orbital,orbit) VALUES('flottille-recette-v62',$1,$2,true,'meros')",[amber,a0])
   for(const i of [1,2,3])await c.query('INSERT INTO war_units(id,army,born,source) VALUES($1,$2,1,$1)',['escadre-recette-v62-'+i,'flottille-recette-v62'])
   await c.query('INSERT INTO war_intelligence(id,cycle,agent,army,task,strength,location) VALUES($1,1,$2,$3,\'observer\',2,$4)',[randomUUID(),f.member.person,firstArmy(opal),b0])
  })
  const atlas=await chartedWorlds(db)
  const expected=registeredSystems(atlas).find(s=>s.name==='Système des Verrières')!
  assert.ok(expected&&!expected.traced)
  const projected=await warTable(db,null)
  const own=await warTable(db,f.lord)
  const spectator=await warTable(db,f.other)
  const spy=await warTable(db,f.member)
  const staff=await warTable(db,f.staff,true)
  const fleet=(board:typeof projected)=>board.orbitalZones.find(z=>z.system==='Meros')?.fleet
  const ground=(board:typeof projected,id:string)=>board.worlds.find(w=>w.counter?.id===id)?.counter
  for(const board of [projected,own,spectator,spy,staff]){
   assert.ok(board.systems.some(s=>s.id===expected.id&&s.traced===false))
   assert.ok(!board.orbitalZones.some(z=>z.system===expected.name))
   assert.ok(!board.links.some(l=>l.a===expected.name||l.b===expected.name))
  }
  assert.ok(fleet(projected)&&!Object.hasOwn(fleet(projected)!,'strength'))
  assert.ok(fleet(spectator)&&!Object.hasOwn(fleet(spectator)!,'strength'))
  assert.equal(fleet(own)?.strength,3)
  assert.equal(fleet(staff)?.strength,3)
  assert.equal(ground(projected,firstArmy(opal))?.intelligence,undefined)
  assert.equal(ground(own,firstArmy(opal))?.intelligence,undefined)
  assert.equal(ground(spy,firstArmy(opal))?.strength,undefined)
  assert.deepEqual(ground(spy,firstArmy(opal))?.intelligence,{cycle:1,strength:2,world:'Opaline'})
  assert.equal(ground(spy,firstArmy(opal))?.sheet,undefined)
  assert.equal(ground(projected,firstArmy(opal))?.strength,undefined)
  assert.ok(!projected.worlds.some(w=>w.id==='acc-prevaine'))
  // The actual title/control register is shared, not copied into a second table.
  const before=atlas.find(w=>w.id===b1)!
  assert.equal(before.holder,opal)
  await db.query('UPDATE fiefs SET controller=$1 WHERE id=$2',[amber,b1])
  const after=(await chartedWorlds(db,b1))[0],battle=(await warTable(db,f.lord)).worlds.find(w=>w.id===b1)
  assert.equal(after.holder,opal)
  assert.equal(after.controller,battle?.controller)
  assert.equal(battle?.state,'disputée')
 }finally{await closeTestPool(db);await instance.stop()}
})
