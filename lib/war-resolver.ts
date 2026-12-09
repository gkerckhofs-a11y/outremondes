/** Land phase, rules 65 and 71–75. The caller supplies only admissible, funded orders. */
export type Site = { id: string; system: string; holder: string; controller: string; fort: boolean; ancestral: string | null; neutralResistance?: 1|2|3; encounterEffect?: {kind:string;army:string|null} }
export type Legion = { id: string; paid: boolean }
export type Army = { id: string; house: string; origin: string; units: Legion[] }
export type Action = 'tenir' | 'défendre' | 'marcher' | 'attaquer' | 'soutenir' | 'assiéger' | 'réorganiser'
export type Order = { action: Action; target?: string; principal?: string; side?: 'attaque' | 'défense'; ranking?: string[]; retreats?: string[]; carrier?: string; detach?: string[] }
export type Side = { group: string | null; strength: number; supports: string[] }
export type Battle = { type: 'assaut' | 'rencontre'; site: string | null; defenders: Side | null; attackers: Side[]; winner: string | null }
export function battleVerdict(battle:Battle, group:string): 'victoire'|'statu quo'|'défaite' {
  const bestAttack=Math.max(...battle.attackers.map(a=>a.strength))
  if (battle.defenders?.strength === bestAttack || (!battle.winner && battle.attackers.filter(a=>a.strength===bestAttack).length>1)) {
    const own=[...battle.attackers,battle.defenders].find(s=>s?.group===group)
    return own && own.strength<bestAttack && own.group!==battle.defenders?.group ? 'défaite' : 'statu quo'
  }
  return battle.winner===group ? 'victoire' : 'défaite'
}
export const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const add = <T>(m: Map<string, T[]>, key: string, value: T) => m.set(key, [...(m.get(key) || []), value])
export const paidCount = (g: Army) => g.units.filter(u => u.paid).length

export function selectAssaults(arrows: Map<string, string>) {
  const waiting = new Map([...arrows].sort(([a], [b]) => compare(a, b)))
  const waves: string[][] = [], held = new Set<string>(), grouped = new Map<string, string[]>()
  while (waiting.size) {
    const targets = new Set(waiting.values())
    const free = [...waiting.keys()].filter(k => !targets.has(k))
    if (!free.length) break
    waves.push(free)
    for (const origin of free) {
      const target = waiting.get(origin)!
      add(grouped, target, origin)
      held.add(target)
      waiting.delete(origin)
      waiting.delete(target)
    }
  }
  const meetings: string[][] = []
  while (waiting.size) {
    let origin = waiting.keys().next().value!
    const ring: string[] = []
    do {
      ring.push(origin)
      const next = waiting.get(origin)!
      waiting.delete(origin)
      origin = next
    } while (waiting.has(origin))
    meetings.push(ring)
  }
  return { waves, held, grouped, meetings }
}

export function assignRetreats(requests: { id: string; choices: string[] }[], free: (id: string, dest: string) => boolean) {
  const assigned = new Map<string, string>(), taken = new Set<string>()
  for (const pass of [0, 1]) {
    const claims = new Map<string, string[]>()
    for (const r of requests) {
      const dest = r.choices[pass]
      if (!assigned.has(r.id) && dest && !taken.has(dest) && free(r.id, dest)) add(claims, dest, r.id)
    }
    for (const [dest, ids] of claims) if (ids.length === 1) {
      assigned.set(ids[0], dest)
      taken.add(dest)
    }
  }
  return assigned
}

