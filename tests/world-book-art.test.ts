import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import test from 'node:test'
import { books, catalogue } from '../lib/catalogue'
import { illustrationFor } from '../lib/world-book-art'

test('Chaque rubrique du Livre du monde possède une scène, y compris les intertitres consécutifs', async () => {
  const worlds = (await books()).filter(book => book.category === 'monde')
  const sources = new Set<string>()
  const landscapes = new Set<string>()
  for (const book of worlds) {
    for (const [kind, title] of book.body) {
      if (kind !== 'h') continue
      const passage = book.slug + '/' + title
      const scene = illustrationFor(passage)
      assert.ok(scene, passage)
      assert.ok(scene.alt && scene.width > 0 && scene.height > 0, passage)
      if (scene.planet) {
        assert.equal(scene.src, '/planche/paysage/' + scene.planet)
        landscapes.add(scene.planet)
      } else {
        sources.add(scene.src || '/art/fresques/' + scene.file + '.webp')
      }
    }
  }
  assert.equal(worlds.length, process.env.OUTRECIEL_V51_EDITORIAL === '1' ? 10 : 9)
  assert.deepEqual(landscapes, new Set(catalogue.planets.map(p => p.id)))
  await Promise.all([...sources].map(src => access('public' + src)))
})

test('Le Livre du Nexus reste masqué hors recette et toutes ses rubriques sont illustrées en recette', async () => {
  const previous = process.env.OUTRECIEL_V51_EDITORIAL
  try {
    delete process.env.OUTRECIEL_V51_EDITORIAL
    assert.ok(!(await books()).some(book => book.slug === 'monde-10'))
    process.env.OUTRECIEL_V51_EDITORIAL = '1'
    const nexus = (await books()).find(book => book.slug === 'monde-10')
    assert.ok(nexus)
    const scenes = nexus.body.filter(([kind]) => kind === 'h').map(([, heading]) => {
      const scene = illustrationFor(nexus.slug + '/' + heading)
      assert.ok(scene?.alt, heading)
      return scene
    })
    assert.equal(new Set(scenes.map(scene => scene.file)).size, 11)
    await Promise.all(scenes.map(scene => access('public' + (scene.src || '/art/fresques/' + scene.file + '.webp'))))
  } finally {
    if (previous === undefined) delete process.env.OUTRECIEL_V51_EDITORIAL
    else process.env.OUTRECIEL_V51_EDITORIAL = previous
  }
})

test('Les six accueils ducaux ont chacun leur scène', async () => {
  const ceremonial = (await books()).find(b => b.slug === 'monde-9')!
  const rites = ceremonial.body.filter(([kind, title]) => kind === 'h' && title.includes(' | '))
  assert.equal(rites.length, 6)
  assert.equal(new Set(rites.map(([, title]) => illustrationFor(ceremonial.slug + '/' + title)?.src)).size, 6)
})
