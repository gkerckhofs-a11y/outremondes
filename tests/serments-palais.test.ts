import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startCluster,closeTestPool } from './cluster'
import { makeFixtureActor } from './campagne-terrestre'
import { migrate } from '../lib/setup'
import { one,pool,transaction,type Actor,type Fields } from '../lib/db'
import { politicalAction,settlePolitics,visibleText } from '../lib/politics'
import { dailyAgenda } from '../lib/daily-agenda'

let cluster:Awaited<ReturnType<typeof startCluster>>, proposer:Actor, duke:Actor, outsider:Actor, cadet:Actor
const act=(a:Actor,op:string,id:string,fields:Fields={})=>transaction(db=>politicalAction(db,a,{operation:op,document:id,...fields}))
const doc=(id:string)=>one(pool(),'SELECT * FROM political_texts WHERE id=$1',[id])
const fields={nature:'demander',maison:'varkhan',titre:'Accord des Verriers',texte:'Garantie et service négociés.'}
before(async()=>{
  cluster=await startCluster(); Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'});await migrate()
  await pool().query("INSERT INTO houses(id,name,state,listed) VALUES('verre','Verre','reconnu',true),('fil','Fil','reconnu',true)")
  proposer=await makeFixtureActor('verre','Aude');duke=await makeFixtureActor('varkhan','Irène');outsider=await makeFixtureActor('kryos','Max');cadet=await makeFixtureActor('verre','Gil')
  for(const [a,house] of [[proposer,'verre'],[duke,'varkhan']] as const)
    await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller',$2)",[a.id,house])
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
async function sign(a:Actor,house:string,id:string){
  await act(a,'ouvrir',id,{diplomate:a.id,jours:'4'})
  const p=(await one(pool(),'SELECT id FROM political_polls WHERE document=$1 AND constituency=$2',[id,house]))!
  await act(a,'voter',id,{scrutin:p.id,choix:'pour'})
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 second' WHERE id=$1",[p.id])
  await transaction(settlePolitics);await act(a,'signer',id)
}
test('Deux conseils, droits par version, contre-proposition et hommage sans double effet',async()=>{
  const id=randomUUID()
  await assert.rejects(act(cadet,'serment',id,fields))
  await act(proposer,'serment',id,fields);await act(proposer,'serment',id,fields)
  await assert.rejects(act(proposer,'serment',randomUUID(),fields))
  await assert.rejects(act(duke,'ouvrir',id,{diplomate:duke.id,jours:'4'}))
  assert.equal((await dailyAgenda(pool(),duke.id,'varkhan',false)).actions.some(x=>x.href.includes(id)),false)
  await sign(proposer,'verre',id)
  assert.ok((await dailyAgenda(pool(),duke.id,'varkhan',false)).actions.some(x=>x.href.includes(id)))
  await assert.rejects(act(outsider,'clore-serment',id,{motif:'Non'}))
  const v2=randomUUID()
  await act(duke,'serment',v2,{precedent:id,titre:'Accord amendé',texte:'Conditions revues par les deux Maisons.'})
  assert.equal((await doc(id))?.state,'remplacé');assert.equal((await doc(v2))?.version,2)
  await assert.rejects(act(proposer,'signer',v2))
  await sign(duke,'varkhan',v2)
  assert.equal((await one(pool(),"SELECT overlord FROM houses WHERE id='verre'"))?.overlord,null)
  await sign(proposer,'verre',v2);await act(proposer,'signer',v2)
  assert.ok((await doc(v2))?.effective_at);assert.equal((await one(pool(),"SELECT count(*)::int n FROM homages WHERE house='verre' AND decision='accepté'"))?.n,1)
  assert.equal((await one(pool(),"SELECT overlord FROM houses WHERE id='verre'"))?.overlord,'varkhan')
})
test('Rupture impériale, refus, retrait et tentative de boucle conservent les droits territoriaux',async()=>{
  const id=randomUUID()
  await act(duke,'serment',id,{nature:'rompre',titre:'Requête au greffe',texte:'Motif de la demande ducale.'});await sign(duke,'varkhan',id)
  assert.equal((await doc(id))?.effective_at,null);assert.equal((await doc(id))?.second_house,null)
  await assert.rejects(act(duke,'serment',randomUUID(),{...fields,maison:'verre'}))
  await pool().query("UPDATE houses SET overlord='verre' WHERE id='fil'")
  await assert.rejects(act(proposer,'serment',randomUUID(),{...fields,maison:'fil'}))
  const request=randomUUID();await act(duke,'serment',request,{nature:'inféoder',maison:'fil',titre:'Invitation',texte:'Proposition distincte'})
  await act(duke,'clore-serment',request,{motif:'Retrait du texte'});assert.equal((await doc(request))?.state,'retiré')
  const declined=randomUUID();await act(proposer,'serment',declined,{...fields,maison:'kryos'});await sign(proposer,'verre',declined)
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller','kryos')",[outsider.id])
  await act(outsider,'clore-serment',declined,{motif:'Conditions refusées'});assert.equal((await doc(declined))?.state,'rejeté')
  const hidden=(await doc(id))!
  assert.equal(visibleText(hidden as Parameters<typeof visibleText>[0],outsider.id,'kryos'),false)
  assert.equal((await one(pool(),"SELECT overlord FROM houses WHERE id='verre'"))?.overlord,'varkhan')
})
