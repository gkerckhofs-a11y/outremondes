import { randomUUID } from 'node:crypto'
import { one, pool, transaction } from '../lib/db'
import { oracleBudgetPolicy } from '../lib/oracle-budget'
import { completeOracleGeneration, oracleAction, oraclePreview, oracleReader, type OracleGeneration } from '../lib/oracle-recipe'
import { currentSanctuaryNotice, oraclePreference, sanctuaryGeminiConfig } from '../lib/oracle-sanctuary'
import { oracleComposedVersion, geminiMeditationPrefix } from '../lib/oracle-voice-style'
import { oracleVoiceCases } from './oracle-voice-cases'

const args=process.argv.slice(2)
if (!args.length || args.length===1 && args[0]==='--corpus') {
  for (const entry of oracleVoiceCases) console.log(JSON.stringify(entry))
} else {
  const [operation,account,selection]=args
  if (args.length!==3 || operation!=='--essais-eu-autorises' || process.env.CAMPAIGN_KIND!=='test' ||
      !account || !selection) throw new Error('Usage : --essais-eu-autorises COMPTE_DE_RECETTE ID[,ID…]')
  const ids=selection.split(',')
  const selected=oracleVoiceCases.filter(entry=>ids.includes(entry.id))
  if (ids.length!==selected.length || selected.length===0) throw new Error('Choisir des identifiants distincts du corpus.')
  const db=pool()
  const actor={id:account,elevated:false}
  try {
    const config=sanctuaryGeminiConfig()
    const reader=await oracleReader(db,actor)
    if (!reader || !config || await oraclePreference(db,account)!==true ||
        (await oracleBudgetPolicy(db)).mode!=='active') throw new Error('Compte, accord et politique active de recette requis.')
    for (const entry of selected) {
      const id=randomUUID()
      let task:OracleGeneration|undefined
      await transaction(c=>oracleAction(c,actor,{operation:'interroger',id,question:entry.question},value=>{task=value}))
      if (task) await completeOracleGeneration(task)
      const verse=await oraclePreview(db,reader.person,id)
      const ledger=await one(db,`SELECT state,input_tokens,output_tokens,reserved,actual,settlement_note
        FROM oracle_generation_ledger WHERE id=$1 AND account=$2`,[id,account])
      const generated=verse && oracleComposedVersion(verse.version)
      const origin=generated || verse?.version.startsWith(geminiMeditationPrefix) ? 'composition IA'
        : verse?.kind==='synthèse' ? 'sélection IA' : verse?.kind==='citation' ? 'citation' : 'locale'
      console.log(JSON.stringify({
        ...entry,origin,type:generated?.mode ?? verse?.kind, titre:verse?.title,versets:verse?.lines,
        references:verse?.sources.map(({key,href,fingerprint})=>({key,href,fingerprint})),
        version:verse?.version,notice:currentSanctuaryNotice(),modele:generated?.model ?? task?.config.model,
        reglages:config.voice ? {temperatureDocumentaire:0.55,temperatureLibre:0.9,exemples:2} : undefined,
        rapprochement:ledger ?? 'Aucune réservation',
        notes:{beaute:null,profondeur:null,pertinence:null,fidelite:null,diversite:null},
      }))
      if (ledger && ['incertaine','anomalie'].includes(ledger.state)) {
        process.exitCode=1
        break
      }
    }
  } finally { await db.end() }
}
