import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { one, pool, transaction } from '../lib/db'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { composeSanctuaryGemini } from '../lib/oracle-gemini'
import { oracleAction, completeOracleGeneration, oraclePreview, type OracleGeneration } from '../lib/oracle-recipe'
import { oraclePreference, sanctuaryNotice } from '../lib/oracle-sanctuary'
import { makeFixtureActor } from './campagne-terrestre'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

test('Le Sanctuaire réserve uniquement les appels autorisés et conserve la composition', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, {
    DATABASE_URL:cluster.url, CAMPAIGN_KIND:'test',
    OUTRECIEL_ORACLE_RECETTE:'1', OUTRECIEL_V51_LEGAL:'1',
    OUTRECIEL_ORACLE_SANCTUAIRE:'1', OUTRECIEL_ORACLE_GEMINI:'1',
    OUTRECIEL_ORACLE_GEMINI_PROJECT:'oracle-recette-fictive',
    OUTRECIEL_ORACLE_GEMINI_VALIDATION:'eu-budget-confidentialite-v1',
    OUTRECIEL_ORACLE_GEMINI_INPUT_MICROS:'400000', OUTRECIEL_ORACLE_GEMINI_OUTPUT_MICROS:'2400000',
  })
  const db = pool()
  try {
    await migrate()
    const actor = await makeFixtureActor('varkhan','Fidèle fictif')
    await transaction(c=>acceptLegalTerms(c,actor.id,{majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
    await db.query("INSERT INTO oracle_budget_policies(version,mode,budget_cents,margin,daily_limit,monthly_limit,concurrency,reason) VALUES(1,'active',1000,20,5,20,3,'recette')")
    const ask = async (question:string, mode='') => {
      let task: OracleGeneration|undefined
      await transaction(c=>oracleAction(c,actor,{operation:'interroger',id:randomUUID(),question,mode,assistance_ia:'v2'},t=>{task=t}))
      return task
    }
    const choose = (choix:string) =>
      transaction(c=>oracleAction(c,actor,{operation:'préférence',notice:sanctuaryNotice,choix}))
    const question = 'Que faire si deux amis formulent des serments opposés ?'
    assert.equal(await ask(question),undefined)
    assert.equal(await ask('Quel est le sens de ma vie ?'),undefined)
    await choose('activer')
    assert.equal(await oraclePreference(db,actor.id),true)
    assert.equal(await ask('Qui est l’emperueur ?'),undefined)
    assert.equal(await ask('Comment savoir le solde de son Aura ?'),undefined)
    assert.equal(await ask('Comment mieux vivre avec contact@example.org ?'),undefined)
    assert.equal(await ask('Je veux me faire du mal'),undefined)
    assert.equal(await ask(question,'chroniques'),undefined)
    const task = await ask(question)
    assert(task)
    assert.equal(task.sanctuary?.question,'Que faire si deux amis formulent des serments opposés')
    let called=0
    await completeOracleGeneration(task, undefined, undefined,(config,minimized)=>composeSanctuaryGemini(
      config,minimized,async (url,req)=>{
        called++
        assert.match(String(url),/aiplatform\.eu\.rep\.googleapis\.com/)
        assert(!String(req?.body).includes(actor.id))
        return Response.json({
          usageMetadata:{promptTokenCount:380,candidatesTokenCount:80,totalTokenCount:460},
          candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({
            titre:'Les deux sceaux du serment',
            versets:['Deux sceaux peuvent pendre à une même bannière.','Regarde quelle parole chacun t’a réellement confiée.','Un serment éclairci vaut mieux que deux fidélités muettes.'],
          })}]}}],
        })
      },async()=> 'jeton-fictif',
    ))
    assert.equal(called,1)
    const verse = await oraclePreview(db,actor.person,task.id)
    assert.equal(verse?.title,'Les deux sceaux du serment')
    assert.equal(verse?.canSave,true)
    assert.deepEqual(verse?.sources,[])
    const waiting = await ask('Comment quitter ma maison sans rompre mes anciennes amitiés ?')
    assert(waiting)
    await choose('désactiver')
    assert.equal(await oraclePreference(db,actor.id),false)
    await completeOracleGeneration(waiting,undefined,undefined,async()=>assert.fail('Appel après retrait'))
    assert.equal((await one(db,'SELECT state FROM oracle_generation_ledger WHERE id=$1',[waiting.id]))?.state,'annulée')
    assert.equal(await ask(question),undefined)
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
