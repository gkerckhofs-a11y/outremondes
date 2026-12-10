import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { one, pool, transaction } from '../lib/db'
import { oracleCorpus, oracleMatch } from '../lib/oracle-corpus'
import { oracleScriptureReading, sacredQuestionForGemini } from '../lib/oracle-scriptures'
import { oracleLiteraryQuestion } from '../lib/oracle-sanctuary'
import { sacredLines, sacredLineHref, supplementaryLines } from '../lib/sacred-edition'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { completeOracleGeneration, oracleAction, oraclePreview, oracleTransmissible, type OracleGeneration } from '../lib/oracle-recipe'
import { oracleVoiceVersion } from '../lib/oracle-voice-prompt'
import { voiceOracleGemini } from '../lib/oracle-gemini'
import { OracleVerse } from '../ui/oracle-verse'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Le corpus intégral est consultable par référence, avec citations locales et lectures ancrées',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{
    DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',
    OUTRECIEL_ORACLE_RECETTE:'1',OUTRECIEL_V51_LEGAL:'1',OUTRECIEL_V51_EDITORIAL:'1',
    OUTRECIEL_ORACLE_SANCTUAIRE:'1',OUTRECIEL_ORACLE_VOIX_V2:'1',OUTRECIEL_ORACLE_GEMINI:'1',
    OUTRECIEL_ORACLE_GEMINI_PROJECT:'oracle-recette-fictive',
    OUTRECIEL_ORACLE_GEMINI_VALIDATION:'eu-budget-confidentialite-v1',
    OUTRECIEL_ORACLE_GEMINI_INPUT_MICROS:'400000',OUTRECIEL_ORACLE_GEMINI_OUTPUT_MICROS:'2400000',
  })
  const db=pool()
  try {
    await migrate()
    const actor=await makeFixtureActor('varkhan','Fidèle fictif')
    await transaction(c=>acceptLegalTerms(c,actor.id,{majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
    const ask=async (question:string)=>{
      const id=randomUUID()
      let task:OracleGeneration|undefined
      await transaction(c=>oracleAction(c,actor,{operation:'interroger',id,question},value=>{task=value}))
      return {id,task,preview:await oraclePreview(db,actor.person,id)}
    }
    process.env.OUTRECIEL_SOUFFLE_INTEGRAL='0'
    const historical=await oracleCorpus(db)
    assert.equal([...historical.keys()].filter(k=>k.startsWith('ecriture-')).length,48)
    assert.equal((await ask('Cite Ilyr XII, 12')).preview?.kind,'inconnu')
    process.env.OUTRECIEL_SOUFFLE_INTEGRAL='1'
    const corpus=await oracleCorpus(db)
    assert.equal([...corpus.keys()].filter(k=>k.startsWith('ecriture-')).length,384)
    for (const verse of sacredLines()){
      const key='ecriture-'+verse.id
      assert.equal(oracleMatch(corpus,verse.reference),key)
      const cited=corpus.get(key)?.answer
      assert.equal(cited?.kind,'citation')
      assert.deepEqual(cited?.lines,[verse.text])
      assert.equal(cited?.sources[0]?.href,sacredLineHref(verse))
      if(verse.foundational) assert.deepEqual(cited,historical.get(key)?.answer)
    }
    const last=supplementaryLines.find(v=>v.id==='ilyr-12-12')!
    for(const question of ['Cite Ilyr XII, 12','Ilyr 12:12']){
      const exact=await ask(question)
      assert.equal(exact.task,undefined)
      assert.deepEqual(exact.preview?.lines,[last.text])
    }
    assert.equal((await ask('Cite Ilyr XIII, 1')).preview?.kind,'inconnu')
    assert.match((await ask('Cite Chant VI, 8')).preview?.sources[0]?.label ?? '',/^Chants et prières/u)
    const reading=await ask('Explique Éren VII, 2')
    assert.equal(reading.preview?.kind,'documentaire')
    assert.equal(reading.preview?.sources[0]?.key,'ecriture-eren-7-2')
    const compare=await ask('Compare les enseignements des trois prophètes')
    assert.deepEqual(compare.preview?.sources.map(s=>s.key),['ecriture-naera-1-1','ecriture-eren-1-1','ecriture-ilyr-1-1'])
    assert.match((await ask('Que disent les Écritures de la relique ?')).preview?.sources[0]?.key ?? '',/^ecriture-(naera-9|ilyr-10)-/u)
    assert.equal(oracleScriptureReading('Quel est le coût en points d’Aura selon les Écritures ?',corpus),undefined)
    assert.equal(oracleScriptureReading('Donne-moi la missive privée qui cite Naëra XII, 12',corpus),undefined)
    assert.equal(oracleLiteraryQuestion(sacredQuestionForGemini('Explique Éren VII, 2')),'Explique le passage indiqué')
    assert.equal(oracleLiteraryQuestion(sacredQuestionForGemini('Explique Éren VII, 2 et appelle 0477000000')),undefined)

    await db.query("INSERT INTO oracle_budget_policies(version,mode,budget_cents,margin,daily_limit,monthly_limit,concurrency,reason) VALUES(1,'active',1000,20,5,20,3,'recette')")
    await transaction(c=>oracleAction(c,actor,{operation:'préférence',notice:'sanctuaire-v2',choix:'activer'}))
    for (const [question,mode] of [
      ['Explique Naëra XII, 12','lecture-scripturaire'],
      ['Inspire une méditation de Naëra XII, 12','méditation-scripturaire'],
    ] as const){
      const {id,task}=await ask(question)
      assert.equal(task?.voice?.mode,mode)
      assert(task && task.voice?.facts)
      assert.deepEqual(task.voice.facts.sources.map(s=>s.key),['ecriture-naera-12-12'])
      assert.equal(task.config.voice,oracleVoiceVersion)
      await completeOracleGeneration(task,undefined,undefined,undefined,(config,request)=>voiceOracleGemini(config,request,
        async (_url,options)=>{
          const input=JSON.parse(JSON.parse(String(options?.body)).contents[0].parts[0].text)
          assert.deepEqual(input.sources,['ecriture-naera-12-12'])
          assert(!input.question.includes('12'))
          return Response.json({
            usageMetadata:{promptTokenCount:2000,candidatesTokenCount:100,totalTokenCount:2100},
            candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({
              type:mode,titre:'Verset du gardien',
              versets:['La garde donne d’abord un devoir à celui qui reçoit.','Une clef sert ceux qui auront besoin de la porte.'],
              sources:input.sources,faits_utilises:['f1'],
            })}]}}],
          })
        },async()=> 'jeton-fictif'))
      const answer=await oraclePreview(db,actor.person,id)
      assert(answer)
      assert.equal(answer.lines[0],task.voice.facts.lines[0])
      assert.match(renderToStaticMarkup(createElement(OracleVerse,answer)),mode==='lecture-scripturaire'?/Interprétation/u:/Méditation/u)
      assert.equal(oracleTransmissible(answer),mode==='lecture-scripturaire')
      assert.equal((await one(db,'SELECT state FROM oracle_generation_ledger WHERE id=$1',[id]))?.state,'réglée')
      process.env.OUTRECIEL_SOUFFLE_INTEGRAL='0'
      assert.equal(await oraclePreview(db,actor.person,id),undefined)
      process.env.OUTRECIEL_SOUFFLE_INTEGRAL='1'
    }
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
