import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { catalogue } from '../lib/catalogue'
import { materials, profiles, standardCapacity, type Material, type Profile } from '../lib/economy-rules'
import { defaultActivityCosts } from '../lib/individual-modules'

const seed = 20261203
const daysPerCycle = 14
const cycles = 16
const startingCredits = { personnage: 3, maison: 6 }
const startingStock = { V: 4, A: 2, N: 1 }
const budgets = [10, 14, 18]
const cohorts = [
  { label: 'Petite', houses: 6, houseSizes: [5, 7] },
  { label: 'Moyenne', houses: 18, houseSizes: [6, 8, 10] },
  { label: 'Grande', houses: 48, houseSizes: [8, 10, 12] },
]
const policies = [
  { label: 'Aucun versement', quarters: 0 },
  { label: 'Versement mesuré', quarters: 1 },
  { label: 'Versement généreux', quarters: 3 },
]
const attendance = [
  { label: 'Absent', share: 0.1, dailyChance: 0 },
  { label: 'Occasionnel', share: 0.3, dailyChance: 0.16 },
  { label: 'Régulier', share: 0.35, dailyChance: 0.4 },
  { label: 'Très actif', share: 0.25, dailyChance: 0.74 },
]
const activityDeck = [
  'commande', 'commande', 'commande', 'étude', 'étude', 'analyse', 'analyse', 'œuvre', 'œuvre', 'recherche',
] as const
type Activity = (typeof activityDeck)[number]
type PlayerCycle = { cycle: number; requests: Activity[] }
type Player = {
  id: number
  job: string
  attendance: string
  entryCycle: number
  entryDay: number
  existingWithoutCredits: boolean
  plan: PlayerCycle[]
}
type House = { profile: Profile; policy: (typeof policies)[number]; members: Player[] }
type MaterialStock = Record<Material, number>
const emptyStock = (): MaterialStock => ({ V: 0, A: 0, N: 0 })

