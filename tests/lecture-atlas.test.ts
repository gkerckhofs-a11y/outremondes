import { test } from 'node:test'
import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import frescoes from '../data/fresques-du-monde.json'
import military from '../data/illustrations-combats.json'
import ceremonies from '../data/illustrations-ceremonies.json'
import { books, catalogue } from '../lib/catalogue'
import { currentRules, orderedRules, privateReference, publicRuleEdition } from '../lib/rulebook'
import { entryUrl, jobLinks, jobNotes, legacyProfessionIds, skillExample, skillLinks } from '../lib/profession-guide'
import { shortestRoutes, neighbours, gates, systems } from '../lib/gate-network'
import { readingKey, readingTopics, relatedReadings } from '../lib/related-readings'

test('Chaque fresque accompagne un passage public identifiable du Livre du Monde', async () => {
  const volumes = (await books()).filter((book) => book.category === 'monde')
  assert.deepEqual(new Set(frescoes.map((f) => f.book)), new Set(volumes.filter(b => b.slug !== 'monde-10').map((b) => b.slug)))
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

test('Les illustrations des cérémonies, de la cour et des légions conservent chacune leur passage et leurs formats de lecture', async () => {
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
  const files = new Set(frescoes.map((scene) => scene.file))
  assert.equal(ceremonies.length, 9)
  for (const scene of [...military, ...ceremonies]) {
    assert.ok(scene.passages.length && scene.caption && scene.alt)
    assert.ok(!files.has(scene.file), scene.file)
    files.add(scene.file)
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

test('Les renvois associent chaque métier et chaque compétence à des passages publics dans les deux sens', async () => {
  const collection = await books()
  const links = relatedReadings(collection, orderedRules(collection))
  for (const key of new Set(readingTopics.flat())) assert.ok(links.has(key), String(key))
  for (const sheet of [...jobLinks, ...skillLinks]) {
    const destinations = links.get(sheet.href)!
    assert.ok(
      destinations.some((d) => d.group === 'monde'),
      sheet.label,
    )
    assert.ok(
      destinations.some((d) => d.group === 'regles'),
      sheet.label,
    )
    for (const dest of destinations) {
      const rule = /^\/regles\/numeros\/(\d+)$/.exec(dest.href)
      const section = /^\/(?:bibliotheque|regles)\/([\w-]+)\/p(\d+)$/.exec(dest.href)
      const book = section && collection.find((b) => b.slug === section[1])
      const key = rule
        ? Number(rule[1])
        : book && book.slug + '/' + book.body[Number(section![2])][1]
      assert.ok(
        key && links.get(key)?.some((back) => back.href === sheet.href),
        sheet.href + ' ↔ ' + dest.href,
      )
    }
  }
  for (const [source, destinations] of links) {
    const hrefs = destinations.map((d) => d.href)
    assert.equal(new Set(hrefs).size, hrefs.length, String(source))
    for (const chapter of hrefs) assert.notEqual(chapter, source)
  }
})

test('Les lectures suivent les intertitres et les numéros dans la version publiée', async () => {
  const collection = await books(),
    current = structuredClone(collection)
  const world = current.find((b) => b.slug === 'monde-9')!
  const title = 'Le bal des Maisons',
    home = '/regles/metiers/gardien-ceremonials'
  const page = world.body.findIndex(([k, t]) => k === 'h' && t === title)
  assert.ok(page >= 0)
  world.body.unshift(['p', 'Avant-propos de la nouvelle édition.'])
  const rules = orderedRules(current)
  rules.find((r) => r.number === 81)!.title = 'Le temps des réceptions'
  const readings = () => relatedReadings(current, rules).get(home)!
  assert.ok(
    readings().some((l) => l.href === '/bibliotheque/monde-9/p' + (page + 1) && l.label === title),
  )
  assert.ok(
    readings().some(
      (l) => l.href === '/regles/numeros/81' && l.label.includes('Le temps des réceptions'),
    ),
  )
  assert.equal(readingKey('Règle 81. Le temps des réceptions'), 81)
  world.body.push(['h', title])
  assert.ok(!readings().some((l) => l.label === title))
  world.body.pop()
  world.body[page + 1][1] = 'Une autre réception'
  assert.ok(!readings().some((l) => l.label === title))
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
  assert.equal(jobLinks.length, 22)
  assert.equal(skillLinks.length, 31)
  for (const job of catalogue.jobs) {
    assert.ok(jobLinks.some((l) => l.href === entryUrl('metiers', job.id) && l.label === job.name))
    const [heading, text] = jobNotes[job.id]
    assert.ok(text && book.body.some(([k, t]) => k === 'h' && t === heading))
    assert.equal(job.initial.length, 3)
    assert.equal(job.options.length, ['OFFICIER','NEGOCIANT','COURTISAN'].includes(job.id) ? 4 : 3)
    assert.equal(new Set([...job.initial, ...job.options]).size, 3 + job.options.length)
    for (const id of [...job.initial, ...job.options])
      assert.ok(skillExample[id] && skillLinks.some((l) => l.href === entryUrl('competences', id)))
  }
  assert.ok(catalogue.skills.every((s) => s.description && skillExample[s.id]))
  const argentier = catalogue.jobs.find((job) => job.id === 'BANQUIER_COURTIER')!
  assert.equal(argentier.name, 'Argentier')
  assert.deepEqual(argentier.initial, ['COMPTES', 'CONTRATS', 'NEGOCE'])
  assert.deepEqual(argentier.options, ['RENSEIGNEMENTS', 'GESTION', 'MECENAT'])
  assert.equal(entryUrl('metiers', argentier.id), '/regles/metiers/argentier')
  assert.equal(legacyProfessionIds.get('banquier-courtier'), argentier.id)
  assert.equal(legacyProfessionIds.get('eclaireur-courtier'), 'ECLAIREUR_COURTIER')
  assert.ok(catalogue.jobs.some((job) => job.id === 'ECUYER'))
  assert.ok(!catalogue.jobs.some((job) => job.id === 'NOVICE'))
  assert.match(jobNotes.DESSERVANT[1], /Novice/)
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
  assert.equal(count, 55)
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

test('Les vingt portraits historiques sont préservés et les deux nouveaux métiers sont illustrés', async () => {
  const { default: portraits } = await import('../data/portraits-metiers.json')
  const { readFile } = await import('node:fs/promises')
  const { default: sharp } = await import('sharp')
  const records = portraits as Record<
    string,
    { file: string; width: number; height: number; alt: string }
  >
  const existingJobs=catalogue.jobs.filter(j=>!['DUELLISTE_COUR','LAME_LIBRE'].includes(j.id))
  assert.equal(new Set(existingJobs.map(j=>records[j.id].file)).size,20)
  const {fencingJobArtwork}=await import('../lib/editorial-art')
  for(const id of ['DUELLISTE_COUR','LAME_LIBRE']){
    const art=fencingJobArtwork[id]
    assert.ok(art?.alt)
    await readFile('public'+art.src)
    if(art.thumb)await readFile('public'+art.thumb)
  }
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
  for (const job of existingJobs) {
    const thumb = await sharp(
      'public/art/metiers/' + records[job.id].file + '-petit.webp',
    ).metadata()
    assert.ok(thumb.width! <= 176)
  }
})

test('Livre du Monde · les créations sont en HD et les réemplois historiques documentés gardent leurs dimensions réelles', async () => {
  const { default: sharp } = await import('sharp')
  const { illustrationForBookHeading } = await import('../lib/world-book-art')
  // Only legacy originals with no HD source in the repository are exempt.
  // Never artificially enlarge these files to pass the HD check.
  const legacySmall = new Set([
    '/art/bibliotheque/lignages.webp','/art/bibliotheque/atlas.webp',
    ...['couronne','naera','eren','ilyr','trois-voix','reliquaire','aube','explorateurs','seuil','veilleurs','passeurs','commerce','college-electoral','gouvernement','honneurs','cour-des-sceaux','sciences','arts','chambre-guildes'].map(id=>'/art/institutions/'+id+'.webp'),
  ])
  const seen = new Set<string>()
  for (const book of (await books()).filter(b => b.category === 'monde')) {
    for (const [index,[kind]] of book.body.entries()) {
      if (kind !== 'h') continue
      const scene = illustrationForBookHeading(book,index)
      if (!scene || scene.planet) continue
      const file = 'public' + (scene.src ?? '/art/fresques/' + scene.file + '.webp')
      if (seen.has(file)) continue
      const { width, height } = await sharp(file).metadata()
      assert.ok(width >= 1024 || legacySmall.has(file.slice('public'.length)), file)
      assert.deepEqual([width, height], [scene.width, scene.height], file)
      seen.add(file)
    }
  }
  assert.ok(seen.size >= 137)
})
