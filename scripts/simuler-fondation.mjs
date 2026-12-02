import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const catalogue = JSON.parse(readFileSync(new URL('../data/catalogue.json', import.meta.url)))
const records = JSON.parse(readFileSync(new URL('../data/mondes-accueil.json', import.meta.url)))
const profiles = ['Agricole', 'Industriel', 'Minier rare', 'Mixte']
const product = [
  [6, 0, 0],
  [0, 4, 0],
  [0, 0, 4],
  [2, 1, 0],
]

// Inputs for an offline sensitivity study. No game service imports this module.
export const defaults = {
  cycles: 4,
  preference: 'uniforme',
  stagger: false,
  alternatives: true,
  tariff: 3,
  local: 1,
  tribute: 0,
  price: 1,
  nacrePrice: 2,
  guildStock: 24,
  guildCash: 48,
  offerEvery: 4,
}
function distance(from, to) {
  const frontier = [[from, 0]],
    seen = new Set([from])
  for (const [name, n] of frontier) {
    if (name === to) return n
    for (const next of catalogue.systems.find((s) => s.name === name).links)
      if (!seen.has(next)) {
        seen.add(next)
        frontier.push([next, n + 1])
      }
  }
  throw Error('Systèmes non reliés')
}
export function simulate(options = {}) {
  const p = { ...defaults, ...options }
  const capacity = new Map()
  for (const r of records.filter((r) => r.opening === 'ouvert')) {
    const key = r.banner + '/' + r.profile
    capacity.set(key, (capacity.get(key) || 0) + 1)
  }
  const houses = [],
    queue = [],
    deliveries = [],
    dues = new Map()
  let preferred = 0,
    alternatives = 0,
    rations = 0,
    upkeepMissed = 0,
    treasuryLow = 6,
    guildN = p.guildStock,
    guildC = p.guildCash
  let bought = 0,
    paidLocal = 0,
    tariffs = 0,
    transits = 0,
    shipped = 0,
    landed = 0,
    transitTime = 0,
    blockedN = 0,
    blockedCash = 0,
    nominalTribute = 0
  let alertCycles = 0,
    waiting = 0
  for (const [b, h] of catalogue.houses.entries())
    for (let i = 0; i < 16; i++) {
      const intent = p.preference === 'uniforme' ? i % 4 : p.preference === 'ruée minière' ? 2 : 0
      const order = [intent, ...[0, 1, 2, 3].map((x) => (i + x) % 4).filter((x) => x !== intent)]
      const selected = (p.alternatives ? order : [intent]).find(
        (t) => capacity.get(h.id + '/' + profiles[t]) > 0,
      )
      if (selected === undefined) {
        waiting++
        continue
      }
      const key = h.id + '/' + profiles[selected]
      capacity.set(key, capacity.get(key) - 1)
      if (selected === intent) preferred++
      else alternatives++
      houses.push({
        system: h.home,
        banner: b,
        profile: selected,
        index: i,
        born: p.stagger ? 1 + ((b + i) % 4) : 1,
        c: 6,
        goods: [4, 2, 1],
        id: houses.length,
      })
    }
  for (let turn = 1; turn <= p.cycles; turn++) {
    const active = houses.filter((h) => h.born <= turn)
    for (const h of active) {
      h.c += 4
      product[h.profile].forEach((v, i) => (h.goods[i] += v))
      if (h.c >= 1 && (h.profile === 1 || h.profile === 2 || h.goods[0] >= 1)) {
        h.c--
        if (h.profile === 1 || h.profile === 2) rations++
        else h.goods[0]--
      } else upkeepMissed++
      const tribute = Math.min(h.c, p.tribute)
      h.c -= tribute
      nominalTribute += tribute
    }
    // A financed voluntary offer between distinct players, all freight <= 8 units.
    for (const seller of active.filter((h) => (h.id + turn) % p.offerEvery === 0)) {
      const partners = active.filter(
        (h) =>
          h.banner === (seller.banner + (seller.index % 3 === 0 ? 0 : 1)) % 6 &&
          h.id !== seller.id &&
          h.profile !== seller.profile,
      )
      const buyer = partners[(seller.index + turn) % partners.length]
      if (!buyer) continue
      const commodity = [0, 1, 2, 0][seller.profile],
        quantity = Math.min(2, seller.goods[commodity]),
        hops = distance(seller.system, buyer.system)
      if (!quantity) continue
      const fee = hops ? p.tariff * hops : p.local
      if (buyer.c < fee + p.price * quantity) {
        blockedCash++
        continue
      }
      seller.goods[commodity] -= quantity
      buyer.c -= fee + p.price * quantity
      shipped += quantity
      queue.push({ buyer, seller, commodity, quantity, hops, left: hops, created: turn })
    }
    const demand = queue.filter((q) => q.left > 0).length
    dues.set(turn, demand)
    const average = [...dues.values()].slice(-4)
    const d = Math.ceil(Math.max(demand, average.reduce((s, n) => s + n, 0) / average.length))
    if (guildN < 2 * d) {
      alertCycles++
      let target = Math.max(0, 3 * d - guildN)
      // Producers deliver local batches to the guild at their system's gate.
      const sellers = active.filter((h) => h.profile === 2)
      if (sellers.length) sellers.push(...sellers.splice(0, turn % sellers.length))
      for (const seller of sellers) {
        const qty = Math.min(8, seller.goods[2], target, Math.floor(guildC / p.nacrePrice))
        if (qty <= 0 || seller.c < p.local) continue
        seller.c -= p.local
        paidLocal += p.local
        seller.goods[2] -= qty
        seller.c += qty * p.nacrePrice
        guildC -= qty * p.nacrePrice
        guildN += qty
        bought += qty
        target -= qty
      }
    }
    const done = []
    for (const q of queue) {
      if (q.left > 0) {
        if (!guildN) {
          blockedN++
          continue
        }
        guildN--
        transits++
        q.left--
        guildC += p.tariff
        tariffs += p.tariff
      } else if (q.hops === 0) paidLocal += p.local
      if (!q.left) {
        done.push(q)
        landed += q.quantity
        q.buyer.goods[q.commodity] += q.quantity
        q.seller.c += q.quantity * p.price
        transitTime += turn - q.created + 1
        deliveries.push(q)
      }
    }
    for (const q of done) queue.splice(queue.indexOf(q), 1)
    treasuryLow = Math.min(treasuryLow, ...active.map((h) => h.c))
  }
  const wealth = profiles.map((_, i) =>
    houses.filter((h) => h.profile === i && h.born <= p.cycles).reduce((s, h) => s + h.c, 0),
  )
  const total = wealth.reduce((s, n) => s + n, 0)
  return {
    maisons: houses.length,
    premierChoix: preferred,
    alternatives,
    attente: waiting,
    profils: profiles.map((_, i) => houses.filter((h) => h.profile === i).length),
    rationsLocales: rations,
    défautsEntretien: upkeepMissed,
    tributs: nominalTribute,
    créditsMinimum: treasuryLow,
    créditsParProfil: wealth,
    partPremierProfil: total ? Number((Math.max(...wealth) / total).toFixed(3)) : 0,
    stocksFinaux: [0, 1, 2].map((i) => houses.reduce((s, h) => s + h.goods[i], 0)),
    volumeExpédié: shipped,
    volumeLivré: landed,
    franchissements: transits,
    tarifsRéglés: tariffs,
    fretLocal: paidLocal,
    achatsNacre: bought,
    stockPasseurs: guildN,
    trésorPasseurs: guildC,
    cyclesAlerte: alertCycles,
    refusFinancement: blockedCash,
    attentesNacre: blockedN,
    enTransit: queue.length,
    duréeMoyenne: deliveries.length ? Number((transitTime / deliveries.length).toFixed(2)) : 0,
  }
}
export const scenarios = [
  ['Uniforme', {}],
  ['Ruée minière, réorientation volontaire', { preference: 'ruée minière' }],
  ['Ruée agricole, préférence stricte', { preference: 'ruée agricole', alternatives: false }],
  ['Ouvertures décalées, tribut de 1 C', { stagger: true, tribute: 1 }],
  ['Trafic élevé, réserve initiale de 2 N', { guildStock: 2, guildCash: 6, offerEvery: 2 }],
]
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const overrides = process.argv[2] ? JSON.parse(process.argv[2]) : {}
  console.log(
    JSON.stringify(
      scenarios.flatMap(([scénario, opts]) =>
        [4, 26].map((cycles) => ({
          scénario,
          paramètres: { ...defaults, ...opts, cycles, ...overrides },
          résultat: simulate({ ...opts, cycles, ...overrides }),
        })),
      ),
      null,
      2,
    ),
  )
}
