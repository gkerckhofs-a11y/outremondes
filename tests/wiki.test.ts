import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { books, catalogue } from '../lib/catalogue'
import { editWork, editorial, publicWorks } from '../lib/community'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { editionImageBytes, type ImageUpload } from '../lib/edition-images'
import { installReferenceWorlds, migrate } from '../lib/setup'
import { installWelcome } from '../lib/welcome-catalogue'
import { canIllustrateWiki, wikiRights, wikiSections } from '../lib/wiki'
import { wikiEditorialAction } from '../lib/wiki-editorial'
import { locatePassage, wikiPassages } from '../lib/wiki-passages'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

async function member(
  profession: string,
  name: string,
  options: { state?: string; verified?: boolean; suspended?: boolean; skills?: string[] } = {},
): Promise<Actor & { person: string }> {
  const id = randomUUID()
  const person = randomUUID()
  const job = catalogue.jobs.find((entry) => entry.id === profession)
  await pool().query(
    "INSERT INTO accounts(id,email,alias,hash,terms,verified,suspended) VALUES($1,$2,$3,'essai','pilote',$4,$5)",
    [id, id + '@example.test', name, options.verified ?? true, options.suspended ?? false],
  )
  await pool().query("INSERT INTO seats(account,house,state) VALUES($1,'valdrenn','actif')", [id])
  await pool().query(
    "INSERT INTO people(id,account,house,state,sheet,profession,skills,published) VALUES($1,$2,'valdrenn',$3,$4,$5,$6,true)",
    [person, id, options.state ?? 'actif', { nom: name }, profession, options.skills ?? job?.initial ?? []],
  )
  return { id, person, elevated: false }
}

const edit = (actor: Actor, fields: Fields, uploads: ImageUpload[] = []) => transaction(async (db) => {
  if (!await wikiEditorialAction(db, actor, fields, uploads)) await editWork(db, actor, fields, uploads)
})
async function revision(work: string, version: number) {
  const current = await one(pool(), 'SELECT wiki_revision FROM editions WHERE work=$1 AND version=$2', [work, version])
  assert.ok(current)
  return String(current.wiki_revision)
}
const chronicle = wikiSections.find((section) => section.id === 'CHRONIQUE')!.category
const draft = {
  choix: 'brouillon',
  catégorie: chronicle,
  titre: 'Une chronique de Solance',
  texte: 'Deux témoignages ont été recueillis.',
  sources: 'Deux lettres conservées dans les archives publiques.',
  illustrationsDepuis: '0',
}

test('Chaque compétence du catalogue possède une rubrique distincte et un livre de référence', async () => {
  const bookSlugs = new Set((await books()).map((book) => book.slug))
  assert.deepEqual(
    wikiSections.map((section) => section.id).sort(),
    catalogue.skills.map((skill) => skill.id).sort(),
  )
  assert.equal(new Set(wikiSections.map((section) => section.category)).size, 30)
  for (const section of wikiSections) {
    assert.ok(bookSlugs.has(section.book))
    assert.ok(section.online && section.gn && section.example)
  }
})

test('Le métier actif ouvre des rubriques précises, même lorsque des compétences sont partagées', async () => {
  const byProfession = [
    ['HERAUT', ['HERALDIQUE']],
    ['CHERCHEUR_ARCHIVISTE', ['ARCHIVES', 'RECHERCHE']],
    ['MENESTREL_ARTISTE', ['ARTS','BALLET_DES_LAMES']],
    ['DUELLISTE_COUR',['ESCRIME','BOTTES_ESCRIME','BALLET_DES_LAMES']],
    ['LAME_LIBRE',['ESCRIME','BOTTES_ESCRIME','BALLET_DES_LAMES']],
    ['CHRONIQUEUR', ['CHRONIQUE']],
    ['EXPLORATEUR', ['CARTOGRAPHIE']],
    ['GARDIEN_CEREMONIALS', ['PROTOCOLE']],
    ['DESSERVANT', ['THEOLOGIE', 'CEREMONIAL']],
    ['INTENDANT', []],
    ['MEDECIN', []],
    ['DIPLOMATE', []],
  ] as const
  for (const [profession, expected] of byProfession) {
    const actor = await member(profession, profession)
    assert.deepEqual(await wikiRights(pool(), actor.id), new Set(expected), profession)
  }
  for (const options of [{ state: 'brouillon' }, { suspended: true }, { verified: false }]) {
    const actor = await member('CHRONIQUEUR', 'Chronique en attente', options)
    assert.deepEqual(await wikiRights(pool(), actor.id), new Set())
  }
})

