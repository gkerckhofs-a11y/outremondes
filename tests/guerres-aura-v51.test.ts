import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { decideDeath, requestDeath } from '../lib/aura-death'
import { one, pool, transaction, type Fields } from '../lib/db'
import { houseAccount, post } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { warAuraAction, warAuraDesk } from '../lib/war-aura'
import { navalAction, porters } from '../lib/war-orbit'
import { a0, amber, appoint, b0, b1, firstArmy, freeze, landFixture, opal, order, publishStep, warrant } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>, f:Awaited<ReturnType<typeof landFixture>>
const army=firstArmy(amber)
const fund=(actor:typeof f.lord,fields:Fields={})=>transaction(db=>warAuraAction(db,actor,{
  operation:'signer',accord:'oui',groupe:army,cycle:'1',version:'1',points:'1',...fields,
}))
const wallet=(actor:typeof f.lord)=>auraBalance(pool(),actor,actor.person)

before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(db=>configureIndividualModule(db,f.staff,{module:'orbite',actif:'oui'}))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

test('Le suzerain et le général signent la version exacte, payent ensemble et ne peuvent pas dépasser le coût',async()=>{
  await publishStep(f.staff,1,'ouvrir')
  await warrant(f.staff,amber,1)
  await appoint(f.lord,f.officer,f.deputy)
  await assert.rejects(order(f.lord),{code:'aura-barème'})
  await order(f.lord,{ordre:'défendre'})
  assert.equal((await one(pool(),'SELECT aura_cost FROM war_orders WHERE cycle=1 AND army=$1',[army]))?.aura_cost,null)
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code IN ('mobilisation-offensive','soutien-offensif')")
  await order(f.officer,{version:'1'})
  assert.equal((await one(pool(),'SELECT aura_cost FROM war_orders WHERE cycle=1 AND army=$1',[army]))?.aura_cost,3)
  for (const actor of [f.lord,f.officer,f.deputy,f.member]) {
    await transaction(db=>awardAura(db,actor.person,4,'recette-guerre/'+actor.person,'Dotation de recette'))
  }
  await assert.rejects(fund(f.lord),{code:'version'})
  await assert.rejects(fund(f.lord,{version:'2',accord:'non'}),{code:'aura-consentement'})
  await assert.rejects(fund(f.deputy,{version:'2'}),{code:'mandat'})
  await assert.rejects(fund(f.member,{version:'2'}),{code:'mandat'})
  assert.equal(await warAuraDesk(pool(),f.other,1,army),null)
  await fund(f.lord,{version:'2',points:'2'})
  await assert.rejects(fund(f.officer,{version:'2',points:'2'}),{code:'aura-montant'})
  await fund(f.lord,{version:'2',operation:'retirer'})
  assert.equal((await wallet(f.lord))?.reserved,0)
  const attempts=await Promise.allSettled([fund(f.lord,{version:'2',points:'2'}),fund(f.officer,{version:'2',points:'2'})])
  assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1)
  const unfunded=(await wallet(f.lord))?.reserved ? f.officer : f.lord
  await fund(unfunded,{version:'2',points:'1'})
  const approved=(await warAuraDesk(pool(),f.lord,1,army))!
  const officer=(await warAuraDesk(pool(),f.officer,1,army))!
  assert.equal(approved.funded,3)
  assert.equal(approved.own+officer.own,3)
  for (const actor of [f.lord,f.officer]) assert.equal((await wallet(actor))?.total,5)

  // The instruction locks its price at preparation, even if the price or policy later changes.
  await pool().query("UPDATE aura_action_policies SET points=4,version='révision suivante' WHERE code='mobilisation-offensive'")
  await freeze(f.staff,1)
  await assert.rejects(fund(f.lord,{version:'2',operation:'retirer'}),{code:'cycle'})
  assert.equal((await wallet(f.lord))?.total,5-approved.own)
  assert.equal((await wallet(f.officer))?.total,5-officer.own)
  assert.equal((await wallet(f.officer))?.reserved,0)
  await publishStep(f.staff,1,'publier')
  const report=await one(pool(),'SELECT result FROM war_reports WHERE cycle=1 AND army=$1',[army])
  assert.equal(report?.result.position,b1)
  assert.doesNotMatch(JSON.stringify(report?.result),new RegExp(f.officer.person))
  assert.equal((await wallet(f.lord))?.total,5-approved.own)
})

