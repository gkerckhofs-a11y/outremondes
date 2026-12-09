import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignRetreats, battleVerdict, resolveLand, selectAssaults, type Army, type Order, type Site } from '../lib/war-resolver'

const site = (id: string, owner = id): Site => ({ id, system: 'Essai', holder: owner, controller: owner, ancestral: null, fort: false })
const army = (id: string, count = 1, house = id): Army => ({ id, house, origin: id, units: Array.from({ length: count }, (_, i) => ({ id: id + i, paid: true })) })
const attack = (target: string): Order => ({ action: 'attaquer', target })
const support = (principal: string, target: string, side: 'attaque' | 'défense' = 'attaque'): Order => ({ action: 'soutenir', principal, target, side })
const edges = (...pairs: string[]) => new Map(pairs.map(p => [p[0], p[1]]))
const board = (groups: Army[]) => groups.map(g => site(g.origin, g.house))
test('W37–40 · vagues, rencontres et attaques convergentes', () => {
  assert.deepEqual(selectAssaults(edges('ab', 'bc', 'cd')).waves, [['a'], ['c']])
  for (const keys of ['ab', 'abc', 'abcd', 'abcde', 'abcdef']) {
    const arrows = keys.split('').map((k, i) => k + keys[(i + 1) % keys.length])
    assert.deepEqual(selectAssaults(edges(...arrows)).meetings, [keys.split('')])
  }
  const plan = selectAssaults(edges('ca', 'ab', 'ba'))
  assert.deepEqual(plan.waves, [['c'], ['b']]); assert.deepEqual(plan.grouped.get('a'), ['c', 'b'])
})
test('W37–44, W88 · les 3 125 graphes à cinq nœuds sont invariants par permutation et n’engagent jamais deux fois un principal', () => {
  const keys = ['a', 'b', 'c', 'd', 'e'], armies = keys.map(k => army(k)), sites = board(armies)
  for (let n = 0; n < 3125; n++) {
    let v = n
    const orders: Record<string, Order> = {}
    for (const k of keys) {
      const t = keys[v % 5]; v = Math.floor(v / 5)
      if (t !== k) orders[k] = attack(t)
    }
    const a = resolveLand(sites, armies, orders), b = resolveLand([...sites].reverse(), [...armies].reverse(), Object.fromEntries(Object.entries(orders).reverse()))
    assert.deepEqual(a, b)
    const fought = a.battles.flatMap(b => [...b.attackers, b.defenders].flatMap(s => s?.group ? [s.group] : []))
    assert.equal(new Set(fought).size, fought.length)
    const places = a.positions.flatMap(p => p.place ? [p.place] : [])
    assert.equal(new Set(places).size, places.length)
  }
})
test('W43–49 · contributions plafonnées, classées, coupées ou incompatibles', () => {
  const groups = [army('a'), army('b', 2), army('c', 3), army('d', 2), army('e'), army('f')]
  const orders: Record<string, Order> = { a: attack('b'), c: support('a', 'b'), d: support('a', 'b'), e: support('a', 'b') }
  const calc = () => resolveLand(board(groups), groups, orders).battles.find(x => x.site === 'b')!.attackers[0]
  assert.deepEqual(calc(), { group: 'a', strength: 5, supports: ['c', 'd'] })
  orders.a.ranking = ['e', 'd']; assert.deepEqual(calc().supports, ['e', 'd'])
  orders.f = attack('d'); assert.deepEqual(calc().supports, ['e', 'c'])
  orders.c = support('a', 'e'); assert.deepEqual(calc().supports, ['e'])
  orders.b = attack('a'); orders.d = support('a', 'b', 'défense')
  assert.deepEqual(resolveLand(board(groups), groups, orders).battles.find(b => b.type === 'rencontre')!.attackers[0].supports, ['e'])
})
test('W50–57 · défense préparée, égalités, fortification vide, absence de perte à vide et victoire sans occupation', () => {
  const groups = [army('a'), army('b')], sites = board(groups)
  let r = resolveLand(sites, groups, { a: attack('b'), b: { action: 'défendre' } })
  assert.equal(r.battles[0].defenders?.strength, 2); assert.equal(r.positions.every(p => !p.units.length), true)
  r = resolveLand(sites, [army('a', 2), army('b')], { a: attack('b') }); assert.equal(r.captures.b, 'a')
  r = resolveLand(sites, [army('a')], { a: attack('b') }); assert.deepEqual(r.positions[0].lost, []); assert.equal(r.captures.b, 'a')
  sites[1].ancestral = 'b'; sites[1].fort = true
  r = resolveLand(sites, [army('a')], { a: attack('b') }); assert.equal(r.battles[0].defenders?.strength, 2); assert.deepEqual(r.captures, {})
  const all = [army('a'), army('b'), army('c')]
  r = resolveLand(board(all), all, { a: attack('b'), c: support('a', 'b') }); assert.equal(r.battles[0].winner, 'a'); assert.deepEqual(r.captures, {})
  r = resolveLand(board(all), [army('a', 2), army('b'), army('c', 2)], { a: attack('b'), c: attack('b') })
  assert.equal(r.battles[0].winner, null); assert.deepEqual(r.positions.map(p => p.lost.length), [1, 0, 1])
})
test('W58–68 · replis à deux choix, places initiales, marches concurrentes et légion inactive', () => {
  const q = (id: string, ...choices: string[]) => ({ id, choices })
  assert.deepEqual([...assignRetreats([q('a', 'x', 'y'), q('b', 'x', 'w'), q('c', 'z')], () => true)], [['c', 'z'], ['a', 'y'], ['b', 'w']])
  assert.equal(assignRetreats([q('a', 'x', 'y'), q('b', 'x', 'y')], () => true).size, 0)
  const g = [army('a', 3), army('b', 2), army('c', 1, 'b')], s = [...board(g), site('x', 'b')]
  g[1].units[1].paid = false
  const r = resolveLand(s, g, { a: attack('b'), b: { action: 'tenir', retreats: ['x'] }, c: { action: 'marcher', target: 'x' } })
  assert.equal(r.positions[1].retreat, 'x'); assert.deepEqual(r.positions[1].units, ['b1']); assert.equal(r.positions[2].place, 'c')
  const mixed = army('a', 2); mixed.units[1].paid = false
  const v = resolveLand([site('a'), site('b', 'a'), site('c', 'a')], [mixed, army('c', 1, 'a')], { a: { action: 'marcher', target: 'b' }, c: { action: 'marcher', target: 'b' } })
  assert.deepEqual(v.positions.map(g => g.place), ['a', 'c'])
  const w = resolveLand([site('a'), site('b', 'a')], [mixed], { a: { action: 'marcher', target: 'b' } })
  assert.deepEqual(w.positions[0].residual, ['a1']); assert.deepEqual(w.positions[0].units, ['a0'])
})

