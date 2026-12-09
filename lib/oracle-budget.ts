import { audit, field, one, requireThat, rows, type Db, type Fields } from './db'
import { uuid } from './politics'

export const oracleBudgetPath = '/regie/oracle'
// Montants de test en micro-euros. Le simulateur n’utilise aucun tarif fournisseur.
const perMillionInput = 250_000
const perMillionOutput = 1_500_000
const maxInput = 4000
const maxOutput = 700
const microsPerCent = 10_000
const pending = "state IN ('réservée','incertaine')"

type Mode = 'désactivée' | 'recette' | 'suspendue'
type Policy = {
  version: number; mode: Mode; budget_cents: number; margin: number; daily_limit: number
  monthly_limit: number; concurrency: number; reason: string; changed_at?: Date
}
type Scenario = typeof oracleSimulationCases[number][0]
type Generation = {
  id: string; account: string; policy: number; scenario: Scenario; state: string
  reserved: number; actual: number|null; input_tokens: number|null; output_tokens: number|null
  input_rate: number; output_rate: number; input_limit: number; output_limit: number
  requested_at: Date; settlement_note: string|null; month: string
}

type LedgerEntry = Pick<Generation,'id'|'policy'|'scenario'|'state'|'reserved'|'actual'|'requested_at'|'settlement_note'|'month'>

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

async function totals(db: Db, account: string|null=null) {
  return (await one<{month:string;spent:number;reserved:number;count:number;daily:number;monthly:number;pending:number;mine:number;input_tokens:number;output_tokens:number;errors:number;settled:number}>(db,`
    WITH t AS (${localPeriod})
    SELECT to_char(t.month,'YYYY-MM') AS month,
      coalesce(sum(g.actual) FILTER (WHERE g.month=t.month),0)::int spent,
      coalesce(sum(g.reserved) FILTER (WHERE g.month=t.month AND ${pending}),0)::int reserved,
      count(*) FILTER (WHERE g.month=t.month)::int count,
      count(*) FILTER (WHERE g.account=$1 AND g.day=t.day)::int daily,
      count(*) FILTER (WHERE g.account=$1 AND g.month=t.month)::int monthly,
      count(*) FILTER (WHERE ${pending})::int pending,
      count(*) FILTER (WHERE g.account=$1 AND ${pending})::int mine,
      coalesce(sum(g.input_tokens) FILTER (WHERE g.month=t.month),0)::int input_tokens,
      coalesce(sum(g.output_tokens) FILTER (WHERE g.month=t.month),0)::int output_tokens,
      count(g.actual) FILTER (WHERE g.month=t.month)::int settled,
      count(*) FILTER (WHERE g.month=t.month AND g.scenario IN ('panne','échec-facturé','dépassement'))::int errors
    FROM t LEFT JOIN oracle_generation_ledger g ON g.month=t.month OR ${pending}
    GROUP BY t.month,t.day`,[account]))!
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
  requireThat(generation,'oracle_budget','Simulation indisponible.')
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

export async function oracleBudgetOverview(db: Db) {
  const policy = await oracleBudgetPolicy(db)
  const [usage,recent,history] = await Promise.all([
    totals(db),
    rows<LedgerEntry>(db,`SELECT id,policy,scenario,state,reserved,actual,requested_at,settlement_note,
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
  return {policy,usage,recent,history,cap,remaining:Math.max(0,cap-exposure),ratio,maximum,projections}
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
    requireThat(['désactivée','recette','suspendue'].includes(mode),'oracle_budget','État de recette inconnu.')
    const budget = field(f,'budget',6)
    requireThat(/^\d{1,2}(?:[.,]\d{1,2})?$/.test(budget),'oracle_budget','Indiquez un budget en euros, au centime près.')
    const [units,cents=''] = budget.split(/[.,]/)
    const budget_cents = Number(units)*100+Number(cents.padEnd(2,'0'))
    requireThat(budget_cents<=1000,'oracle_budget','Le budget simulé ne peut dépasser 10 €.')
    const daily_limit = whole(f,'journalier',1,100), monthly_limit = whole(f,'mensuel',daily_limit,1000)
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
  requireThat(op==='rapprocher','oracle_budget','Action de Régie inconnue.')
  requireThat(f.decision==='facturée' || f.decision==='non-facturée','oracle_budget','Confirmez l’issue du rapprochement.')
  await settle(db,actor,id,f.decision==='facturée' ? 'réglée' : 'annulée',field(f,'motif',500))
}
