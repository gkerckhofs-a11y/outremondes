import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {pool,transaction,type Actor} from '../lib/db'
import {migrate} from '../lib/setup'
import {startCluster,closeTestPool} from './cluster'
import {amber,landFixture,publishStep,freeze} from './campagne-terrestre'
import {configureIndividualModule} from '../lib/individual-modules'
import {catalogue} from '../lib/catalogue'
import {careerFacts} from '../lib/career-context'
import {officeAgenda,orderedItems} from '../lib/office-agenda'

let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
const read=async(a:Actor)=>officeAgenda(pool(),a,await careerFacts(pool(),a))
before(async()=>{
 cluster=await startCluster()
 Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_LIGNAGES_RECETTE:'1',OUTRECIEL_V51_SOUFFLE:'1'})
 await migrate()
 f=await landFixture()
 for(const module of ['exploration','voyages','santé','renseignement','ateliers','lettres','distribution'])
   await transaction(t=>configureIndividualModule(t,f.staff,{module,actif:'oui'}))
 await publishStep(f.staff,1,'ouvrir')
 await pool().query("UPDATE launch_v54 SET mode='fondateurs'")
})
after(async()=>{await closeTestPool(pool());await cluster.stop()})

test('Un registre par personne et une mission unique dans les 22 bureaux',async()=>{
 const db=pool()
 await db.query("INSERT INTO house_board(house,author,kind,content,assigned,cycle) VALUES($1,$2,'mission','Contrôler le fret',$3,1)",[amber,f.lord.person,f.member.person])
 for(const job of catalogue.jobs){
   await db.query("UPDATE people SET active_at=now(),profession=$1,skills=$2 WHERE id=$3",[job.id,job.initial,f.member.person])
   const list=await read(f.member)
   assert.ok(list,job.id)
   const tasks=list.filter(x=>x.key.startsWith('mission-'))
   assert.equal(tasks.length,1,job.id)
   assert.ok(tasks[0].href.includes('#registre-'))
   assert.equal(tasks[0].when,undefined)
 }
 assert.ok(!(await read(f.other))?.some(x=>x.key.startsWith('mission-')))
})
test('Invitation, acceptation, délai et retrait d’une mission confidentielle',async()=>{
 const db=pool()
 const {rows:[cell]}=await db.query("INSERT INTO pro_cells VALUES(gen_random_uuid(),'Secret','Origine',$1) RETURNING id",[f.staff.id])
 const {rows:[m]}=await db.query("INSERT INTO pro_confidences(id,cell,person,invitation,history) VALUES(gen_random_uuid(),$1,$2,'Secret','Secret') RETURNING id",[cell.id,f.member.person])
 await db.query("INSERT INTO pro_private_missions(id,membership,title,brief,deadline) VALUES(gen_random_uuid(),$1,'Secret','Secret',CURRENT_DATE+2)",[m.id])
 const pending=await read(f.member)
 assert.ok(pending?.some(x=>x.key.startsWith('invitation-')))
 assert.ok(!pending?.some(x=>x.day))
 await db.query("UPDATE pro_confidences SET state='acceptée' WHERE id=$1",[m.id])
 const open=await read(f.member)
 assert.ok(open?.some(x=>x.day&&x.href.includes('vue=plis')))
 assert.ok(!JSON.stringify(open).includes('Secret'))
 assert.ok(!(await read(f.officer))?.some(x=>x.day))
 await db.query("UPDATE pro_private_missions SET state='acceptée',deadline=CURRENT_DATE-1 WHERE membership=$1",[m.id])
 assert.equal((await read(f.member))?.[0].status,'Alerte')
 await db.query("UPDATE pro_confidences SET state='retirée' WHERE id=$1",[m.id])
 assert.ok(!(await read(f.member))?.some(x=>x.day))
})
test('La Gazette et les défis restent dans les dossiers des intéressés',async()=>{
 const db=pool()
 for(const [person,role] of [[f.officer.person,'CHRONIQUEUR'],[f.deputy.person,'DUELLISTE_COUR']]){
   const job=catalogue.jobs.find(j=>j.id===role)!
   await db.query("UPDATE people SET active_at=now(),profession=$1,skills=$2 WHERE id=$3",[role,job.initial,person])
 }
 const {rows:[work]}=await db.query("INSERT INTO works(category) VALUES('Gazette') RETURNING id")
 await db.query("INSERT INTO editions(work,version,author,title,body,sources,state) VALUES($1,1,$2,'Proposition','Corps','Sources','soumis')",[work.id,f.officer.id])
 await db.query("INSERT INTO fencing_duels_v55(id,proposer,invited,title,terms,format) VALUES(gen_random_uuid(),$1,$2,'Défi privé','Convention','symbolique')",[f.member.person,f.deputy.person])
 const paper=await read(f.officer),blade=await read(f.deputy)
 assert.ok(paper?.some(x=>x.href.endsWith('#edition-'+work.id+'-1')&&x.status==='À suivre'))
 assert.ok(blade?.some(x=>x.label.includes('Répondre au défi')&&x.status==='À traiter'))
 assert.ok(!paper?.some(x=>x.key.startsWith('duel-')))
 assert.ok(!blade?.some(x=>x.key.startsWith('gazette-')))
})
test('Une commande suit son destinataire, même sans Maison, et disparaît au gel',async()=>{
 const db=pool()
 const {rows:[l]}=await db.query("INSERT INTO pro_listings(id,person,skill,kind,description,availability) VALUES(gen_random_uuid(),$1,'ESCRIME','service','Duel','Ce cycle') RETURNING id",[f.member.person])
 await db.query(`INSERT INTO pro_contracts(id,cycle,listing,client,provider,skill,payer,price,significant,terms,rights)
   VALUES(gen_random_uuid(),1,$1,$2,$3,'ESCRIME','test',0,false,'Prestation','Privé')`,[l.id,f.other.person,f.member.person])
 const order=async(a:Actor)=>(await read(a))?.find(x=>x.key.startsWith('commande-'))
 assert.match((await order(f.member))!.label,/Examiner/)
 assert.equal(await order(f.other),undefined)
 await db.query("UPDATE pro_contracts SET state='signée' WHERE listing=$1",[l.id])
 assert.match((await order(f.member))!.label,/Livrer/)
 await db.query('DELETE FROM seats WHERE account=$1',[f.member.id])
 await db.query('UPDATE people SET house=NULL WHERE id=$1',[f.member.person])
 const free=await read(f.member)
 assert.equal(free?.length,1)
 assert.ok(free?.[0].when)
 await db.query("UPDATE pro_contracts SET state='livrée' WHERE listing=$1",[l.id])
 assert.equal(await order(f.member),undefined)
 assert.match((await order(f.other))!.label,/Confirmer/)
 await freeze(f.staff,1)
 assert.equal(await order(f.other),undefined)
})
test('Tri des urgences, dates et doublons',()=>{
 const item={key:'a',label:'a',href:'/a',status:'À traiter' as const}
 const result=orderedItems([item,{...item,key:'b',day:'2026-12-24'},item,{...item,key:'c',status:'Alerte'},{...item,key:'d',when:new Date('2026-12-23')}])
 assert.deepEqual(result.map(x=>x.key),['c','d','b','a'])
})
