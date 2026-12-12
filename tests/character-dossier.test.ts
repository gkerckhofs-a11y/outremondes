import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import pg from 'pg'
import { restore, snapshot } from '../lib/backup'
import { characterActs, journalAction, journalEntries } from '../lib/character-chronicles'
import { characterContext, characterTab } from '../lib/character-routes'
import { getPerson, saveSheet } from '../lib/characters'
import { one, pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Les anciens onglets et les dossiers personnels retrouvent le bon contexte', () => {
  assert.deepEqual(['fiche','modifier','competences','titres','famille','patrimoine'].map(characterTab),
    ['identite','identite','carriere','dignites','lignage','patrimoine'])
  assert.equal(characterContext('/jeu/intendance','personnel'), 'patrimoine')
  assert.equal(characterContext('/jeu/intendance','budget','personnage'), undefined)
  assert.equal(characterContext('/jeu/professions',null,'personnage'), 'carriere')
  assert.equal(characterContext('/jeu/professions'), 'carriere')
  assert.equal(characterContext('/jeu/ma-maison/lignage',null,'personnage'), undefined)
  assert.equal(characterContext('/regie/possessions',null,'personnage'), undefined)
})

test('Publication explicite, journal privé, actes du titulaire, copie volontaire et sauvegarde', async () => {
  const instance = await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test', DATABASE_URL:instance.url})
  const db = pool()
  try {
    await migrate()
    const owner = await makeFixtureActor('varkhan','Fidèle fictif')
    const friend = await makeFixtureActor('varkhan','Correspondant fictif')
    const outsider = await makeFixtureActor('ordan','Tiers fictif')
    await db.query('UPDATE people SET active_at=now(),published=true WHERE id=ANY($1::uuid[])', [[owner.person,friend.person]])
    const before = (await getPerson(db,owner.id))!
    await transaction(c=>saveSheet(c,owner,{revision:String(before.revision),présentation:'Présentation mise à jour'}))
    assert.equal((await getPerson(db,owner.id))?.published,true)
    await assert.rejects(transaction(c=>saveSheet(c,owner,{revision:String(before.revision),nom:'Ancienne révision'})), /version/u)
    const changed = (await getPerson(db,owner.id))!
    await transaction(c=>saveSheet(c,owner,{revision:String(changed.revision),modifierPublication:'oui'}))
    const privatePerson = (await getPerson(db,owner.id))!
    assert.equal(privatePerson.published,false)
    await transaction(c=>saveSheet(c,owner,{revision:String(privatePerson.revision),présentation:'Un autre texte'}))
    assert.equal((await getPerson(db,owner.id))?.published,false)

    const [activation] = await characterActs(db,owner,owner.person)
    const [foreign] = await characterActs(db,friend,friend.person)
    assert.equal(activation.label,'Activation du personnage')
    assert.deepEqual(await characterActs(db,friend,owner.person),[])
    const note = randomUUID()
    const write = {operation:'créer',souvenir:note,titre:'Le retour',texte:'Un <b>souvenir</b> privé.',acte:activation.key,dateRp:'612'}
    await assert.rejects(transaction(c=>journalAction(c,owner,{...write,acte:foreign.key})), /accessible/u)
    await transaction(c=>journalAction(c,owner,write))
    await transaction(c=>journalAction(c,owner,write))
    const [entry] = await journalEntries(db,owner,owner.person,1)
    assert.equal(entry.revision,1)
    assert.equal(entry.body,write.texte)
    assert.deepEqual(await journalEntries(db,friend,owner.person,1),[])
    await assert.rejects(transaction(c=>journalAction(c,friend,{...write,operation:'modifier',revision:'1'})), /modifié/u)
    await assert.rejects(transaction(c=>journalAction(c,friend,{...write,souvenir:note,acte:''})), /déjà été utilisé/u)

    const edit = {...write,operation:'modifier',revision:'1',titre:'V'.repeat(120),texte:'Voyage aux Verrières.'}
    await transaction(c=>journalAction(c,owner,edit))
    await assert.rejects(transaction(c=>journalAction(c,owner,edit)), /modifié/u)

    const share = {operation:'partager',souvenir:note,revision:'2',document:randomUUID(),destinataire:friend.id,confirmation:'oui'}
    await assert.rejects(transaction(c=>journalAction(c,owner,{...share,confirmation:''})), /Confirmez/u)
    // Une copie volontaire peut désormais être adressée à un personnage actif
    // d'une autre Maison, même lorsque sa fiche n'est pas publiée.
    const foreignShare={...share,document:randomUUID(),destinataire:outsider.id}
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[outsider.id,owner.id])
    await assert.rejects(transaction(c=>journalAction(c,owner,foreignShare)), /Destinataire indisponible/u)
    assert.equal(await one(db,'SELECT 1 FROM political_messages WHERE id=$1',[foreignShare.document]),undefined)
    await db.query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[outsider.id,owner.id])
    assert.equal((await getPerson(db,outsider.id))?.published,false)
    await transaction(c=>journalAction(c,owner,foreignShare))
    assert.equal((await one(db,'SELECT recipient FROM political_messages WHERE id=$1',[foreignShare.document]))?.recipient,outsider.id)
    assert.deepEqual(await journalEntries(db,outsider,owner.person,1),[])
    await transaction(c=>journalAction(c,owner,share))
    await transaction(c=>journalAction(c,owner,share))
    const sent = await one(db,'SELECT title,body,recipient,forum FROM political_messages WHERE id=$1',[share.document])
    assert.deepEqual(sent,{title:'Souvenir · ' + edit.titre,body:'Date du souvenir · 612\n\nVoyage aux Verrières.',recipient:friend.id,forum:null})
    assert.equal((await journalEntries(db,owner,owner.person,1)).length,1)

    const copy = await snapshot(db)
    const restored = await startCluster()
    const target = new pg.Pool({connectionString:restored.url})
    try {
      await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for (const migration of copy.migrations) {
        await target.query(await readFile('migrations/'+migration, 'utf8'))
        await target.query('INSERT INTO migrations(name) VALUES($1)',[migration])
      }
      await target.query("INSERT INTO campaign(kind) VALUES('test')")
      await restore(target,copy)
      assert.deepEqual((await snapshot(target)).data.character_journal,copy.data.character_journal)
    } finally {
      await closeTestPool(target)
      await restored.stop()
    }

    assert.equal((await one(db,"SELECT count(*)::int count FROM eco_operations WHERE label LIKE '%souvenir%'"))?.count,0)
    await assert.rejects(transaction(c=>journalAction(c,owner,{operation:'supprimer',souvenir:note,revision:'1',confirmation:'oui'})), /modifié/u)
    await transaction(c=>journalAction(c,owner,{operation:'supprimer',souvenir:note,revision:'2',confirmation:'oui'}))
    assert.deepEqual(await journalEntries(db,owner,owner.person,1),[])
    assert.equal((await one(db,'SELECT count(*)::int count FROM political_messages WHERE id=$1',[share.document]))?.count,1)
    assert.equal((await characterActs(db,owner,owner.person)).length,1)
  } finally {
    await closeTestPool(db)
    await instance.stop()
  }
})
