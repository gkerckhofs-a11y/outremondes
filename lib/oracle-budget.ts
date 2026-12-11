import { audit, field, one, requireThat, rows, type Db, type Fields } from './db'
import { uuid } from './politics'
import { geminiLimits, oracleGeminiConfig, type GeminiConfig, type GeminiResult } from './oracle-gemini'

export const oracleBudgetPath = '/regie/oracle'
// Montants de test en micro-euros. Le simulateur n’utilise aucun tarif fournisseur.
const perMillionInput = 250_000
const perMillionOutput = 1_500_000
const maxInput = 4000
const maxOutput = 700
const microsPerCent = 10_000
const pending = "state IN ('réservée','incertaine')"

type Mode = 'désactivée' | 'recette' | 'active' | 'suspendue'
type Provider = 'simulation' | 'gemini'
type Policy = {
  version: number; mode: Mode; budget_cents: number; margin: number; daily_limit: number
  monthly_limit: number; concurrency: number; reason: string; changed_at?: Date
}
type Scenario = typeof oracleSimulationCases[number][0]
type Generation = {
  id: string; account: string; policy: number; scenario: Scenario; state: string; provider:Provider
  reserved: number; actual: number|null; input_tokens: number|null; output_tokens: number|null
  input_rate: number; output_rate: number; input_limit: number; output_limit: number
  requested_at: Date; settlement_note: string|null; month: string
}

type LedgerEntry = Pick<Generation,'id'|'policy'|'provider'|'scenario'|'state'|'reserved'|'actual'|'requested_at'|'settlement_note'|'month'>

export const oracleSimulationCases = [
  ['réussite','Réponse reçue'],
  ['attente','Appel encore en cours'],
  ['panne','Délai dépassé, coût inconnu'],
  ['échec-facturé','Réponse indisponible, coût connu'],
  ['dépassement','Dépassement de la réservation'],
] as const

const cost = (input: number, output: number, inputRate=perMillionInput, outputRate=perMillionOutput) =>
  Math.ceil((input*inputRate+output*outputRate)/1_000_000)
const maximum = cost(maxInput,maxOutput)

const initialPolicy: Policy = {
  version:0, mode:'désactivée', budget_cents:1000, margin:20, daily_limit:5,
  monthly_limit:20, concurrency:3, reason:'Paramètres initiaux de simulation',
}
export async function oracleBudgetPolicy(db: Db) {
  return await one<Policy>(db,'SELECT * FROM oracle_budget_policies ORDER BY version DESC LIMIT 1') ?? initialPolicy
}
const localPeriod = "SELECT (transaction_timestamp() AT TIME ZONE 'Europe/Brussels')::date AS day, date_trunc('month',transaction_timestamp() AT TIME ZONE 'Europe/Brussels')::date AS month"

async function totals(db: Db, account: string|null=null, provider:Provider='simulation') {
  return (await one<{month:string;spent:number;reserved:number;count:number;daily:number;monthly:number;pending:number;uncertain:number;mine:number;input_tokens:number;output_tokens:number;errors:number;settled:number}>(db,`
    WITH t AS (${localPeriod})
    SELECT to_char(t.month,'YYYY-MM') AS month,
      coalesce(sum(g.actual) FILTER (WHERE g.month=t.month),0)::int spent,
      coalesce(sum(g.reserved) FILTER (WHERE g.month=t.month AND ${pending}),0)::int reserved,
      count(*) FILTER (WHERE g.month=t.month)::int count,
      count(*) FILTER (WHERE g.account=$1 AND g.day=t.day AND (g.state<>'annulée' AND (g.provider<>'gemini' OR g.state<>'échec-facturé')))::int daily,
      count(*) FILTER (WHERE g.account=$1 AND g.month=t.month AND (g.state<>'annulée' AND (g.provider<>'gemini' OR g.state<>'échec-facturé')))::int monthly,
      count(*) FILTER (WHERE ${pending})::int pending,
      count(*) FILTER (WHERE state='incertaine' OR state='réservée' AND requested_at<now()-interval '1 minute')::int uncertain,
      count(*) FILTER (WHERE g.account=$1 AND ${pending})::int mine,
      coalesce(sum(g.input_tokens) FILTER (WHERE g.month=t.month),0)::int input_tokens,
      coalesce(sum(g.output_tokens) FILTER (WHERE g.month=t.month),0)::int output_tokens,
      count(g.actual) FILTER (WHERE g.month=t.month)::int settled,
      count(*) FILTER (WHERE g.month=t.month AND g.scenario IN ('panne','échec-facturé','dépassement'))::int errors
    FROM t LEFT JOIN oracle_generation_ledger g ON g.provider=$2 AND (g.month=t.month OR ${pending})
    GROUP BY t.month,t.day`,[account,provider]))!
}

