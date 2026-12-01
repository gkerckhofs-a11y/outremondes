import { test } from 'node:test'
import assert from 'node:assert/strict'
import { books, catalogue } from '../lib/catalogue'
import { orderedRules, privateReference, publicRuleEdition } from '../lib/rulebook'
import { entryUrl, jobLinks, jobNotes, skillExample, skillLinks } from '../lib/profession-guide'
import { shortestRoutes, neighbours, gates, systems } from '../lib/gate-network'

test('Le registre public couvre les 114 règles dans leur ordre et rattache les intertitres à leur règle', async () => {
  const sources = await books(),
    rules = orderedRules(sources)
  assert.deepEqual(
    rules.map((r) => r.number),
    Array.from({ length: 114 }, (_, i) => i + 1),
  )
  assert.ok(
    rules.every(
      (r) => r.title && r.body.length && !r.body.some(([, s]) => privateReference.test(s)),
    ),
  )
  assert.ok(rules[7].body.some(([k, t]) => k === 'h' && t === 'Intendant'))
  assert.ok(!rules[7].body.some(([, t]) => t === 'Négociant'))
  assert.ok(rules[64].body.filter(([k]) => k === 'h').length >= 7)
  const guides = sources.filter((b) => b.category === 'guide')
  for (const book of guides)
    assert.deepEqual(publicRuleEdition(book, book.title, book.body), {
      title: book.title,
      body: book.body,
    })
  assert.equal(publicRuleEdition(guides[0], guides[0].title, [['p', 'Note H.R.P.']]), null)
  assert.equal(publicRuleEdition(guides[0], 'Outreterre', guides[0].body), null)
})

test('Les fiches publiques décrivent chaque métier et chaque compétence disponible à la création', async () => {
  const book = (await books()).find((b) => b.slug === 'regles-iii')!
  assert.equal(jobLinks.length, 18)
  assert.equal(skillLinks.length, 25)
  for (const job of catalogue.jobs) {
    assert.ok(jobLinks.some((l) => l.href === entryUrl('metiers', job.id) && l.label === job.name))
    const [heading, text] = jobNotes[job.id]
    assert.ok(text && book.body.some(([k, t]) => k === 'h' && t === heading))
    assert.equal(job.initial.length, 3)
    assert.equal(job.options.length, 3)
    assert.equal(new Set([...job.initial, ...job.options]).size, 6)
    for (const id of [...job.initial, ...job.options])
      assert.ok(skillExample[id] && skillLinks.some((l) => l.href === entryUrl('competences', id)))
  }
  assert.ok(catalogue.skills.every((s) => s.description && skillExample[s.id]))
})

test('Les tracés couvrent le réseau et distinguent chaque trajet également court', () => {
  assert.equal(systems.length, 9)
  assert.equal(gates.length, 12)
  assert.deepEqual(shortestRoutes('solance', 'kareth'), [
    ['solance', 'halys', 'kareth'],
    ['solance', 'veyr', 'kareth'],
  ])
  assert.deepEqual(shortestRoutes('solance', 'introuvable'), [])
  for (const from of systems)
    for (const to of systems) {
      const routes = shortestRoutes(from.id, to.id)
      assert.ok(routes.length > 0)
      for (const route of routes) {
        assert.equal(route.length, routes[0].length)
        assert.equal(route[0], from.id)
        assert.equal(route.at(-1), to.id)
        assert.equal(new Set(route).size, route.length)
        for (let i = 1; i < route.length; i++)
          assert.ok(neighbours.get(route[i - 1])!.includes(route[i]))
      }
    }
})