export function resolveLand(sites: Site[], input: Army[], orders: Record<string, Order>, champions: ReadonlySet<string> = new Set()) {
  const armies = [...input].sort((a, b) => compare(a.id, b.id))
  const nodes = new Map(sites.map(s => [s.id, s])), at = new Map(armies.map(g => [g.origin, g]))
  const byId = new Map(armies.map(g => [g.id, g]))
  const order = (g: Army): Order => orders[g.id] || { action: 'tenir' }
  const arrows = new Map<string, string>()
  for (const g of armies) {
    const o = order(g)
    if (o.action === 'attaquer' && o.target && paidCount(g)) arrows.set(g.origin, o.target)
  }
  const { waves, held, grouped, meetings } = selectAssaults(arrows)
  const battles: Battle[] = [], lost = new Set<string>(), dislodged = new Set<string>()
  const moving = new Map<string, string>(), captures = new Map<string, string>()
  function side(g: Army, target: string, mode: 'attaque' | 'défense'): Side {
    const rank = new Map((order(g).ranking || []).map((id, i) => [id, i]))
    const candidates = armies.filter(s => {
      const o = order(s)
      return s.id !== g.id && paidCount(s) && !held.has(s.origin) && o.action === 'soutenir' &&
        o.principal === g.id && o.target === target && o.side === mode
    }).sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) ||
      Math.min(2, paidCount(b)) - Math.min(2, paidCount(a)) || compare(a.id, b.id)).slice(0, 2)
    const supports = paidCount(g) ? candidates : []
    return { group: g.id, strength: paidCount(g) + Number(champions.has(g.id) && paidCount(g) > 0) + supports.reduce((n, s) => n + Math.min(2, paidCount(s)), 0), supports: supports.map(s => s.id) }
  }
  function lose(id: string | null) {
    if (!id) return
    const unit = byId.get(id)!.units.filter(u => u.paid).sort((a, b) => compare(a.id, b.id))[0]
    if (unit) lost.add(unit.id)
  }
  for (const [target, origins] of [...grouped].sort(([a], [b]) => compare(a, b))) {
    const node = nodes.get(target)!, defender = at.get(target)
    const neutral = !node.holder && !node.controller ? node.neutralResistance ?? 0 : 0
    const d: Side = defender ? side(defender, target, 'défense') : { group: null, strength: neutral, supports: [] }
    if (defender && paidCount(defender) && order(defender).action === 'défendre') d.strength++
    if (node.fort && node.encounterEffect?.kind !== 'neutralisation') d.strength++
    if (node.ancestral && node.ancestral === node.controller && node.holder === node.controller) d.strength++
    const attackers = origins.sort(compare).map(origin => side(at.get(origin)!, target, 'attaque'))
    const bonus=node.encounterEffect
    if(bonus?.kind==='avantage'&&bonus.army){
      const contender=[d,...attackers].find(s=>s.group===bonus.army)
      const army=byId.get(bonus.army)
      if(contender&&army&&paidCount(army))contender.strength++
    }
    const best = Math.max(...attackers.map(s => s.strength)), leaders = attackers.filter(s => s.strength === best)
    let winner: string | null = null
    if (best <= d.strength) {
      winner = d.group
      for (const a of attackers) lose(a.group)
      if (d.strength === best + 1) lose(d.group)
    } else if (leaders.length > 1) {
      for (const a of attackers) lose(a.group)
    } else {
      winner = leaders[0].group!
      for (const a of attackers) if (a.group !== winner) lose(a.group)
      if (defender) { lose(defender.id); dislodged.add(defender.id) }
      const second = Math.max(d.strength, ...attackers.filter(a => a.group !== winner).map(a => a.strength))
      if (best === second + 1 && (attackers.length > 1 || d.strength > 0)) lose(winner)
      const g = byId.get(winner)!
      if (g.units.some(u => u.paid && !lost.has(u.id))) { moving.set(winner, target); captures.set(target, g.house) }
    }
    battles.push({ type: 'assaut', site: target, defenders: d, attackers, winner })
  }
  for (const ring of meetings) {
    const attackers = ring.map(origin => side(at.get(origin)!, arrows.get(origin)!, 'attaque'))
    const ranked = [...attackers].sort((a, b) => b.strength - a.strength)
    const winner = ranked[0].strength > ranked[1].strength ? ranked[0].group : null
    for (const s of attackers) if (s.group !== winner || ranked[0].strength === ranked[1].strength + 1) lose(s.group)
    battles.push({ type: 'rencontre', site: null, defenders: null, attackers, winner })
  }
  const alive = (g: Army) => g.units.filter(u => !lost.has(u.id))
  const free = (id: string, dest: string) => {
    const g = byId.get(id)!, n = nodes.get(dest)
    return Boolean(n && n.system === nodes.get(g.origin)!.system && n.controller === g.house && !at.has(dest) && !held.has(dest))
  }
  const retreat = assignRetreats(armies.filter(g => dislodged.has(g.id) && alive(g).length)
    .map(g => ({ id: g.id, choices: order(g).retreats || [] })), free)
  const reserved = new Set(retreat.values()), claims = new Map<string, string[]>()
  for (const g of armies) {
    const o = order(g)
    if (o.action === 'marcher' && o.target && paidCount(g) && !held.has(g.origin) &&
      !reserved.has(o.target) && (free(g.id, o.target) || Boolean(o.carrier && nodes.get(o.target)?.controller===g.house && !at.has(o.target) && !held.has(o.target)))) add(claims, o.target, g.id)
  }
  for (const [dest, ids] of claims) if (ids.length === 1) moving.set(ids[0], dest)
  const positions = armies.map(g => {
    const survivors = alive(g), dest = moving.get(g.id), fallback = retreat.get(g.id)
    const withdrawn = dislodged.has(g.id) && !fallback
    const units = withdrawn ? [] : dest ? survivors.filter(u => u.paid) : survivors
    const residual = dest ? survivors.filter(u => !u.paid).map(u => u.id) : []
    return {
      id: g.id, origin: g.origin, place: units.length ? dest || fallback || g.origin : null,
      units: units.map(u => u.id).sort(compare), residual: residual.sort(compare), retreat: fallback || null,
      lost: g.units.filter(u => lost.has(u.id)).map(u => u.id).sort(compare), dissolved: withdrawn ? survivors.map(u => u.id).sort(compare) : []
    }
  })
  return { waves, battles, held: [...held].sort(compare), captures: Object.fromEntries(captures), positions }
}
