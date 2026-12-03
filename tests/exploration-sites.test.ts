import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { one, pool, transaction, type Fields } from '../lib/db'
import { explorationSiteAction, explorationSiteForActor, explorationSiteOffice, listExplorationSites } from '../lib/exploration-sites'
import { migrate } from '../lib/setup'
import { amber, opal, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof professionFixture>>
const world = 'ilyne'

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  fixture = await professionFixture()
  await pool().query('UPDATE fiefs SET holder=$1,controller=$1 WHERE id=$2', [amber, world])
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

function template(site: string, changes: Fields = {}): Fields {
  return {
    operation: 'préparer', site, version: '0', revision: '0', monde: world, titre: 'Clairière de l’Ancienne Route',
    description: 'Clairière au pied de la tour d’arpentage.', visibilite: 'private', protege: 'oui', capacite: '2',
    etape1: 'Le gué et sa rive sont accessibles.',
    choix1a: 'Suivre la rive', issue1a: 'Des bornes de pierre guident votre marche.',
    choix1b: 'Traverser le gué', issue1b: 'Le gué révèle un ancien pavement.',
    etape2: 'Des pousses apparaissent au bord de l’eau.',
    choix2a: 'Prélever un fragment', issue2a: 'Un prélèvement ordinaire est possible.',
    choix2b: 'Relever sans prélever', issue2b: 'Vous laissez le site intact et complétez le relevé.',
    ...changes,
  }
}

const submit = (form: Fields, actor = fixture.staff) => transaction(db => explorationSiteAction(db, actor, form))
const publish = (site: string, version: number, revision = 1) => submit({
  operation: 'publier', site, version: String(version), revision: String(revision),
})

test('Une piste privée ne dévoile ses étapes qu’à une personne connue et autorisée par le contrôleur actuel', async () => {
  const site = randomUUID(), guest = fixture.scholar, controller = fixture.lord
  await submit(template(site))
  await assert.rejects(submit(template(site, { titre: 'Brouillon perdu' })), { code: 'exploration-version' })
  await publish(site, 1)
  assert.equal((await listExplorationSites(pool(), guest, world)).some(value => value.id === site), false)
  assert.equal(await explorationSiteForActor(pool(), guest, site), null)
  const published = (await explorationSiteOffice(pool(), controller))!.sites.find(value => value.id === site)
  assert.equal(published?.mayAuthorize, true)
  assert.equal(published?.draft, null)
  assert.equal(published?.published?.steps, undefined)
  assert.equal(published?.published?.description, '')

  await submit({ operation: 'autoriser', site, personne: guest.person }, controller)
  assert.equal(await explorationSiteForActor(pool(), guest, site), null)
  await submit({ operation: 'confier', site, personne: guest.person })
  const listing = (await listExplorationSites(pool(), guest, world)).find(value => value.id === site)
  assert.equal(listing?.mayEnter, true)
  assert.equal('steps' in listing!, false)
  assert.equal((await explorationSiteForActor(pool(), guest, site))?.steps[0].choices[0].label, 'Suivre la rive')

  await pool().query('UPDATE fiefs SET controller=$1 WHERE id=$2', [opal, world])
  assert.equal(await explorationSiteForActor(pool(), guest, site, 1), null)
  await assert.rejects(submit({ operation: 'autoriser', site, personne: guest.person }, controller), { code: 'exploration-permis' })
  await pool().query('UPDATE fiefs SET controller=$1 WHERE id=$2', [amber, world])
  await submit({ operation: 'retirer-autorisation', site, personne: guest.person }, controller)
  assert.equal((await listExplorationSites(pool(), guest, world)).find(value => value.id === site)?.mayEnter, false)
  await submit({ operation: 'révoquer', site, personne: guest.person })
  assert.equal((await listExplorationSites(pool(), guest, world)).some(value => value.id === site), false)
})

test('Les versions publiées sont immuables et la version engagée reste lisible après retrait du site', async () => {
  const site = randomUUID(), guest = fixture.scholar
  await submit(template(site, { visibilite: 'public', protege: 'non' }))
  await publish(site, 1)
  await assert.rejects(pool().query('UPDATE exploration_site_versions SET title=$1 WHERE site=$2 AND version=1', ['Autre texte', site]))
  await submit(template(site, { visibilite: 'public', protege: 'non', titre: 'Clairière après la crue' }))
  assert.equal((await explorationSiteForActor(pool(), guest, site))?.version, 1)
  await publish(site, 2)
  assert.equal((await explorationSiteForActor(pool(), guest, site))?.version, 2)
  assert.equal((await explorationSiteForActor(pool(), guest, site, 1))?.title, 'Clairière de l’Ancienne Route')
  await submit({ operation: 'retirer', site, version: '2', revision: '1' })
  assert.equal(await explorationSiteForActor(pool(), guest, site), null)
  assert.equal((await explorationSiteForActor(pool(), guest, site, 1))?.version, 1)

  await submit(template(site, { visibilite: 'private', protege: 'non', titre: 'Clairière à nouveau accessible sur invitation' }))
  await publish(site, 3)
  assert.equal(await explorationSiteForActor(pool(), guest, site, 1), null)
  await submit({ operation: 'confier', site, personne: guest.person })
  assert.equal((await explorationSiteForActor(pool(), guest, site))?.version, 3)
  assert.equal((await explorationSiteForActor(pool(), guest, site, 1))?.version, 1)
})

test('L’éditeur valide les choix, le plafond et les modèles ordinaires versionnés', async () => {
  const site = randomUUID()
  await assert.rejects(submit(template(site, { capacite: '41' })), { code: 'exploration-paramètre' })
  await assert.rejects(submit(template(site, { choix1b: 'Suivre la rive' })), { code: 'exploration-choix' })
  await assert.rejects(submit(template(site, { monde: 'inconnu' })), { code: 'exploration-monde' })
  const component = randomUUID(), nacre = randomUUID()
  for (const [model, name] of [[component, 'Racine de vie'], [nacre, 'Nacre noire']] as const) {
    await pool().query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)', [model, fixture.staff.id])
    await pool().query(`INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,
      legal_status,transferable,published_at) VALUES($1,1,$2,'composant-biologique','Spécimen de recette.',
      'courante',true,'licite',true,statement_timestamp())`, [model, name])
  }
  await assert.rejects(submit(template(site, { modele1a: component + '/1', quantite1a: '1' })), { code: 'exploration-gain' })
  await assert.rejects(submit(template(site, { modele2a: nacre + '/1', quantite2a: '1' })))
  assert.equal(await one(pool(), 'SELECT 1 FROM exploration_sites WHERE id=$1', [site]), undefined)
  await submit(template(site, { visibilite: 'public', protege: 'non', modele2a: component + '/1', quantite2a: '2' }))
  await publish(site, 1)
  const reward = (await explorationSiteForActor(pool(), fixture.scholar, site))!.steps[1].choices[0]
  assert.deepEqual(reward.model, { id: component, version: 1 })
  assert.equal(reward.quantity, 2)
})
