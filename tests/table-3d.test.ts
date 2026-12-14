import assert from 'node:assert/strict'
import { test } from 'node:test'
import { warProjection } from '../lib/war-projection'
import { chartSystem, sectorAnchor } from '../lib/territory-geometry'
import type { Territory, WarSystem } from '../lib/war-table'
import layout from '../data/table-de-guerre.json'

const systems: WarSystem[] = layout.systems.map((s) => ({ ...s, traced: true }))
const meros = systems.find((s) => s.name === 'Meros')!
const links = [
  { a: 'Meros', b: 'Solance', points: [] },
  { a: 'Meros', b: 'Confins', points: [] },
]
const force = {
  id: 'groupe',
  houseId: 'valdrenn',
  name: 'Verrières',
  house: 'Valdrenn',
  shield: '/art/valdrenn.png',
  general: 'Réservé',
  strength: 9,
  command: true,
  intelligence: { cycle: 1, strength: 1, world: 'Ilyne' },
}
const world: Territory = {
  id: 'ilyne',
  name: 'Ilyne',
  system: 'Meros',
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  art: true,
  holder: 'valdrenn',
  holderName: 'Valdrenn',
  shield: '/art/valdrenn.png',
  controller: 'Valdrenn',
  occupierShield: null,
  occupied: false,
  titled: true,
  controllerId: 'valdrenn',
  state: 'possession',
  stalemate: null,
  liege: null,
  profile: '',
  status: '',
  fort: true,
  blockaded: true,
  counter: force,
}
const signal: Territory = { ...world, id: 'signal-1', name: 'Signal 1', state: 'inexplorée' }
const worlds = [world, signal]
const orbitalZones = [{ id: 'meros', system: 'Meros', fleet: { ...force, admiral: 'Réservé', system: 'meros' } }]
const board = { systems, worlds, links, orbital: true, orbitalZones }

test('Les deux formats de la Table suivent les repères de l’Atlas et écartent les Portes sans tracé', () => {
  const discovery: WarSystem = { ...meros, name: 'Confins', id: 'confins', traced: false }
  for (const compact of [false, true]) {
    const map = warProjection({ ...board, systems: [...systems, discovery] }, '', compact)
    assert.equal(
      map.markers.some((m) => m.system === 'Confins'),
      false,
    )
    assert.deepEqual(map.links, [{ a: 'Meros', b: 'Solance' }])
    const anchor = sectorAnchor('Meros', compact, { x: 0, y: 0 })
    const sector = map.markers.find((m) => m.system === 'Meros' && !m.orbit)!
    assert.equal(sector.x, anchor.x / (compact ? 400 : 1000))
    assert.equal(sector.y, anchor.y / (compact ? 550 : 530))
    const local = warProjection(board, 'Meros', compact)
    const { x, y } = chartSystem('Meros', worlds, 1, 1).cells.find((c) => c.world.id === world.id)!
    const marker = local.markers.find((m) => m.world === world.id)!
    assert.deepEqual([marker.x, marker.y], [x, y])
    assert.equal(marker.blockaded, true)
    assert.equal(marker.fortified, true)
  }
})

test('Un pion ne porte ni effectif ni dossier de commandement, un signal reste anonyme', () => {
  const local = warProjection(board, 'Meros', false)
  const unit = { name: 'Verrières', houseId: 'valdrenn', shield: '/art/valdrenn.png' }
  assert.deepEqual(local.markers.find((m) => m.orbit)?.unit, unit)
  assert.deepEqual(local.markers.find((m) => m.world === 'ilyne')?.unit, unit)
  assert.doesNotMatch(JSON.stringify(local), /strength|intelligence|command|Réservé/)
  const hidden = local.markers.find((m) => m.anonymous)!
  assert.ok(hidden)
  assert.doesNotMatch(JSON.stringify(hidden), /valdrenn|Verrières|fortified|blockaded/)
  assert.equal(
    warProjection({ ...board, orbital: false }, '', false).markers.some((m) => m.orbit),
    false,
  )
})