test('La rédaction et la publication vérifient le métier, les sources et la relecture indépendante', async () => {
  const author = await member('CHRONIQUEUR', 'Plume des Archives')
  const artist = await member('MENESTREL_ARTISTE', 'Plume de la Guilde des Arts')
  const inactive = await member('CHRONIQUEUR', 'Plume en attente', { state: 'brouillon' })
  const reviewer = await member('DIPLOMATE', 'Relecture de la Gazette')
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','rédaction'),($2,'éditer','rédaction')",
    [author.id, reviewer.id])

  await assert.rejects(edit(artist, draft))
  await assert.rejects(edit(inactive, draft))
  await assert.rejects(edit(reviewer, draft))
  await assert.rejects(edit(author, { ...draft, sources: '' }))
  await edit(author, draft)

  const version = await one(pool(), 'SELECT work,version FROM editions WHERE author=$1 AND title=$2', [author.id, draft.titre])
  assert.ok(version)
  const action = async (actor: Actor, choix: string) => edit(actor, {
    choix, ouvrage: version.work, version: String(version.version), revision: await revision(version.work, version.version),
  })
  const published = () => one(pool(), publicWorks + ' AND w.id=$1', [version.work])
  assert.equal(await published(), undefined)
  await action(author, 'soumettre')
  await assert.rejects(action(author, 'publier'))
  await assert.rejects(action(artist, 'publier'))
  await pool().query("UPDATE people SET profession='MENESTREL_ARTISTE' WHERE account=$1", [author.id])
  await assert.rejects(action(reviewer, 'publier'))
  await pool().query("UPDATE people SET profession='CHRONIQUEUR' WHERE account=$1", [author.id])
  await action(reviewer, 'publier')
  assert.equal((await published())?.title, draft.titre)
})

test('Le mandat de la Guilde des Arts ouvre la signature d’une fresque à un compte actif', async () => {
  const author = await member('CHRONIQUEUR', 'Plume sans mandat artistique')
  const illustrator = await member('MENESTREL_ARTISTE', 'Atelier mandaté')
  const wrongScope = await member('MENESTREL_ARTISTE', 'Atelier non mandaté')
  const inactive = await member('MENESTREL_ARTISTE', 'Atelier en attente', { state: 'brouillon' })
  await pool().query(
    "INSERT INTO mandates(account,role,scope) VALUES($1,'illustrer','arts'),($2,'illustrer','sciences'),($3,'illustrer','arts')",
    [illustrator.id, wrongScope.id, inactive.id],
  )
  assert.equal(await canIllustrateWiki(pool(), author.id), false)
  assert.equal(await canIllustrateWiki(pool(), wrongScope.id), false)
  assert.equal(await canIllustrateWiki(pool(), inactive.id), false)
  assert.equal(await canIllustrateWiki(pool(), illustrator.id), true)
  await pool().query('UPDATE accounts SET suspended=true WHERE id=$1', [illustrator.id])
  assert.equal(await canIllustrateWiki(pool(), illustrator.id), false)
})

test('Chaque coauteur signe la même version et reste distinct du relecteur', async () => {
  const author = await member('CHRONIQUEUR', 'Plume principale')
  const coauthor = await member('CHRONIQUEUR', 'Première cosignature')
  const laterCoauthor = await member('CHRONIQUEUR', 'Deuxième cosignature')
  const wrongProfession = await member('MENESTREL_ARTISTE', 'Témoin pour la chronique')
  const reviewer = await member('DIPLOMATE', 'Relecture indépendante')
  await pool().query(
    "INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','rédaction'),($2,'éditer','rédaction')",
    [coauthor.id, reviewer.id],
  )

  await edit(author, { ...draft, titre: 'Une chronique à trois voix' })
  const edition = await one(pool(), 'SELECT work,version FROM editions WHERE author=$1', [author.id])
  assert.ok(edition)
  const identifiers = { ouvrage: edition.work, version: String(edition.version) }
  const action = async (actor: Actor, choix: string, extra: Fields = {}) =>
    edit(actor, { choix, ...identifiers, revision: await revision(edition.work, edition.version), ...extra })
  const invite = (person: string) => action(author, 'inviter-coauteur', { coauteur: person })
  const sign = (actor: Actor) => action(actor, 'signer-coauteur')

  await assert.rejects(invite(wrongProfession.person))
  await invite(coauthor.person)
  await assert.rejects(action(author, 'soumettre'))
  await assert.rejects(sign(wrongProfession))
  const previous = await revision(edition.work, edition.version)
  await sign(coauthor)
  await invite(laterCoauthor.person)
  assert.notEqual(await revision(edition.work, edition.version), previous)
  await assert.rejects(action(coauthor, 'signer-coauteur', { revision: previous }))
  await sign(laterCoauthor)
  await assert.rejects(action(author, 'soumettre'))
  await sign(coauthor)
  await action(author, 'soumettre')
  await assert.rejects(action(coauthor, 'publier'))
  await action(reviewer, 'publier')
  const published = await one(pool(), publicWorks + ' AND w.id=$1', [edition.work])
  assert.equal(published?.auteur, 'Plume principale')
  assert.deepEqual(published?.coauteurs.map(({ name }: { name: string }) => name).sort(),
    ['Deuxième cosignature', 'Première cosignature'])
})

