import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { catalogue, books } from '../lib/catalogue'
import { editionImageBytes } from '../lib/edition-images'
import { editWork, editorial, publicWorks } from '../lib/community'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { chapterStaff } from '../lib/professional-chapters'
import { migrate } from '../lib/setup'
import { locatePassage, wikiPassages } from '../lib/wiki-passages'
import { reservedWikiSkills, wikiRights, wikiSections } from '../lib/wiki'
import { landFixture } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cl: Awaited<ReturnType<typeof startCluster>>, f: Awaited<ReturnType<typeof landFixture>>
before(async () => {
  cl = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cl.url })
  await migrate()
  f = await landFixture()
})
after(async () => { await closeTestPool(pool()); await cl.stop() })
const edit = (a: Actor, fields: Fields) => transaction(db => editWork(db, a, fields))
const category = wikiSections.find(s => s.id === 'COMMANDEMENT')!.category
const draft = { choix: 'brouillon', catégorie: category, titre: 'Les Verrières', texte: 'Récit de jeu.', sources: 'Annales publiques' }
test('Chaque compétence du catalogue possède une rubrique distincte dans un livre existant', async () => {
  assert.deepEqual(wikiSections.map(s => s.id).sort(), catalogue.skills.map(s => s.id).sort())
  assert.equal(new Set(wikiSections.map(s => s.category)).size, 25)
  const world = (await books()).filter(b => b.category === 'monde').map(b => b.slug)
  for (const s of wikiSections) assert.ok(world.includes(s.book) && s.online && s.gn && s.example)
})
test('Compétence, version et mandat indépendant conditionnent la publication', async () => {
  const author = f.officer, reviewer = f.staff
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives'),($2,'éditer','archives')", [author.id, reviewer.id])
  await assert.rejects(edit(f.lord, draft))
  await assert.rejects(edit(reviewer, draft))
  await assert.rejects(edit(author, { ...draft, sources: '' }))
  await edit(author, draft)
  const id = (await one(pool(), 'SELECT id FROM works WHERE category=$1', [category]))!.id
  const published = () => one(pool(), publicWorks + ' AND w.id=$1', [id])
  const action = (a: Actor, choix: string, version: string) => edit(a, { choix, ouvrage: id, version })
  assert.equal(await published(), undefined)
  await assert.rejects(edit(f.member, { ...draft, ouvrage: id, catégorie: 'Article historique' }))
  await action(author, 'soumettre', '1')
  await assert.rejects(action(author, 'publier', '1'))
  await assert.rejects(action(f.lord, 'publier', '1'))
  await action(reviewer, 'publier', '1')
  assert.equal((await published())!.version, 1)
  await edit(author, { ...draft, choix: 'proposer', ouvrage: id, base: '1', titre: 'Deuxième récit' })
  await edit(f.deputy, { ...draft, choix: 'proposer', ouvrage: id, base: '1', titre: 'Récit concurrent' })
  await action(reviewer, 'publier', '2')
  await assert.rejects(action(reviewer, 'publier', '3'))
  assert.equal((await published())!.title, 'Deuxième récit')
  await edit(author, { ...draft, ouvrage: id, base: '2' })
  await pool().query('UPDATE accounts SET suspended=true WHERE id=$1', [author.id])
  await assert.rejects(action(author, 'soumettre', '4'))
  await pool().query('UPDATE accounts SET suspended=false WHERE id=$1', [author.id])
  await action(author, 'soumettre', '4')
  await pool().query("UPDATE people SET skills='{}' WHERE id=$1", [author.person])
  await assert.rejects(action(reviewer, 'publier', '4'))
  await pool().query('UPDATE works SET hidden=true WHERE id=$1', [id])
  assert.equal(await published(), undefined)
  await assert.rejects(edit(f.deputy, { ...draft, ouvrage: id, base: '2' }))
  await edit(f.lord, { ...draft, catégorie: 'Article historique' })
})
test('Aptitudes réservées : dignité vérifiée, indépendante de la communion du cycle', async () => {
  const p = f.member
  await pool().query('UPDATE people SET skills=$2 WHERE id=$1', [p.person, reservedWikiSkills])
  assert.equal((await wikiRights(pool(), p.id)).size, 0)
  await transaction(db => chapterStaff(db, f.staff, { operation: 'investiture-attestée',
    id: randomUUID(), personne: p.person, chapitre: 'aube', acte: 'Investiture de la cour pour la recette.' }))
  assert.deepEqual(await wikiRights(pool(), p.id), new Set(reservedWikiSkills))
  await pool().query("UPDATE nobility_recognitions SET status='REVOKED',revoked_at=now(),revoked_by=$2,revoke_reason='Retrait de recette' WHERE person=$1 AND kind='MERIT'", [p.person, f.staff.id])
  assert.equal((await wikiRights(pool(), p.id)).size, 0)
})
test('Réviser un passage du livre conserve le texte de référence et le remplace seulement après relecture', async () => {
  const db = pool(), passage = wikiPassages.find(p => p.skill === 'PROTOCOLE')!
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives') ON CONFLICT DO NOTHING", [f.staff.id])
  const book = (await books()).find(b => b.slug === passage.book)!
  assert.equal(book.body[locatePassage(book, passage)][1], passage.original)
  const altered = { ...book, body: book.body.map(([k,t]): [string,string] => [k,t === passage.original ? 'Nouvelle édition canonique.' : t]) }
  assert.equal(locatePassage(altered, passage), -1)
  await db.query('UPDATE people SET skills=$2 WHERE id=$1', [f.member.person, ['PROTOCOLE']])
  const fields = { ...draft, choix: 'proposer', passage: passage.id, titre: passage.heading, texte: 'Révision proposée en Conseil.', base: '0' }
  await assert.rejects(edit(f.lord, { ...fields, catégorie: 'Article historique' }))
  await assert.rejects(edit(f.member, { ...fields, passage: randomUUID() }))
  await edit(f.member, fields)
  const current = () => one(db, publicWorks + ' AND w.id=$1', [passage.id])
  assert.equal(await current(), undefined)
  await edit(f.staff, { choix: 'publier', ouvrage: passage.id, version: '1' })
  assert.equal((await current())!.body, fields.texte)
  assert.equal((await current())!.category, passage.section.category)
  assert.equal(book.body[locatePassage(book,passage)][1], passage.original)
  await assert.rejects(edit(f.member, fields))
})
test('Illustrations privées avant validation, réutilisation et retrait indépendants selon la version', async () => {
  const db = pool(), author = f.deputy, reviewer = f.staff
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives') ON CONFLICT DO NOTHING",[reviewer.id])
  const image = Buffer.from('données déjà converties pour cet essai')
  const upload = {slot:0,decode:async () => image}
  const job = { ...draft, choix:'proposer', titre:'Annales illustrées', nouvelleLegende_0:'La cour',
    nouveauCredit_0:'Atelier des Verrières', nouvelAlt_0:'Les invités réunis dans la salle', nouveauParagraphe_0:'1' }
  const imagesBefore = (await one(db,'SELECT count(*)::int AS n FROM library_images'))!.n
  await assert.rejects(transaction(c => editWork(c,author,{...job,nouveauCredit_0:''},[upload])))
  await assert.rejects(transaction(c => editWork(c,author,job,[upload,{slot:1,decode:async () => { throw Error('Image invalide') }}])))
  assert.equal((await one(db,'SELECT count(*)::int AS n FROM library_images'))!.n,imagesBefore)
  await transaction(c => editWork(c,author,job,[upload]))
  const id = (await one(db,'SELECT work FROM editions WHERE title=$1',[job.titre]))!.work
  const get = (n: number,account: string|null) => editionImageBytes(db,id,n,1,account,editorial)
  assert.equal(await get(1,null),undefined)
  assert.equal(await get(1,f.lord.id),undefined)
  assert.deepEqual((await get(1,reviewer.id))!.bytes,image)
  const publish = (n: number) => edit(reviewer,{choix:'publier',ouvrage:id,version:String(n)})
  await publish(1)
  assert.deepEqual((await get(1,null))!.bytes,image)
  await edit(author,{...draft,choix:'proposer',ouvrage:id,base:'1',legende_1:'L’entrée de la duchesse'})
  await publish(2)
  let current = (await one(db,publicWorks+' AND w.id=$1',[id]))!
  assert.equal(current.illustrations[0].caption,'L’entrée de la duchesse')
  assert.equal(current.illustrations[0].afterParagraph,1)
  assert.equal((await one(db,'SELECT count(*)::int AS n FROM library_images'))!.n,imagesBefore+1)
  await edit(author,{...draft,choix:'proposer',ouvrage:id,base:'2',retirer_1:'oui'})
  await publish(3)
  current = (await one(db,publicWorks+' AND w.id=$1',[id]))!
  assert.deepEqual(current.illustrations,[])
  assert.equal(await get(3,null),undefined)
  assert.deepEqual((await get(2,null))!.bytes,image)
  await db.query('UPDATE works SET hidden=true WHERE id=$1',[id])
  assert.equal(await get(2,null),undefined)
})
