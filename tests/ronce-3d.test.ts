import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formationExercise } from '../lib/formation-exercise'
import { chart, exercises, simulateRonce, systemSummary } from '../ui/ronce/exercise'

test('Le simulateur de Ronce suit le registre des trois Maisons', () => {
  const geography = { worlds: [], systems: [], links: [] }
  const initial = formationExercise(geography, 'deploiement').drill.units
  const final = formationExercise(geography, 'bilan').drill.units
  const ref = simulateRonce(exercises[0])
  for (const p of ref.positions) {
    const before = initial.find((u) => u.id === p.id)!
    const after = final.find((u) => u.id === p.id)!
    assert.equal(before.location, p.origin)
    assert.equal(before.size, p.units.length + p.lost.length)
    assert.equal(after.location, p.place)
    assert.equal(after.size, p.units.length)
  }
  assert.equal(initial.find((f) => f.id === 'flotte-valdrenn')!.size, 3)
  assert.equal(initial.find((f) => f.id === 'flotte-sereim')!.location, 'halys')
  assert.equal(final.find((f) => f.id === 'flotte-sereim')!.location, 'solance')
  assert.ok(chart.gates.some((g) => g.includes('halys') && g.includes('solance')))
  assert.match(systemSummary('halys').adjacent!, /Solance/)
})

test('Les deux variantes ne modifient ni le titre de Ronce ni les résultats des manœuvres initiales', () => {
  const results = exercises.map(simulateRonce)
  assert.deepEqual(
    results.map((r) => r.verdict),
    ['victoire', 'statu quo', 'défaite'],
  )
  assert.deepEqual(
    results.map((r) => r.controller),
    ['valdrenn', 'ordan', 'ordan'],
  )
  assert.deepEqual(
    results.map((r) => r.positions.find((p) => p.id === 'legion-ordan')!.retreat),
    ['selas', null, null],
  )
  for (const result of results) assert.deepEqual(result.captions[4].stats[0], ['Titre', 'Ordan'])
  assert.deepEqual(simulateRonce(exercises[0]), results[0])
})
