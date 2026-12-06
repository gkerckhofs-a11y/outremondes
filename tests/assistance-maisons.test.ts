import { before,after,test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one,pool,transaction,type Fields } from '../lib/db'
import { assistanceAction,alliedSupport } from '../lib/house-assistance'
import { commandRight,warAction } from '../lib/war-command'
import { available,houseAccount } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { closeTestPool,startCluster } from './cluster'
import { a0,a1,amber,b0,b1,firstArmy,freeze,landFixture,opal,publishStep,warrant } from './campagne-terrestre'
let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()
  await pool().query("UPDATE houses SET listed=true,mode='Expansion' WHERE id IN($1,$2)",[amber,opal])
  await transaction(async db=>{for(const module of ['cohortes','assistance'])await configureIndividualModule(db,f.staff,{actif:'oui',module})})
  await publishStep(f.staff,1,'ouvrir');await warrant(f.staff,amber,1);await warrant(f.staff,opal,1)
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
async function draft(type:string,fields:Fields){
  const cycle=fields.cycle??'1',id=randomUUID(),terms={id,cycle,type,operation:'proposer',maison:opal,clauses:'Essai signé des deux Conseils',...fields}
  await transaction(db=>assistanceAction(db,f.lord,terms))
  await assert.rejects(transaction(db=>assistanceAction(db,f.member,{cycle,id,operation:'signer'})),{code:'mandat'})
  const sign=()=>transaction(db=>assistanceAction(db,f.other,{cycle,id,operation:'signer'}))
  await sign();await sign();return id
}
test('Deux signatures, deux trésors, droit de soutien, escadrement temporaire et prêts en crédits et en matières',async()=>{
  const funds=()=>available(pool(),houseAccount(amber),'C'),start=await funds()
  const cash=await draft('prêt-crédits',{quantite:'3',echeance:'2'})
  const material=await draft('prêt-matières',{quantite:'1',ressource:'A',origine:a0,destination:b0,echeance:'2'})
  assert.equal(await funds(),start-4)
  const guard=firstArmy(amber)
  assert.equal(await alliedSupport(pool(),1,guard,amber,opal),false)
  const loan=await draft('prêt-groupe',{groupe:guard,destination:b0,echeance:'1'})
  assert.equal(await commandRight(pool(),f.lord.id,guard,1),undefined)
  assert.equal((await commandRight(pool(),f.other.id,guard,1))?.loan,loan)
  assert.equal(await alliedSupport(pool(),1,guard,amber,opal),true)
  const order={operation:'ordre',cycle:'1',groupe:guard,version:'0',depot:a0}
  await assert.rejects(transaction(db=>warAction(db,f.other,{...order,ordre:'attaquer',cible:b1})),{code:'prêt'})
  await transaction(db=>warAction(db,f.other,{...order,ordre:'défendre'}))
  await freeze(f.staff,1);await publishStep(f.staff,1,'publier')
  assert.equal((await one(pool(),'SELECT state FROM house_assistance WHERE id=$1',[loan]))?.state,'échu')
  assert.equal((await one(pool(),'SELECT state FROM house_assistance WHERE id=$1',[material]))?.state,'livré')
  assert.equal((await one(pool(),'SELECT house FROM war_groups WHERE id=$1',[guard]))?.house,amber)
  await publishStep(f.staff,2,'ouvrir');await warrant(f.staff,amber,2)
  assert.ok(await commandRight(pool(),f.lord.id,guard,2))
  await freeze(f.staff,2);await publishStep(f.staff,2,'publier')
  assert.deepEqual(await one(pool(),"SELECT count(*)::int n,sum(remainder)::int reste FROM house_assistance WHERE id=ANY($1) AND state='exécuté'",[[cash,material]]),{n:2,reste:0})
  assert.equal((await one(pool(),"SELECT quantity,arrival_fief FROM eco_moves WHERE operation=$1",['assistance/retour-livré/'+material+'/2']))?.arrival_fief,a0)
})
test('Cession de la formation entière sur place, provenance et titres territoriaux conservés',async()=>{
  await publishStep(f.staff,3,'ouvrir')
  const guard=firstArmy(amber),unit=(await one(pool(),'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL',[guard]))!.id
  await draft('cession',{cycle:'3',groupe:guard,destination:b0})
  assert.deepEqual(await one(pool(),'SELECT house,place,depot FROM war_groups WHERE id=$1',[guard]),{house:opal,place:a0,depot:b0})
  assert.equal((await one(pool(),'SELECT holder FROM fiefs WHERE id=$1',[a0]))?.holder,amber)
  assert.equal((await one(pool(),'SELECT army FROM war_units WHERE id=$1',[unit]))?.army,guard)
})