function ceiling(policy: Policy) {
  return policy.budget_cents*microsPerCent*(100-policy.margin)/100
}

async function changePolicy(db: Db, policy: Policy, actor: string, reason: string) {
  await db.query(`INSERT INTO oracle_budget_policies
    (version,mode,budget_cents,margin,daily_limit,monthly_limit,concurrency,changed_by,reason)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[
    policy.version+1,policy.mode,policy.budget_cents,policy.margin,policy.daily_limit,policy.monthly_limit,
    policy.concurrency,actor,reason,
  ])
  await audit(db,actor,'oracle.budget',String(policy.version+1),reason)
}

// Le contrôleur d’action exécute ces mutations dans transaction(), avec verrou de campagne.
export async function reserveOracleSimulation(db: Db, account: string, id: string, scenario: Scenario) {
  requireThat(uuid(id) && oracleSimulationCases.some(([value])=>value===scenario),'oracle_budget','Référence de simulation invalide.')
  const existing = await one<Generation>(db,'SELECT * FROM oracle_generation_ledger WHERE id=$1',[id])
  if (existing) {
    requireThat(existing.account===account && existing.scenario===scenario,'oracle_budget','Cette référence appartient à un autre essai.')
    return false
  }
  const policy = await oracleBudgetPolicy(db)
  requireThat(policy.mode==='recette','oracle_budget','Les simulations sont fermées.')
  const used = await totals(db,account)
  requireThat(used.daily<policy.daily_limit && used.monthly<policy.monthly_limit,'oracle_budget','Le quota de ce compte est atteint.')
  requireThat(!used.mine && used.pending<policy.concurrency,'oracle_budget','Un essai reste en cours ou la limite simultanée est atteinte.')
  requireThat(used.spent+used.reserved+maximum<=ceiling(policy),'oracle_budget','Le budget simulé disponible est insuffisant.')
  await db.query(`INSERT INTO oracle_generation_ledger(id,account,policy,provider,scenario,day,month,reserved,state,
      input_rate,output_rate,input_limit,output_limit)
    SELECT $1,$2,$3,'simulation',$4,t.day,t.month,$5,'réservée',$6,$7,$8,$9 FROM (${localPeriod}) t`,
    [id,account,policy.version,scenario,maximum,perMillionInput,perMillionOutput,maxInput,maxOutput])
  return true
}

async function settle(db: Db, actor: string, id: string, result: 'réglée'|'annulée'|'échec-facturé'|'dépassement', note: string) {
  requireThat(uuid(id),'oracle_budget','Référence de simulation invalide.')
  const generation = await one<Generation>(db,'SELECT * FROM oracle_generation_ledger WHERE id=$1',[id])
  requireThat(generation?.provider==='simulation','oracle_budget','Simulation indisponible.')
  if (generation.actual!==null) return
  const input = result==='annulée' ? 0 : result==='dépassement' ? 6000 : 3000
  const output = result==='annulée' ? 0 : result==='dépassement' ? 1200 : 500
  const actual = cost(input,output,generation.input_rate,generation.output_rate)
  const anomalous = actual>generation.reserved || input>generation.input_limit || output>generation.output_limit
  await db.query(`UPDATE oracle_generation_ledger SET actual=$2,input_tokens=$3,output_tokens=$4,state=$5,
    settled_at=now(),settlement_note=$6 WHERE id=$1`,
    [id,actual,input,output,anomalous ? 'anomalie' : result,note])
  if (anomalous) {
    const policy = await oracleBudgetPolicy(db)
    await changePolicy(db,{...policy,mode:'suspendue'},actor,'Anomalie simulée · dépassement de la réservation')
  }
  await audit(db,actor,'oracle.rapprochement',id)
}

// Les appelants réservent et rapprochent sous le verrou transactionnel de campagne.
export async function oracleResonances(db:Db, account:string, config:GeminiConfig) {
  const policy=await oracleBudgetPolicy(db)
  const used=await totals(db,account,'gemini')
  const {input,output}=geminiLimits(config)
  const reserve=cost(input,output,config.inputRate,config.outputRate)
  const available=Math.max(0, Math.min(
    Math.min(5,policy.daily_limit)-used.daily,
    Math.min(20,policy.monthly_limit)-used.monthly,
  ))
  return {
    available,
    paused:policy.mode!=='active' || used.uncertain>0 || used.spent+used.reserved+reserve>ceiling(policy),
  }
}

export async function reserveGemini(db:Db, account:string, id:string, config:GeminiConfig) {
  const policy=await oracleBudgetPolicy(db)
  if (policy.mode!=='active' || !uuid(id) || await one(db,'SELECT 1 FROM oracle_generation_ledger WHERE id=$1',[id]))
    return false
  const used=await totals(db,account,'gemini')
  const {input,output}=geminiLimits(config)
  const reserve=cost(input,output,config.inputRate,config.outputRate)
  if (used.uncertain || used.daily>=Math.min(5,policy.daily_limit) || used.monthly>=Math.min(20,policy.monthly_limit) ||
      used.pending>=policy.concurrency || used.spent+used.reserved+reserve>ceiling(policy) ||
      await one(db,`SELECT 1 FROM oracle_generation_ledger WHERE account=$1 AND ${pending}`,[account])) return false
  await db.query(`INSERT INTO oracle_generation_ledger(id,account,policy,provider,model,scenario,day,month,reserved,state,
      input_rate,output_rate,input_limit,output_limit)
    SELECT $1,$2,$3,'gemini',$4,'attente',t.day,t.month,$5,'réservée',$6,$7,$8,$9 FROM (${localPeriod}) t`,
    [id,account,policy.version,config.model,reserve,config.inputRate,config.outputRate,input,output])
  return true
}

export async function claimGemini(db:Db, account:string, id:string) {
  const claimed=await db.query(`UPDATE oracle_generation_ledger SET settlement_note='Appel engagé'
    WHERE id=$1 AND account=$2 AND provider='gemini' AND state='réservée' AND settlement_note IS NULL`,[id,account])
  return claimed.rowCount===1
}

export async function settleGemini(db:Db, actor:string, id:string, result:GeminiResult, verifiedUsage=false) {
  const entry=await one<Generation>(db,"SELECT * FROM oracle_generation_ledger WHERE id=$1 AND provider='gemini'",[id])
  if (!entry || entry.actual!==null || !verifiedUsage && (entry.account!==actor || entry.state!=='réservée')) return false
  if ('usage' in result && result.usage===null) {
    await db.query("UPDATE oracle_generation_ledger SET state='incertaine',scenario='panne',settlement_note=$2 WHERE id=$1",[id,'Usage à confirmer auprès du fournisseur'+(result.reason ? ' · '+result.reason : '')])
    return false
  }
  const sent='usage' in result
  const {input,output}=sent ? result.usage! : {input:0,output:0}
  const actual=cost(input,output,entry.input_rate,entry.output_rate)
  const anomalous=actual>entry.reserved || input>entry.input_limit || output>entry.output_limit
  const state=anomalous ? 'anomalie' : !sent ? 'annulée' : result.answer || verifiedUsage ? 'réglée' : 'échec-facturé'
  const scenario=state==='anomalie' ? 'dépassement' : state==='réglée' ? 'réussite' : sent ? 'échec-facturé' : 'attente'
  await db.query(`UPDATE oracle_generation_ledger SET actual=$2,input_tokens=$3,output_tokens=$4,state=$5,scenario=$6,
    settled_at=now(),settlement_note=$7 WHERE id=$1`,[id,actual,input,output,state,scenario,verifiedUsage
      ? 'Compte vérifié contre le relevé fournisseur' : result.reason ?? (sent ? result.answer ? 'Réponse fournisseur validée' : 'Sortie fournisseur rejetée' : 'Requête non envoyée')])
  if (anomalous) {
    const policy=await oracleBudgetPolicy(db)
    if (policy.mode==='active') await changePolicy(db,{...policy,mode:'désactivée'},actor,'Anomalie Gemini · limites de réservation dépassées')
  }
  return state==='réglée' && !verifiedUsage
}

export async function oracleBudgetOverview(db: Db) {
  const policy = await oracleBudgetPolicy(db)
  const [usage,gemini,recent,history] = await Promise.all([
    totals(db),
    totals(db,null,'gemini'),
    rows<LedgerEntry>(db,`SELECT id,policy,provider,scenario,state,reserved,actual,requested_at,settlement_note,
      to_char(month,'YYYY-MM') AS month FROM oracle_generation_ledger
      ORDER BY (${pending}) DESC,requested_at DESC LIMIT 30`),
    rows<Policy>(db,'SELECT * FROM oracle_budget_policies ORDER BY version DESC LIMIT 10'),
  ])
  const cap=ceiling(policy)
  const exposure=usage.spent+usage.reserved
  const ratio=cap>0 ? exposure/cap : Number(exposure>0)
  const projections = [50,100,300,600,1000].map(accounts => {
    const attempts=accounts*policy.monthly_limit
    const amount=attempts*cost(3000,500)
    return { accounts, attempts, amount, exceeds:amount>cap }
  })
  return {policy,usage,gemini,recent,history,cap,remaining:Math.max(0,cap-exposure),ratio,maximum,projections}
}

function whole(f: Fields, key: string, min: number, max: number) {
  const raw = field(f,key,4)
  const value = Number(raw)
  requireThat(/^\d+$/.test(raw) && value>=min && value<=max,'oracle_budget','Paramètre hors limites.')
  return value
}

export async function runOracleBudgetAction(db: Db, actor: string, f: Fields) {
  const policy = await oracleBudgetPolicy(db)
  const op = field(f,'operation',40)
  if (op==='paramétrer') {
    requireThat(field(f,'version',10)===String(policy.version),'oracle_budget','Les paramètres ont changé. Rechargez la Régie avant de les modifier.')
    const mode = field(f,'mode',20) as Mode
    requireThat(['désactivée','recette','active','suspendue'].includes(mode),'oracle_budget','État de recette inconnu.')
    requireThat(mode!=='active' || oracleGeminiConfig(),'oracle_budget','Le projet Gemini Europe et ses paramètres validés sont requis.')
    const budget = field(f,'budget',6)
    requireThat(/^\d{1,2}(?:[.,]\d{1,2})?$/.test(budget),'oracle_budget','Indiquez un budget en euros, au centime près.')
    const [units,cents=''] = budget.split(/[.,]/)
    const budget_cents = Number(units)*100+Number(cents.padEnd(2,'0'))
    requireThat(budget_cents<=1000,'oracle_budget','Le budget ne peut dépasser 10 €.')
    const daily_limit = whole(f,'journalier',1,mode==='active'?5:100), monthly_limit = whole(f,'mensuel',daily_limit,mode==='active'?20:1000)
    await changePolicy(db,{...policy,mode,budget_cents,daily_limit,monthly_limit,
      margin:whole(f,'marge',10,90),concurrency:whole(f,'concurrence',1,20)},actor,field(f,'motif',500))
    return
  }
  if (op==='suspendre') {
    if (policy.mode!=='suspendue') await changePolicy(db,{...policy,mode:'suspendue'},actor,'Arrêt manuel par la Régie')
    return
  }
  const id = field(f,'id',36)
  if (op==='simuler') {
    const scenario = field(f,'scenario',24) as Scenario
    if (!await reserveOracleSimulation(db,actor,id,scenario)) return
    if (scenario==='panne') {
      await db.query("UPDATE oracle_generation_ledger SET state='incertaine' WHERE id=$1",[id])
    } else if (scenario!=='attente') {
      await settle(db,actor,id,scenario==='réussite' ? 'réglée' : scenario,'Mesures synthétiques de recette')
    }
    return
  }
  if (op==='rapprocher-gemini') {
    const entry=uuid(id) && await one<Generation>(db,"SELECT * FROM oracle_generation_ledger WHERE id=$1 AND provider='gemini'",[id])
    requireThat(entry && ['réservée','incertaine'].includes(entry.state),'oracle_budget','Aucun usage Gemini à rapprocher.')
    const expired=Date.now()-new Date(entry.requested_at).getTime()>=60_000
    requireThat(expired,'oracle_budget','L’appel Gemini peut encore être en cours.')
    requireThat(f.releve==='oui','oracle_budget','Confirmez la vérification du relevé fournisseur.')
    const input=Number(field(f,'entrée',7)), output=Number(field(f,'sortie',7))
    requireThat([input,output].every(value=>Number.isSafeInteger(value) && value>=0 && value<=100_000),
      'oracle_budget','Renseignez les jetons facturés.')
    await settleGemini(db,actor,id,{usage:{input,output}},true)
    await audit(db,actor,'oracle.gemini.rapprochement',id)
    return
  }
  requireThat(op==='rapprocher','oracle_budget','Action de Régie inconnue.')
  requireThat(f.decision==='facturée' || f.decision==='non-facturée','oracle_budget','Confirmez l’issue du rapprochement.')
  await settle(db,actor,id,f.decision==='facturée' ? 'réglée' : 'annulée',field(f,'motif',500))
}
