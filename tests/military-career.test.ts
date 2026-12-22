import {randomUUID} from 'node:crypto'
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {one,pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {play,professionFixture,amber} from './campagne-professions'
import {freeze,publishStep,makeFixtureActor,type FixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof professionFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await professionFixture()
})
after(async()=>{await closeTestPool(pool());await cluster.stop()})
import {greffe} from './campagne-professions'
import {firstArmy,opal} from './campagne-terrestre'
import {militaryRank,readyForGuard} from '../lib/military-career'
const skills=['COMBAT_CONVENTIONNEL','PROTECTION','PROTOCOLE']
const recognize=(id:string)=>greffe(f.staff,{operation:'examiner-preuve',id:'pièce/'+id,version:'1',choix:'reconnaître',motif:'Rapport contrôlé par le greffe'})
test('Grades et prérequis',()=>{
  assert.deepEqual([0,1,3,6,10].map(militaryRank),['Soldat','Caporal','Sergent','Sergent-major','Adjudant'])
  for(const k of skills)assert.equal(readyForGuard({skills:skills.filter(s=>s!==k),services:10}),false)
})
test('Service, spécialisation, Garde historique, contrat et gel',async()=>{
  const db=pool(),soldier=await makeFixtureActor(amber,'Aster',skills),legacy=await makeFixtureActor(amber,'Armel',skills)
  const status=async(a:FixtureActor)=>(await one(db,'SELECT * FROM military_roster WHERE id=$1',[a.person]))!
  const armee=firstArmy(amber),cycle='1'
  for(const a of [soldier,legacy]){
    await db.query('UPDATE people SET profession=$1 WHERE id=$2',[a===soldier?'LEGIONNAIRE':'GARDE',a.person])
    assert.equal((await status(a)).guard,a===legacy)
    const id=randomUUID(),request={id,armee,cycle,operation:'militaire-demander',service:'Escorte'}
    await assert.rejects(play(a,{...request,armee:firstArmy(opal)}))
    await play(a,request)
    await assert.rejects(play(a,{...request,id:randomUUID()}))
    const approve={id,cycle,operation:'militaire-admettre'},report={id,cycle,operation:'militaire-rapport',preuve:'Témoin et registre de service'}
    await assert.rejects(play(a,report))
    await assert.rejects(play(f.artist,approve))
    await play(f.lord,approve)
    await play(a,report)
    assert.equal((await status(a)).services,0)
    await recognize(id)
    assert.equal((await status(a)).services,1)
  }
  const id=randomUUID(),nom={id,operation:'militaire-nommer',personne:soldier.person}
  await assert.rejects(play(f.lord,nom))
  for(let n=0;n<2;n++){
    const ref=randomUUID()
    await play(soldier,{id:ref,cycle,operation:'déposer-preuve',competence:skills[0],objet:'Patrouille '+n,reference:ref,preuve:'Journal de marche'})
    await recognize(ref)
  }
  await assert.rejects(play(f.other,nom))
  await play(f.lord,nom)
  const oath={operation:'militaire-serment',id,accord:'oui'}
  await assert.rejects(play(legacy,oath))
  const mission=randomUUID(),bid={id:mission,cycle,operation:'bourse-postuler',motivation:'Disponible'}
  await play(f.artist,{operation:'bourse-publier',id:mission,cycle,titre:'Escorte',travail:'Accompagner la délégation',prix:'1',competence:'PROTECTION',emetteur:'personnel',corps:'garde'})
  await assert.rejects(play(soldier,bid))
  await play(soldier,oath)
  assert.equal((await status(soldier)).guard,true)
  await play(soldier,bid)
  await play(f.artist,{operation:'bourse-choisir',id:mission,candidat:soldier.person,cycle})
  const c=await one(db,'SELECT id FROM pro_contracts WHERE mission=$1',[mission])
  process.env.OUTRECIEL_GOUVERNEMENT_RECETTE='1'
  const imp={...nom,id:randomUUID(),operation:'militaire-imperial'}
  await assert.rejects(play(f.other,imp))
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'souverain','')",[f.other.id])
  await play(f.other,imp)
  await play(soldier,{...oath,id:imp.id})
  await play(f.other,{operation:'militaire-clore',id:imp.id})
  await play(f.lord,{operation:'militaire-clore',id})
  assert.equal((await status(soldier)).guard,false)
  await assert.rejects(play(soldier,{id:c!.id,operation:'signer-commande',version:'1',cycle}))
  await freeze(f.staff,1)
  assert.ok(await one(db,'SELECT 1 FROM military_readiness WHERE army=$1',[armee]))
})