function deterministicDraw(initial: number) {
  let state = initial >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function choose<T>(items: readonly T[], draw: () => number) {
  return items[Math.floor(draw() * items.length)]!
}

function countLabels(labels: string[]) {
  const counts: Record<string, number> = {}
  for (const label of labels) counts[label] = (counts[label] ?? 0) + 1
  return counts
}

function makeCohort(cohort: (typeof cohorts)[number], scenarioIndex: number) {
  const scenarioSeed = seed + scenarioIndex
  const draw = deterministicDraw(scenarioSeed)
  const profileNames = Object.keys(profiles) as Profile[]
  let nextPlayer = 0
  const houses: House[] = Array.from({ length: cohort.houses }, (_, index) => {
    const members: Player[] = Array.from({ length: cohort.houseSizes[index % cohort.houseSizes.length]! }, () => {
      const id = nextPlayer++
      const late = draw() < 0.15
      const existingWithoutCredits = !late && draw() < 0.17
      const entryCycle = late ? 2 + Math.floor(draw() * 5) : 1
      const entryDay = late ? 1 + Math.floor(draw() * (daysPerCycle - 1)) : 0
      const attendanceDraw = draw()
      let share = 0
      const mode = attendance.find((entry) => attendanceDraw < (share += entry.share))!
      const plan: PlayerCycle[] = []
      for (let cycle = entryCycle; cycle <= cycles; cycle++) {
        const requests: Activity[] = []
        for (let day = cycle === entryCycle ? entryDay : 0; day < daysPerCycle; day++) {
          if (draw() >= mode.dailyChance) continue
          requests.push(choose(activityDeck, draw))
          if (mode.label === 'Très actif' && draw() < 0.25) requests.push(choose(activityDeck, draw))
        }
        plan.push({ cycle, requests })
      }
      return {
        id, job: catalogue.jobs[id % catalogue.jobs.length]!.id, attendance: mode.label,
        entryCycle, entryDay, existingWithoutCredits, plan,
      }
    })
    return { profile: profileNames[index % profileNames.length]!, policy: policies[index % policies.length]!, members }
  })
  return { houses, scenarioSeed }
}

function simulate(houses: House[], budget: number) {
  const accounts = houses.map(() => ({ balance: 0, distribution: 0, stock: { ...startingStock } }))
  const purses = new Map<number, number>()
  const stockOverflow = emptyStock()
  const stockProduced = emptyStock()
  let creditsIssued = 0
  let creditsTransferred = 0
  const periods = []
  for (let cycle = 1; cycle <= cycles; cycle++) {
    let cIssued = 0
    let cTransferred = 0
    const produced = emptyStock()
    const overflow = emptyStock()
    for (const [index, house] of houses.entries()) {
      const account = accounts[index]!
      const start = cycle === 1 ? startingCredits.maison : 0
      const yieldNow = profiles[house.profile]
      account.balance += start + yieldNow.C
      cIssued += start + yieldNow.C
      for (const material of materials) {
        const units = yieldNow[material]
        const received = Math.min(units, standardCapacity[material] - account.stock[material])
        account.stock[material] += received
        produced[material] += units
        overflow[material] += units - received
      }

      const openingMembers = house.members.filter(player => player.entryCycle < cycle || (player.entryCycle === cycle && player.entryDay === 0))
      for (const player of openingMembers.filter(player => player.entryCycle === cycle)) {
        assert(!purses.has(player.id), 'Une dotation initiale par personnage')
        const initial = player.existingWithoutCredits ? 0 : startingCredits.personnage
        purses.set(player.id, initial)
        cIssued += initial
      }
      const distribution = openingMembers.length ? Math.floor(yieldNow.C * house.policy.quarters / 4) : 0
      const candidates = openingMembers.slice()
      for (let credit = 0; credit < distribution; credit++) {
        candidates.sort((a, b) => purses.get(a.id)! - purses.get(b.id)! || a.id - b.id)
        const recipient = candidates[0]!
        purses.set(recipient.id, purses.get(recipient.id)! + 1)
      }
      account.balance -= distribution
      account.distribution += distribution
      cTransferred += distribution

      for (const player of house.members.filter(player => player.entryCycle === cycle && player.entryDay > 0)) {
        assert(!purses.has(player.id), 'Une dotation initiale par personnage')
        purses.set(player.id, startingCredits.personnage)
        cIssued += startingCredits.personnage
      }
    }

    const enrolled = houses.flatMap(house => house.members).filter(player => player.entryCycle <= cycle)
    let attempted = 0
    let accepted = 0
    let spent = 0
    let rejectedPoints = 0
    let active = 0
    let absent = 0
    let exhausted = 0
    let activeWithoutCredits = 0
    let exhaustedWithoutCredits = 0
    let attemptsWithNoPoints = 0
    let firstActivityWithoutCredits = 0
    for (const player of enrolled) {
      const requests = player.plan[cycle - player.entryCycle]!.requests
      if (!requests.length) {
        absent++
        continue
      }
      active++
      const withoutCredits = purses.get(player.id) === 0
      if (withoutCredits) activeWithoutCredits++
      let remaining = budget
      let firstAccepted = false
      for (const activity of requests) {
        const cost = defaultActivityCosts[activity]
        attempted++
        if (remaining === 0) attemptsWithNoPoints++
        if (cost > remaining) {
          rejectedPoints += cost
          continue
        }
        if (!firstAccepted && withoutCredits) firstActivityWithoutCredits++
        firstAccepted = true
        accepted++
        spent += cost
        remaining -= cost
      }
      assert(remaining >= 0, 'Un budget de PA ne peut pas devenir négatif')
      if (remaining === 0) {
        exhausted++
        if (withoutCredits) exhaustedWithoutCredits++
      }
    }
    creditsIssued += cIssued
    creditsTransferred += cTransferred
    const houseCash = accounts.reduce((sum, account) => sum + account.balance, 0)
    const personalCash = [...purses.values()].reduce((sum, purse) => sum + purse, 0)
    assert(accounts.every(account => account.balance >= 0) && [...purses.values()].every(purse => purse >= 0), 'Un solde ne peut pas devenir négatif')
    assert.equal(houseCash + personalCash, creditsIssued, 'Les distributions conservent les crédits')
    assert.equal(active + absent, enrolled.length, 'Les comptes actifs et absents réconcilient la cohorte')
    assert(spent <= enrolled.length * budget, 'La somme des PA dépensés est bornée par les dotations')

    const stocks = emptyStock()
    for (const material of materials) {
      stockOverflow[material] += overflow[material]
      stockProduced[material] += produced[material]
      stocks[material] = accounts.reduce((sum, account) => sum + account.stock[material], 0)
      assert.equal(stocks[material] + stockOverflow[material], startingStock[material] * houses.length + stockProduced[material],
        'La production et les excédents réconcilient les stocks')
    }
    periods.push({
      cycle, crédit: { créé: cIssued, retiré: 0, distribué: cTransferred, maisons: houseCash, personnages: personalCash },
      ressources: { produites: produced, excédents: overflow, stock: stocks },
      personnages: {
        inscrits: enrolled.length, actifs: active, sansDemande: absent,
        arrivéesEnCours: enrolled.filter(player => player.entryCycle === cycle && player.entryDay > 0).length,
        sansCrédit: [...purses.values()].filter(purse => purse === 0).length,
        actifsSansCrédit: activeWithoutCredits, sansCréditNiPa: exhaustedWithoutCredits,
        premièreActionTestSansCrédit: firstActivityWithoutCredits,
      },
      pa: {
        dotés: enrolled.length * budget, dépensés: spent, nonDépensés: enrolled.length * budget - spent,
        épuisés: exhausted, demandes: attempted, demandesÀZéro: attemptsWithNoPoints,
        acceptées: accepted, refusées: attempted - accepted, paRefusés: rejectedPoints,
      },
    })
  }
  const final = periods.at(-1)!
  return {
    budget, créditsCréés: creditsIssued, créditsDistribués: creditsTransferred,
    distributionsParPolitique: policies.map(policy => ({
      politique: policy.label,
      crédits: accounts.reduce((sum, account, index) => sum + (houses[index]!.policy === policy ? account.distribution : 0), 0),
    })),
    demandesPA: periods.reduce((sum, row) => sum + row.pa.demandes, 0),
    refusPA: periods.reduce((sum, row) => sum + row.pa.refusées, 0),
    dépensesPA: periods.reduce((sum, row) => sum + row.pa.dépensés, 0),
    budgetsÉpuisés: periods.reduce((sum, row) => sum + row.pa.épuisés, 0),
    demandesÀZéro: periods.reduce((sum, row) => sum + row.pa.demandesÀZéro, 0),
    actifsSansCrédit: periods.reduce((sum, row) => sum + row.personnages.actifsSansCrédit, 0),
    sansCréditNiPa: periods.reduce((sum, row) => sum + row.personnages.sansCréditNiPa, 0),
    premièresActionsTestSansCrédit: periods.reduce((sum, row) => sum + row.personnages.premièreActionTestSansCrédit, 0),
    stockProduced, stockOverflow, final, periods,
  }
}

const results = cohorts.map((cohort, index) => {
  const { houses, scenarioSeed } = makeCohort(cohort, index)
  const players = houses.flatMap(house => house.members)
  const scenarios = budgets.map(budget => simulate(houses, budget))
  for (const variant of scenarios.slice(1)) {
    assert.equal(variant.créditsCréés, scenarios[0]!.créditsCréés, 'Le nombre de PA ne change pas la masse de crédits')
    assert.equal(variant.créditsDistribués, scenarios[0]!.créditsDistribués, 'Les distributions sont comparées à comportement égal')
    assert.equal(variant.demandesPA, scenarios[0]!.demandesPA, 'Les variantes utilisent exactement les mêmes demandes')
  }
  return {
    ...cohort, seed: scenarioSeed, personnages: players.length,
    profils: countLabels(houses.map(house => house.profile)), métier: countLabels(players.map(player => player.job)),
    assiduité: countLabels(players.map(player => player.attendance)),
    entréesTardives: players.filter(player => player.entryDay > 0).length,
    historiquesSansCrédit: players.filter(player => player.existingWithoutCredits).length,
    scenarios,
  }
})

const output = process.argv.includes('--detail') ? results : results.map(result => ({
  ...result, scenarios: result.scenarios.map(({ periods, ...summary }) => summary),
}))
const checksum = createHash('sha256').update(JSON.stringify(results)).digest('hex')
console.log(JSON.stringify({ seed, cycles, joursParCycle: daysPerCycle, contrôle: checksum, cohortes: output }, null, 2))
