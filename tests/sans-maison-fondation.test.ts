import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {migrate,setStaff} from '../lib/setup'
import {one,pool,transaction} from '../lib/db'
import {saveSheet,getPerson} from '../lib/characters'
import {catalogue} from '../lib/catalogue'
import {activePlayer} from '../lib/politics'
import {activeMember,available,personalAccount} from '../lib/economy-ledger'
import {seedAtlasReview} from '../lib/welcome-catalogue'
import {foundation,invite,redeem,leave,agree} from '../lib/recruit'
import {homage,submitHouse,recognize} from '../lib/founding'
import {availableWorlds} from '../lib/reception'
import {chooseWorld} from '../lib/reservations'

test('Fondation par des personnages actifs : conservation de l’identité, sortie et reconnaissance',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  await transaction(seedAtlasReview)
  const make=async()=>{
    const r=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES($1,'Essai','-','test',true) RETURNING id",[randomUUID()+'@example.test'])
    return {id:r!.id,elevated:false}
  }
  const admin={...await make(),elevated:true},duke=await make()
  await transaction(t=>setStaff(t,admin.id))
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'hommage','valdrenn')",[duke.id])
  await db.query("UPDATE launch_v54 SET mode='public'")
  const job=catalogue.jobs[0]
  const group:{a:Awaited<ReturnType<typeof make>>,p:NonNullable<Awaited<ReturnType<typeof getPerson>>>,credits:number}[]=[]
  for(let i=0;i<8;i++){
   const a=await make()
   await transaction(t=>saveSheet(t,a,{nom:'Indépendant '+i,origine:'Ronce',présentation:'Présentation',histoire:'Secret',ambition:'Jouer',métier:job.id,complément:job.options[0],rumeur1:'A',rumeur2:'B',rumeur3:'C',cercle1:'Régie',cercle2:'Maison',cercle3:'Régie',revision:'1',choix:'soumettre'}))
   const p=(await getPerson(db,a.id))!
   group.push({a,p,credits:await available(db,personalAccount(p.id),'C')})
  }
  const founder=group[0].a
  const project=await transaction(t=>foundation(t,founder,{suzerain:'valdrenn',nom:'Maison indépendante',devise:'Avancer ensemble',présentation:'Fondation active',armes:'Écu',couleurs:'Ivoire'}))
  for(const g of group.slice(1)){
   const token=await transaction(t=>invite(t,founder,{maison:project}))
   await transaction(t=>redeem(t,g.a,{jeton:token}))
  }
  for(const g of group){
   assert.equal((await getPerson(db,g.a.id))?.house,null)
   assert.ok(await activePlayer(db,g.a.id))
   assert.ok(!await activeMember(db,g.a.id))
  }
  await transaction(t=>leave(t,group[7].a))
  assert.equal((await getPerson(db,group[7].a.id))?.id,group[7].p.id)
  assert.ok(await activePlayer(db,group[7].a.id))
  const current=async()=>String((await one(db,'SELECT revision FROM houses WHERE id=$1',[project]))!.revision)
  const world=(await availableWorlds(db,project,'valdrenn'))[0]?.id
  assert.ok(world)
  await transaction(async t=>chooseWorld(t,founder,{maison:project,choix:'réserver',confirmer:'oui',fief:world,revision:await current()}))
  await transaction(async t=>homage(t,founder,{maison:project,revision:await current(),choix:'proposer',clauses:'Protection, service et modalités de révision.'}))
  const he=await one(db,'SELECT max(version) v FROM homages WHERE house=$1',[project])
  await transaction(t=>homage(t,duke,{maison:project,choix:'accepté',acte:String(he!.v)}))
  const terms=(await one(db,'SELECT terms_revision FROM houses WHERE id=$1',[project]))!.terms_revision
  for(const g of group.slice(0,7))await transaction(t=>agree(t,g.a,{maison:project,termes:String(terms)}))
  await transaction(async t=>submitHouse(t,founder,{maison:project,revision:await current(),membres:group.slice(0,6).map(g=>g.a.id).join(',')}))
  await transaction(async t=>recognize(t,admin,{maison:project,revision:await current(),choix:'reconnu',fief:world}))
  for(const [i,g] of group.entries()){
    const p=(await getPerson(db,g.a.id))!
    assert.equal(p.id,g.p.id);assert.equal(p.state,'actif');assert.equal(+p.active_at,+g.p.active_at);assert.deepEqual(p.skills,g.p.skills)
    assert.equal(p.house,i<6?project:null)
    assert.equal(await available(db,personalAccount(p.id),'C'),g.credits)
    assert.equal((await one(db,"SELECT count(*)::int n FROM grants WHERE kind='personnage' AND beneficiary=$1",[p.id]))?.n,1)
    assert.equal(Boolean(await activeMember(db,g.a.id)),i<6)
    if(i>=6)assert.ok(!await one(db,'SELECT FROM seats WHERE account=$1',[g.a.id]))
  }
 }finally{await closeTestPool(db);await pg.stop()}
})
