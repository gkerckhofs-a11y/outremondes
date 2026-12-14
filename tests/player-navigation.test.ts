import test from 'node:test'
import assert from 'node:assert/strict'
import { destinations, playerSection } from '../lib/player-routes'
import { safePath } from '../lib/db'

test('Six destinations principales ; l’Oracle, l’Atlas et la carte militaire rejoignent leurs rubriques de référence', () => {
  assert.equal(destinations.length, 6)
  for (const item of destinations) assert.equal(playerSection(item.href, null, 'varkhan'), item.id)
  assert.equal(playerSection('/jeu/oracle', null, 'varkhan'), 'books')
  assert.equal(playerSection('/carte', null, 'varkhan'), 'house')
  assert.equal(playerSection('/atlas', null, 'varkhan'), 'court')
  assert.equal(playerSection('/jeu/table-de-guerre', null, 'varkhan'), 'house')
})
test('Les liens de politique hérités distinguent Conseil, missives RP, institutions et échanges hors jeu', () => {
  for (const [view, active] of [
    ['conseil', 'house'],
    ['lettre', 'mail'],
    ['lois', 'court'],
    ['hrp', 'off'],
  ])
    assert.equal(playerSection('/jeu/politique', view, 'varkhan'), active)
  assert.equal(playerSection('/maisons/varkhan/lignage', null, 'varkhan'), 'books')
  assert.equal(playerSection('/jeu/ma-maison/lignage', null, 'varkhan'), 'house')
  assert.equal(playerSection('/jeu/rencontres', null, 'varkhan'), 'court')
  assert.equal(playerSection('/atlas/ronce', null, 'varkhan'), 'court')
})
test('La reprise de session garde le dossier et les paramètres internes', () => {
  const path = '/jeu/politique?vue=conseil&dossier=ab'
  assert.equal(safePath(path), path)
  assert.equal(safePath('https://exemple.be'), '/accueil')
})