test('Un illustrateur mandaté et invité signe ses fresques dans la version publiée', async () => {
  const author = await member('CHRONIQUEUR', 'Chronique de la galerie')
  const illustrator = await member('MENESTREL_ARTISTE', 'Artiste des fresques')
  const otherIllustrator = await member('MENESTREL_ARTISTE', 'Artiste sans invitation')
  const reviewer = await member('DIPLOMATE', 'Relecture de la galerie')
  await pool().query(
    "INSERT INTO mandates(account,role,scope) VALUES($1,'illustrer','arts'),($2,'illustrer','arts'),($3,'éditer','rédaction')",
    [illustrator.id, otherIllustrator.id, reviewer.id],
  )
  const images = [Buffer.from('Première fresque d’essai'), Buffer.from('Deuxième fresque d’essai')]
  const uploads = images.map((bytes, slot) => ({ slot, decode: async () => bytes }))
  const metadata = {
    nouvelleLegende_0: 'Le conseil des témoins',
    nouveauCredit_0: 'Atelier de la galerie',
    nouvelAlt_0: 'Les témoins réunis au conseil',
    nouveauParagraphe_0: '1',
    nouvelleLegende_1: 'La cour de Solance',
    nouveauCredit_1: 'Atelier de la galerie',
    nouvelAlt_1: 'Une cour et ses galeries',
  }
  const title = 'Les deux fresques de Solance'
  await assert.rejects(edit(author, { ...draft, ...metadata, titre: title }, uploads))
  await edit(author, { ...draft, titre: title })
  const edition = await one(pool(), 'SELECT work,version FROM editions WHERE author=$1', [author.id])
  assert.ok(edition)
  const identifiers = { ouvrage: edition.work, version: String(edition.version) }
  const latestRevision = () => revision(edition.work, edition.version)
  const deposit = async (actor: Actor) => {
    const fields = { choix: 'déposer-fresques', ...identifiers, ...metadata, revision: await latestRevision() }
    return edit(actor, fields, uploads)
  }
  await assert.rejects(deposit(otherIllustrator))
  await edit(author, {
    choix: 'inviter-illustrateur', ...identifiers, illustrateur: illustrator.person, revision: await latestRevision(),
  })
  await deposit(illustrator)
  const getImage = (position: number, account: string | null) =>
    editionImageBytes(pool(), edition.work, edition.version, position, account, editorial)
  assert.equal(await getImage(1, null), undefined)
  assert.deepEqual((await getImage(1, reviewer.id))?.bytes, images[0])

  await edit(author, { choix: 'soumettre', ...identifiers, revision: await latestRevision() })
  await edit(reviewer, { choix: 'publier', ...identifiers })
  assert.deepEqual((await getImage(1, null))?.bytes, images[0])
  assert.deepEqual((await getImage(2, null))?.bytes, images[1])
  const signatures = await pool().query(
    'SELECT illustrator,illustrator_name FROM edition_images WHERE work=$1 AND version=$2 ORDER BY position',
    [edition.work, edition.version],
  )
  assert.deepEqual(signatures.rows, images.map(() => ({
    illustrator: illustrator.id, illustrator_name: 'Artiste des fresques',
  })))
})

