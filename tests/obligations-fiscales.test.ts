import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pool,one,transaction,type Fields } from '../lib/db'
import { configureIndividualModule } from '../lib/individual-modules'
import { fiscalAction,imperialContribution } from '../lib/feudal-tax'
import { checkBooks } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { closeTestPool,startCluster } from './cluster'
import { amber,opal,landFixture,publishStep } from './campagne-terrestre'
let cluster:Awaited<ReturnType<typeof startCluster>>,f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster();Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url});await migrate();f=await landFixture()
  await transaction(db=>configureIndividualModule(db,f.staff,{module:'fiscalité',actif:'oui'}))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
test('Loi publiée, compte impérial séparé et qualification des tributs avant la distribution',async()=>{
  const text='Le forfait de deux crédits couvre le tribut. Un crédit supplémentaire finance le festival.',law='Les recettes des fiefs titrés et contrôlés sont imposées à 20 %.',id=randomUUID()
  const cmd=(operation:string,more:Fields)=>transaction(db=>fiscalAction(db,f.staff,{operation,vassal:opal,hommage:'1',...more}))
  await pool().query('UPDATE houses SET overlord=$2 WHERE id=$1',[opal,amber])
  await pool().query("INSERT INTO homages(house,version,overlord,clauses,decision,signer) VALUES($1,1,$2,$3,'accepté',$4)",[opal,amber,text,f.other.id])
  await cmd('reconnaître',{plafond:'1',motif:'Le forfait de deux crédits couvre le tribut.'})
  await transaction(db=>fiscalAction(db,f.lord,{operation:'politique',vassal:opal,hommage:'1',taux:'1',debut:'1',version:'0',motif:'Forfait du pilote'}))
  await cmd('qualifier-tribut',{debut:'1',fin:'1',motif:'Le forfait de deux crédits couvre le tribut.',montant:'2',portee:'même'})
  await cmd('qualifier-tribut',{debut:'1',fin:'1',motif:'Un crédit supplémentaire finance le festival.',montant:'1',portee:'distincte'})
  await pool().query("INSERT INTO political_texts(id,kind,author,title,body,fingerprint,state) VALUES($1,'loi',$2,'Recettes des fiefs',$3,repeat('0',64),'débat')",[id,f.staff.id,law])
  const signature={document:id,taux:'20',debut:'1',motif:law}
  await assert.rejects(cmd('loi-impériale',signature),{code:'loi'})
  await pool().query("UPDATE political_texts SET state='publié' WHERE id=$1",[id])
  await assert.rejects(cmd('loi-impériale',{...signature,taux:'2'}),{code:'loi'})
  await cmd('loi-impériale',signature)
  await publishStep(f.staff,1,'ouvrir')
  assert.deepEqual(await one(pool(),'SELECT sum(matched)::int matched,sum(paid)::int paid,sum(shortfall)::int shortfall FROM fiscal_tribute_receipts'),{matched:2,paid:1,shortfall:0})
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM eco_operations WHERE kind='contribution-impériale'"))?.n,4)
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM eco_moves WHERE credit='imperium:trésor'"))?.n,0)
  assert.equal(imperialContribution(4,0,20),0);assert.equal(imperialContribution(10,1,20),2)
  await checkBooks(pool(),1)
})
