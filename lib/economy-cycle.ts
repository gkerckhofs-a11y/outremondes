import {openSupplies,freezeSupplies} from './supply-plans'
import { settleOfficialDuties } from './official-duty'
import {appointRecruits,commissionRecruits} from './war-recruitment'
import { foundingExerciseModes, openFoundingForces, openFoundingResources } from './founding-training'
import { expireAuraSales } from './aura-sales'
import { collectSoufflePledges } from './souffle-treasuries'
import { finishAuctions } from './auctions'
import { observePublication } from './pilot-observation'
import { projectModes } from './pass-mode'
import { resolveCommunions } from './professional-chapters'
import { freezeProfessions, closeProfessions } from './professional-actions'
import { openWar, closeWar, freezeWar, registerLegion } from './war-cycle'
import { resolveFreight, checkFreight } from './economy-freight'
import { createHash } from 'node:crypto'
import { audit, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, checkBooks, economyTest, houseAccount, latestCycle, post, storage, titledWorlds, type Move } from './economy-ledger'
import { appointIntendant, resolveProjects } from './economy-orders'
import { fiefIncome, materials } from './economy-rules'
import { snapshotIndividualModules } from './individual-modules'
import { openIndividualPoints } from './individual-pa'
import { awardCycleAura } from './aura'
import { expireCreditLetters } from './individual-credit'
import { administrationDue } from './individual-distribution'
import { expirePossessionTrades } from './possession-trade'
import { expireCommerce } from './comptoirs-contracts'
import { expireCollective } from './comptoirs-collective'
import { expireCompanyFinance } from './comptoirs-financement'
import { markOverdueLoans } from './comptoirs-patrimoine'
import { resolveCivilJourneys } from './civil-travel'

import { expireWork } from './workshops'
import { launchSquadron } from './war-orbit'
import { settleAssistance } from './house-assistance'
import { applicablePolicies, imperialContribution, imperialPolicy, postLevy, postTributes } from './feudal-tax'
import { closeFrontierColonies } from './frontier-colony'