test('Un remplacement, un financement incomplet et le décès reconnu libèrent les parts ouvertes',async()=>{
  await publishStep(f.staff,2,'ouvrir')
  await warrant(f.staff,amber,2)
  await appoint(f.lord,f.officer,f.deputy,2)
  await order(f.officer,{cycle:'2',cible:b0})
  await fund(f.officer,{cycle:'2',points:'1'})
  await order(f.lord,{cycle:'2',version:'1',cible:b0})
  assert.equal((await wallet(f.officer))?.reserved,0)
  await fund(f.lord,{cycle:'2',version:'2',points:'1'})
  await fund(f.officer,{cycle:'2',version:'2',points:'1'})
  const recognized=await transaction(db=>requestDeath(db,f.officer,f.officer.person,'Scène de recette','oui'))
  await transaction(db=>decideDeath(db,f.staff,recognized,'recognized','Décès constaté pendant la recette'))
  assert.equal((await wallet(f.lord))?.reserved,0)
  await fund(f.lord,{cycle:'2',version:'2',points:'1'})
  const remaining=(await wallet(f.lord))?.total
  await freeze(f.staff,2)
  assert.equal((await wallet(f.lord))?.total,remaining)
  assert.equal((await wallet(f.lord))?.reserved,0)
  assert.equal((await one(pool(),'SELECT permissions FROM war_freezes WHERE cycle=2'))?.permissions[army],false)
  await publishStep(f.staff,2,'publier')
})

test('Un ordre orbital valide et financé qui échoue après le gel dépense une seule fois la part signée',async()=>{
  await publishStep(f.staff,3,'ouvrir')
  await warrant(f.staff,amber,3,12)
  await warrant(f.staff,opal,3,12)
  await pool().query("UPDATE fiefs SET system_name=CASE WHEN holder=$1 THEN 'Meros' ELSE 'Solance' END WHERE holder IN ($1,$2)",[amber,opal])
  await pool().query(`INSERT INTO war_groups(id,house,orbital,orbit,depot) VALUES
    ('flotte-recette-aura',$1,true,'meros',$2),('flotte-recette-défense',$3,true,'solance',$4)`,[amber,a0,opal,b0])
  await pool().query(`INSERT INTO war_units(id,army,born,source) VALUES
    ('escadre-recette-aura','flotte-recette-aura',3,'recette-aura'),
    ('escadre-recette-défense','flotte-recette-défense',3,'recette-défense')`)
  await pool().query("INSERT INTO war_orbit_control VALUES('meros',$1),('solance',$2) ON CONFLICT(system) DO UPDATE SET holder=excluded.holder",[amber,opal])
  await transaction(db=>post(db,{id:'recette-garde-orbitale',cycle:3,kind:'essai',label:'Réserves de recette',detail:{}},[
    {asset:'C',units:15,from:'source:essai',to:houseAccount(amber)},
    {asset:'C',units:15,from:'source:essai',to:houseAccount(opal)},
    {asset:'N',units:1,from:'source:essai',to:porters,fief:a0},
  ]))
  const fleet='flotte-recette-aura'
  await transaction(db=>navalAction(db,f.lord,{operation:'ordre',ordre:'attaquer',cycle:'3',groupe:fleet,cible:'solance',version:'0'}))
  await transaction(db=>navalAction(db,f.staff,{operation:'passage',cycle:'3',groupe:fleet,destination:'solance',depot:a0,actif:'oui'}))
  await transaction(db=>navalAction(db,f.other,{operation:'ordre',ordre:'défendre',cycle:'3',groupe:'flotte-recette-défense',version:'0'}))
  await transaction(db=>awardAura(db,f.lord.person,4,'recette-orbite/'+f.lord.person,'Dotation orbitale'))
  await fund(f.lord,{groupe:fleet,cycle:'3',points:'4'})
  const before=(await wallet(f.lord))!.total
  await freeze(f.staff,3)
  assert.equal((await wallet(f.lord))?.total,before-4)
  await publishStep(f.staff,3,'publier')
  assert.equal((await wallet(f.lord))?.total,before-4)
  const report=await one(pool(),'SELECT result FROM war_reports WHERE cycle=3 AND army=$1',[fleet])
  assert.equal(report?.result.bataille.verdict,'défaite')
  assert.notEqual(report?.result.position,'solance')
})