test('Les passages de référence restent lisibles et leur révision suit les droits éditoriaux', async () => {
  const world = await books()
  for (const passage of wikiPassages) {
    const book = world.find((entry) => entry.slug === passage.book)
    assert.ok(book)
    assert.equal(book.body[locatePassage(book, passage)]?.[1], passage.original)
  }

  const passage = wikiPassages.find((entry) => entry.skill === 'PROTOCOLE')!
  const author = await member('GARDIEN_CEREMONIALS', 'Gardien du cérémonial')
  const witness = await member('DIPLOMATE', 'Témoin protocolaire')
  const reviewer = await member('DIPLOMATE', 'Relecture du cérémonial')
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives')", [reviewer.id])
  const fields = { ...draft, titre: passage.heading, passage: passage.id, base: '0' }
  await assert.rejects(edit(witness, fields))
  await edit(author, fields)
  const published = () => one(pool(), publicWorks + ' AND w.id=$1', [passage.id])
  assert.equal(await published(), undefined)
  await edit(author, { choix: 'soumettre', ouvrage: passage.id, version: '1', revision: '0' })
  await edit(reviewer, { choix: 'publier', ouvrage: passage.id, version: '1' })
  assert.equal((await published())?.body, fields.texte)
  assert.equal((await published())?.category, passage.section.category)
  const book = world.find((entry) => entry.slug === passage.book)!
  assert.equal(book.body[locatePassage(book, passage)]?.[1], passage.original)
})

test('La restauration préserve les anciens articles et les signatures des nouvelles éditions', async () => {
  const migrationNames = (await readdir('migrations')).filter((name) => name.endsWith('.sql')).sort()
  const databases: pg.Pool[] = []
  async function prepare(database: string, names: string[]) {
    await cluster.pg.createDatabase(database)
    const target = new pg.Pool({ connectionString: cluster.url.replace(/\/postgres$/, '/' + database) })
    databases.push(target)
    await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const name of names) {
      await target.query(await readFile('migrations/' + name, 'utf8'))
      await target.query('INSERT INTO migrations(name) VALUES($1)', [name])
    }
    await target.query("INSERT INTO campaign(kind) VALUES('test')")
    await installReferenceWorlds(target)
    await installWelcome(target)
    return target
  }

  try {
    const legacy = await prepare('wiki_backup_old', migrationNames.filter((name) => name < '018-'))
    const author = randomUUID()
    const collaborator = randomUUID()
    const work = randomUUID()
    for (const account of [author, collaborator]) {
      await legacy.query(
        "INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,'Archives','essai','pilote',true)",
        [account, account + '@example.test'],
      )
    }
    await legacy.query("INSERT INTO works(id,category,public_version) VALUES($1,'Article historique',1)", [work])
    await legacy.query(
      "INSERT INTO editions(work,version,author,title,body,sources,state) VALUES($1,1,$2,'Histoire de Solance','Texte transmis.','Archives','publié')",
      [work, author],
    )
    const upgraded = await prepare('wiki_backup_upgraded', migrationNames)
    await restore(upgraded, await snapshot(legacy))
    assert.deepEqual(await one(upgraded, 'SELECT title,wiki_revision FROM editions WHERE work=$1', [work]), {
      title: 'Histoire de Solance',
      wiki_revision: 0,
    })

    await upgraded.query("UPDATE editions SET wiki_author_name='Auteur en jeu' WHERE work=$1", [work])
    await upgraded.query(
      "INSERT INTO edition_coauthors(work,version,account,accepted_at,signer_name) VALUES($1,1,$2,now(),'Coauteur en jeu')",
      [work, collaborator],
    )
    await upgraded.query('INSERT INTO edition_illustrators(work,version,account) VALUES($1,1,$2)', [work, collaborator])
    const bytes = Buffer.from('Fresque signée')
    const image = await one(upgraded, 'INSERT INTO library_images(bytes) VALUES($1) RETURNING id', [bytes])
    assert.ok(image)
    await upgraded.query(
      "INSERT INTO edition_images(work,version,position,image,caption,credit,alt,illustrator,illustrator_name) VALUES($1,1,1,$2,'Solance','Atelier','La cour',$3,'Illustrateur en jeu')",
      [work, image.id, collaborator],
    )
    const signed = await snapshot(upgraded)
    const recovered = await prepare('wiki_backup_signed', migrationNames)
    await restore(recovered, signed)
    const restored = await snapshot(recovered)
    for (const table of ['works', 'editions', 'edition_coauthors', 'edition_illustrators', 'library_images', 'edition_images']) {
      assert.deepEqual(restored.data[table], signed.data[table], table)
    }
  } finally {
    await Promise.all(databases.map(closeTestPool))
  }
})