async function openBooks(db: Db, n: number) {
  await db.query("UPDATE pro_communions SET state='échue' WHERE cycle<$1 AND state='active'",[n])
  await db.query("INSERT INTO eco_cycles(number,state) VALUES($1,'ouvert')", [n])
  const modules = await snapshotIndividualModules(db, n)
  const points = await openIndividualPoints(db, n)
  await awardCycleAura(db, n)
  const expiredLetters = await expireCreditLetters(db, n)
  const expiredTrades = await expirePossessionTrades(db, n)
  await expireCommerce(db)
  await expireCollective(db)
  await expireCompanyFinance(db)
  await markOverdueLoans(db)
  const civilArrivals = await resolveCivilJourneys(db, n)
  await db.query(`SELECT eco_register_grant(g) FROM grants g
    WHERE NOT EXISTS(SELECT FROM eco_operations o WHERE o.id='dotation/'||g.kind||'/'||g.beneficiary)
    ORDER BY g.issued_at,g.kind,g.beneficiary`)
  const manoeuvres=await openFoundingResources(db,n)
  await collectSoufflePledges(db,n)
  if (!await projectModes(db,n)) await db.query(`INSERT INTO eco_modes SELECT $1,id,CASE WHEN mode='Expansion' THEN 'Expansion' ELSE 'Conservation' END
    FROM houses WHERE state IN ('reconnu','historique')`, [n])
  await foundingExerciseModes(db,n)
  const effects = []
  const created:string[]=[]
  for (const p of await rows(db, "SELECT * FROM eco_projects WHERE cycle=$1 AND state='exécuté' ORDER BY id", [n - 1])) {
    if (p.task === 'établissement') await db.query("UPDATE pro_facilities SET state='actif',active_from=$2 WHERE id=$1 AND state='construit'",[p.id,n])
    else if (p.task === 'escadre'||p.task === 'légion') {
      const group=p.task==='escadre'?await launchSquadron(db,n,p.house,p.fief,p.id):await registerLegion(db,n,p.house,p.fief,'projet-'+p.id)
      if(group)created.push(group)
    }
    else if (p.task === 'réparer') await db.query('UPDATE eco_buildings SET damaged=false WHERE fief=$1 AND kind=$2', [p.fief, p.building])
    else await db.query('INSERT INTO eco_buildings(fief,kind,active_from,source) VALUES($1,$2,$3,$4)', [p.fief, p.building, n, p.id])
    effects.push({ projet: p.id, ouvrage: p.building })
  }
  await commissionRecruits(db,n,created)
  const fiscal = modules.some(m => m.module === 'fiscalité') ? await applicablePolicies(db,n) : new Map()
  const fiscalOn=modules.some(m=>m.module==='fiscalité')
  const common=fiscalOn?await imperialPolicy(db,n):undefined
  const receipts = []
  for (const w of await titledWorlds(db)) {
    const income=fiefIncome(w)
    if (!income || !w.controller) {
      receipts.push({ monde: w.name, résultat: 'En attente d’ouverture, de contrôle, de profil ou de titre daté' })
      continue
    }
    const {base,occupied,gross,admin,taxable}=income
    const owner = houseAccount(w.controller), { used, cap } = await storage(db, w.id, n)
    const received = { V: 0, A: 0, N: 0 }, lost = { V: 0, A: 0, N: 0 }
    const moves: Move[] = [{ asset: 'C', units: gross, from: 'source:production', to: owner },
    { asset: 'C', units: admin, from: owner, to: 'puits:administration' }]
    for (const asset of materials) {
      const expected = occupied ? 0 : base[asset]
      received[asset] = Math.min(expected, Math.max(0, cap[asset] - used[asset]))
      lost[asset] = expected - received[asset]
      moves.push({ asset, units: received[asset], from: 'source:production', to: owner, fief: w.id },
        { asset, units: lost[asset], from: 'source:production', to: 'puits:excédent', fief: w.id })
    }
    const detail = { fief: w.id, house: w.controller, profile: w.profile, reference: w.reference, occupied, gross, admin, received, lost }
    await post(db, { id: 'production/' + n + '/' + w.id, cycle: n, kind: 'production', label: 'Production de ' + w.name, detail }, moves)
    const pact = taxable && fiscal.get(w.holder)
    const imperial=!occupied && common?imperialContribution(gross,admin,common.rate):0
    if(common && !occupied && gross>0)await post(db,{id:'contribution-impériale/'+n+'/'+w.id,cycle:n,kind:'contribution-impériale',label:'Contribution au trésor impérial',
      detail:{fief:w.id,house:w.holder,document:common.document,rate:common.rate,gross,amount:imperial}},[{asset:'C',units:imperial,from:owner,to:'imperium:trésor'}])
    const assessment = pact ? await postLevy(db,n,w.id,pact,gross,admin,imperial) : undefined
    receipts.push({ monde: w.name, ...detail, ...(assessment && { fiscalité:assessment }) })
  }
  const tributes=fiscalOn?await postTributes(db,n):[]
  const aids = []
  for (const h of await rows(db, `SELECT q.house FROM welcome_waitlist q JOIN houses h ON h.id=q.house
    WHERE q.protected AND h.state='reconnu' AND EXISTS(SELECT FROM acts a WHERE a.house=h.id AND a.kind='reconnaissance')
    AND NOT EXISTS(SELECT FROM grants g WHERE g.beneficiary=q.house AND g.kind='premier-fief')
    AND NOT EXISTS(SELECT FROM fiefs f WHERE f.holder=q.house)
    AND (SELECT count(*) FROM eco_operations o WHERE o.kind='aide-accueil' AND o.detail->>'house'=q.house)<2 ORDER BY q.house`)) {
    await post(db, { id: 'accueil/' + n + '/' + h.house, cycle: n, kind: 'aide-accueil', label: 'Aide d’accueil', detail: { house: h.house } },
      [{ asset: 'C', units: 3, from: 'source:accueil', to: houseAccount(h.house) }])
    aids.push(h.house)
  }
  const armées = await openWar(db,n)
  const forcesFondatrices=await openFoundingForces(db,n)
  await appointRecruits(db,n)
  const individus = modules.length || expiredLetters || expiredTrades || civilArrivals
    ? {
      modules, lettresÉchues: expiredLetters, ...(tributes.length && {tributs:tributes}),
      ...(expiredTrades > 0 && { offresÉchues: expiredTrades }),
      ...(civilArrivals > 0 && { arrivéesCiviles: civilArrivals }),
      ...(points && { dotation: points.dotation, participants: points.personnages, empreintePA: points.empreinte }),
    }
    : undefined
  const supplies=await openSupplies(db,n)
  return { ...(supplies&&{approvisionnements:supplies}), ...(armées && { armées }), ...(manoeuvres && {manoeuvres:{...manoeuvres,forces:forcesFondatrices}}), ...(individus && { individus }), production: receipts, aides: aids, ouvrages: effects, charges: [], projets: [], convois: [] }
}
async function closeBooks(db: Db, n: number) {
  const civilArrivals = await resolveCivilJourneys(db, n)
  const expiredWork=await expireWork(db,n)
  const charges = []
  // Charges follow the opening snapshot. A change during a cycle cannot create a second bill.
  const due = await administrationDue(db, n)
  for (const d of due) {
    const owner = houseAccount(d.house), paid = await available(db, owner, 'C') >= 1
    await post(db, { id: 'charge/' + n + '/' + d.fief, cycle: n, kind: 'charge-stérile', label: 'Administration du fief stérile', detail: { ...d, paid } },
      paid ? [{ asset: 'C', units: 1, from: owner, to: 'puits:administration' }] : [])
    charges.push({ fief: d.fief, house: d.house, payée: paid })
  }
  const obligations=await settleAssistance(db,n,'avant-entretien')
  const communion = await resolveCommunions(db,n)
  const guerre = await closeWar(db,n,communion.groups)
  const projects = await resolveProjects(db, n)
  const freight = await resolveFreight(db, n)
  const colonies = await closeFrontierColonies(db,n)
  const assistance=obligations.concat(await settleAssistance(db,n,'après-combats'))
  const professions = await closeProfessions(db,n)
  await settleOfficialDuties(db,n)
  return { ...(assistance.length && {assistance}), ...(expiredWork && { travauxLibérés:expiredWork }), ...(guerre && { guerre }),
    ...(colonies.length>0 && {colonies}), ...(Object.values(professions).some(list=>list.length) || communion.receipts.length ? { professions: { ...professions, communions: communion.receipts } } : {}), ...(civilArrivals > 0 && { individus: { arrivéesCiviles: civilArrivals } }), production: [], aides: [], ouvrages: [], charges, projets: projects, convois: freight }
}
export type CycleStep = 'ouvrir' | 'publier'
export async function calculate(db: Db, n: number, step: CycleStep) {
  const last = await latestCycle(db)
  if (step === 'ouvrir') requireThat(n === (last?.number ?? 0) + 1 && (!last || last.state === 'publié'), 'cycle', 'Le cycle précédent doit être publié.')
  else requireThat(last?.number === n && last.state === 'gelé', 'cycle', 'Gelez les opérations avant de simuler la clôture.')
  const result = step === 'ouvrir' ? await openBooks(db, n) : await closeBooks(db, n)
  await checkBooks(db, n)
  await checkFreight(db)
  const totals = await rows(db, `SELECT resource,
    coalesce(sum(quantity) FILTER(WHERE debit LIKE 'source:%'),0)::bigint::text AS created,
    coalesce(sum(quantity) FILTER(WHERE credit LIKE 'puits:%'),0)::bigint::text AS consumed,
    coalesce(sum(quantity) FILTER(WHERE debit NOT LIKE 'source:%' AND credit NOT LIKE 'puits:%'),0)::bigint::text AS transferred
    FROM eco_moves GROUP BY resource ORDER BY resource`)
  const balances = await rows(db, 'SELECT owner,fief,resource,total::text FROM eco_balances ORDER BY owner,fief,resource')
  const modes = await rows(db, 'SELECT house,mode FROM eco_modes WHERE cycle=$1 ORDER BY house', [n])
  const hash = createHash('sha256').update(JSON.stringify([n, step, result, totals, balances, modes])).digest('hex')
  return { cycle: n, step, ...result, totals, hash }
}
export async function forecast(db: Db, n: number, step: CycleStep) {
  // A concurrent publication may have committed between loading the form and previewing it.
  const published = await one<{report: Awaited<ReturnType<typeof calculate>>}>(db,
    'SELECT report FROM eco_published_reports WHERE cycle=$1 AND step=$2', [n, step])
  if (published) return published.report
  // Runs the exact posting and invariant checks on the caller's transaction; no changes escape this savepoint.
  await db.query('SAVEPOINT eco_forecast')
  try { return await calculate(db, n, step) }
  finally { await db.query('ROLLBACK TO SAVEPOINT eco_forecast'); await db.query('RELEASE SAVEPOINT eco_forecast') }
}
export async function staffEconomy(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Cette régie est réservée à la campagne d’essai.')
  if (f.operation === 'mandat') return appointIntendant(db, a, f)
  const n = Number(f.cycle), last = await latestCycle(db)
  requireThat(Number.isSafeInteger(n) && n > 0, 'cycle', 'Numéro de cycle invalide.')
  if (f.operation === 'geler') {
    requireThat(last?.number === n && last.state !== 'publié', 'cycle', 'Cycle indisponible.')
    if (last.state === 'gelé') return
    await freezeSupplies(db,n)
    await expireAuraSales(db,n)
    await finishAuctions(db,n)
    await freezeWar(db,n)
    await freezeProfessions(db,n)
    await db.query("UPDATE eco_cycles SET state='gelé' WHERE number=$1", [n])
    await db.query("UPDATE eco_offers SET state='expirée' WHERE cycle=$1 AND state='ouverte'", [n])
    await db.query("UPDATE eco_private_deals SET state='expiré',updated_at=now() WHERE cycle=$1 AND state='discussion'",[n])
    await db.query("UPDATE eco_buy_orders SET state='expiré' WHERE cycle=$1 AND state='ouvert'", [n])
  } else {
    requireThat(f.operation === 'ouvrir' || f.operation === 'publier', 'cycle', 'Action de régie inconnue.')
    const step = f.operation
    const key = 'cycle/' + n + '/' + step
    const done = await one(db, 'SELECT detail FROM eco_operations WHERE id=$1', [key])
    if (done) {
      requireThat(done.detail.hash === f.empreinte, 'simulation', 'Cette référence appartient à un autre bilan.')
      return
    }
    const report = await calculate(db, n, step)
    requireThat(report.hash === f.empreinte, 'simulation', 'Le bilan a changé. Relancez la simulation avant de le valider.')
    await post(db, {      
id: key, cycle: n, kind: 'cycle', label: step === 'ouvrir' ? 'Ouverture du cycle' : 'Publication du cycle',
      actor: a.id, detail: { hash: report.hash, totals: report.totals }    
}, [])
    await db.query('INSERT INTO eco_published_reports(cycle,step,report) VALUES($1,$2,$3)', [n,step,report])
    await observePublication(db, n, step, report.hash)
    if (step === 'publier') await db.query("UPDATE eco_cycles SET state='publié',result=$2 WHERE number=$1", [n, report.hash])
  }
  await audit(db, a.id, 'économie.' + f.operation, String(n), 'Campagne d’essai')
}