test('EXP-08 · les cinq assauts neutres du cahier respectent pertes, égalités et contrôle avec survivant', () => {
  const cases=[
    [1,1,1,false],[2,1,1,true],[3,1,0,true],[3,2,1,true],[3,3,1,false],
  ] as const
  for (const [units,resistance,losses,capture] of cases) {
    const target:Site={...site('neutre',''),neutralResistance:resistance}
    const r=resolveLand([site('a'),target],[army('a',units)],{a:attack(target.id)})
    const battle=r.battles[0]
    assert.deepEqual(battle.defenders,{group:null,strength:resistance,supports:[]})
    assert.equal(battleVerdict(battle,'a'),capture?'victoire':'statu quo')
    assert.equal(r.positions[0].lost.length,losses)
    assert.deepEqual(r.captures,capture?{neutre:'a'}:{})
  }
})

test('EXP-08 · deux assauts concurrents sont départagés par la force, avec soutien et sans priorité de dépôt', () => {
  const contenders=[army('a',2),army('b',2),army('c')]
  const target:Site={...site('neutre',''),neutralResistance:1}
  const sites=[...board(contenders),target]
  const tied={a:attack(target.id),b:attack(target.id)}
  const both=resolveLand(sites,contenders,tied)
  assert.deepEqual(both,resolveLand([...sites].reverse(),[...contenders].reverse(),{b:tied.b,a:tied.a}))
  assert.deepEqual(both.captures,{})
  assert.deepEqual(both.positions.map(p=>p.lost.length),[1,1,0])
  const favored=resolveLand(sites,contenders,{...tied,c:support('b',target.id)})
  assert.deepEqual(favored.captures,{neutre:'b'})
  assert.equal(favored.positions.find(p=>p.id==='b')?.units.length,1)
  const bastion=resolveLand([site('a'),{...target,fort:true}],[army('a',2)],{a:attack(target.id)})
  assert.equal(bastion.battles[0].defenders?.strength,2)
  assert.deepEqual(bastion.captures,{})
  const invested=resolveLand([site('a'),{...target,holder:'b',controller:'b'}],[army('a')],{a:attack(target.id)})
  assert.equal(invested.battles[0].defenders?.strength,0)
  assert.deepEqual(invested.captures,{neutre:'a'})
})
