import { test } from 'node:test'
import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import frescoes from '../data/fresques-du-monde.json'
import military from '../data/illustrations-combats.json'
import { books, catalogue } from '../lib/catalogue'
import { currentRules, orderedRules, privateReference, publicRuleEdition } from '../lib/rulebook'
import { entryUrl, jobLinks, jobNotes, skillExample, skillLinks } from '../lib/profession-guide'
import { shortestRoutes, neighbours, gates, systems } from '../lib/gate-network'

test('Chaque fresque accompagne un passage public identifiable du Livre du Monde', async () => {
  const volumes = (await books()).filter((book) => book.category === 'monde')
  assert.deepEqual(new Set(frescoes.map((f) => f.book)), new Set(volumes.map((b) => b.slug)))
  assert.equal(new Set(frescoes.map((f) => f.file)).size, frescoes.length)
  assert.equal(new Set(frescoes.map((f) => f.book + '/' + f.heading)).size, frescoes.length)
  for (const scene of frescoes) {
    const body = volumes.find((b) => b.slug === scene.book)!.body
    const matches = body.flatMap(([kind, text], i) =>
      kind === 'h' && text === scene.heading ? [i] : [],
    )
    assert.equal(matches.length, 1, scene.heading)
    assert.equal(body[matches[0] + 1]?.[0], 'p', scene.heading)
    assert.ok(scene.alt && scene.caption && scene.width > 0 && scene.height > 0)
    for (const suffix of ['', '-lecture', '-vignette'])
      await access('public/art/fresques/' + scene.file + suffix + '.webp')
  }
})

test('Les illustrations des légions, de la cour et des duels sont reliées aux pages de lecture et aux fiches publiques', async () => {
  const collection = await books()
  const pages = new Set([
    ...collection.flatMap((b) =>
      b.body.filter(([k]) => k === 'h').map(([, h]) => b.slug + '/' + h),
    ),
    ...orderedRules(collection).map((r) => 'Règle ' + r.number + '. ' + r.title),
    ...jobLinks.map((l) => l.href),
    ...skillLinks.map((l) => l.href),
  ])
  const used = new Set(frescoes.map((f) => f.book + '/' + f.heading))
  for (const scene of military) {
    assert.ok(scene.passages.length && scene.caption && scene.alt)
    for (const passage of scene.passages) {
      assert.ok(pages.has(passage) && !used.has(passage), passage)
      used.add(passage)
    }
    const base = 'public/art/fresques/' + scene.file
    await access(base + '.webp')
    if (scene.width > 360) await access(base + '-vignette.webp')
    if (scene.width > 960) await access(base + '-lecture.webp')
  }
})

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

test('Une révision publiée garde la priorité sur le résumé pédagogique de référence', async () => {
  const booksOfRules = (await books()).filter((book) => book.category === 'guide')
  const current = structuredClone(booksOfRules)
  const rule = orderedRules(booksOfRules).find((r) => r.number === 16)!
  const book = current.find((b) => b.slug === rule.source!.slug)!
  const change = 'Une précision de la nouvelle édition.'
  book.body[rule.source!.index + 1][1] += ' ' + change
  const register = currentRules(booksOfRules, current)
  assert.equal(register.length, 114)
  assert.ok(register.find((r) => r.number === 16)!.body[0][1].endsWith(change))
  assert.equal(register.find((r) => r.number === 16)!.summary, undefined)
  assert.ok(register.find((r) => r.number === 37)!.summary)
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

test('Chaque chapitre et chaque règle disposent d’une entrée pédagogique reliée au texte de référence', async () => {
  const { chapterOpenings, plainRule, glossary } = await import('../lib/lecture')
  const { chapterHeading } = await import('../lib/rulebook')
  const guides = (await books()).filter((book) => book.category === 'guide'),
    numbers = new Set(orderedRules(guides).map((r) => r.number))
  let count = 0
  for (const book of guides) {
    const chapters = book.body.flatMap(([kind, text]) =>
      kind === 'h' && chapterHeading(text) ? [chapterHeading(text)![1]] : [],
    )
    assert.deepEqual(new Set(Object.keys(chapterOpenings[book.slug])), new Set(chapters))
    for (const n of chapters) assert.ok(chapterOpenings[book.slug][n].length >= 60)
    count += chapters.length
  }
  assert.equal(count, 50)
  assert.deepEqual(new Set(Object.keys(plainRule).map(Number)), numbers)
  assert.equal(new Set(glossary.map((t) => t.id)).size, glossary.length)
  for (const term of glossary)
    assert.ok(
      term.short && term.definition && term.rules.length && term.rules.every((n) => numbers.has(n)),
    )
})

test('Le lexique reconnaît les alias, respecte les mots entiers, développe les unités et garde le passage de retour', async () => {
  const { makeReader, findTerms, readingReturn } = await import('../lib/lecture')
  const reader = makeReader(),
    phrase = 'Maisonnette · la Maison et les Maisons, la Nacre noire.'
  const words = reader.read(phrase)
  assert.equal(words.map((p) => p.text).join(''), phrase)
  assert.deepEqual(
    words.filter((p) => p.note).map((p) => p.term),
    ['maison', 'nacre'],
  )
  assert.ok(!reader.read('La Maison.').some((p) => p.note))
  reader.newChapter()
  assert.ok(reader.read('La Maison accueille une délégation.').some((p) => p.note))
  reader.newChapter()
  assert.deepEqual(
    reader
      .read('1 V + 2 A + 3 C + 1 N')
      .map((p) => p.text)
      .join(''),
    '1 unité de vivres + 2 unités d’alliages + 3 crédits + 1 unité de Nacre',
  )
  assert.deepEqual(
    reader
      .read('Les règles 26, 67 et 113.')
      .filter((p) => p.rule)
      .map((p) => p.rule),
    [26, 67, 113],
  )
  assert.equal(findTerms('erebium')[0].id, 'nacre')
  assert.equal(findTerms('V')[0].id, 'vivres')
  assert.equal(findTerms('inexistant-zzzz').length, 0)
  assert.equal(readingReturn('/regles/regles-ii/p23#p25'), '/regles/regles-ii/p23#p25')
  for (const p of [
    '//exemple.test',
    '/regie',
    '/regles/../../regie',
    '/regles/regles-ii?suivre=1',
    'https://exemple.test/',
  ])
    assert.equal(readingReturn(p), undefined)
})

test('Les dix-huit métiers ont un portrait distinct et une miniature lisible', async () => {
  const { default: portraits } = await import('../data/portraits-metiers.json')
  const { readFile } = await import('node:fs/promises')
  const { default: sharp } = await import('sharp')
  const records = portraits as Record<
    string,
    { file: string; width: number; height: number; alt: string }
  >
  assert.equal(new Set(catalogue.jobs.map((j) => records[j.id].file)).size, 18)
  for (const record of Object.values(records)) {
    assert.ok(record.alt.length > 25)
    const img = await sharp(
      await readFile('public/art/metiers/' + record.file + '.webp'),
    ).metadata()
    assert.equal(img.format, 'webp')
    assert.equal(img.width, record.width)
    assert.equal(img.height, record.height)
    assert.ok(img.height > img.width)
  }
  for (const job of catalogue.jobs) {
    const thumb = await sharp(
      'public/art/metiers/' + records[job.id].file + '-petit.webp',
    ).metadata()
    assert.ok(thumb.width! <= 176)
  }
})
