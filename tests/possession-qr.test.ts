import { randomBytes, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { one, pool, transaction, type Fields } from '../lib/db'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { possessionQrAction, possessionQrLabels, publicPossessionExhibits, readPossessionQr } from '../lib/possession-qr'
import { reservePossession, transferPossession } from '../lib/possessions'
import { migrate } from '../lib/setup'
import { makeFixtureActor, type FixtureActor } from './campagne-terrestre'
import { startCluster, closeTestPool } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let keeper: FixtureActor, guest: FixtureActor, successor: FixtureActor
let model: string
const protectedName = 'Coupe secrète d’Érébium'
const art = '/art/heraldique/ecu-imperial.webp'

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
  keeper = await makeFixtureActor('valdrenn', 'Gardien du cartel')
  guest = await makeFixtureActor('valdrenn', 'Visiteur du GN')
  successor = await makeFixtureActor('valdrenn', 'Nouvelle propriétaire')
  const staff = await makeFixtureActor('valdrenn', 'Régie des possessions')
  staff.elevated = true
  await pool().query('UPDATE people SET published=true WHERE id=ANY($1::uuid[])', [[keeper.person, successor.person]])
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
  await pool().query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 hour',now()+interval '14 days')")
  model = randomUUID()
  await pool().query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)', [model, staff.id])
  await pool().query(`INSERT INTO possession_model_versions
    (model,version,name,category,description,rarity,stackable,legal_status,transferable,illustration,effects,published_at)
    VALUES($1,1,$2,'prestige','Réalisée par un maître orfèvre.','rare',true,'licite',true,$3,
      'Annotation privée qui ne figure dans aucun cartel.',statement_timestamp())`, [model, protectedName, art])
  await configureIndividualModule(pool(), staff, { module: 'possessions', actif: 'oui' })
  const item = await mint(true, 1)
  await assert.rejects(mutate(keeper, item, { operation: 'émettre', portée: 'privé' }), /activité n’est pas ouverte pour le cycle en cours/)
  await snapshotIndividualModules(pool(), 1)
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

async function mint(known: boolean, quantity: number) {
  const id = randomUUID()
  await pool().query(`INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance,
      estimate,estimate_source,estimate_date)
    VALUES($1,$2,1,true,$3,$4,$5,'intact','Lieu privé non destiné au cartel.',
      47,'Estimation de l’orfèvre',statement_timestamp())`,
    [id, model, keeper.person, quantity, known])
  return id
}

function mutate(actor: FixtureActor, possession: string, fields: Fields) {
  return transaction(db => possessionQrAction(db, actor, { possession, ...fields }))
}

async function issue(possession: string, portée: string, more: Fields = {}, owner = keeper) {
  await mutate(owner, possession, { operation: 'émettre', portée, ...more })
  const result = (await possessionQrLabels(pool(), owner)).find(label => label.possession === possession)
  assert.ok(result)
  return result.token
}

const read = (token: string, actor: FixtureActor | null = null) => readPossessionQr(pool(), token, actor)
const exhibits = (owner = keeper) => publicPossessionExhibits(pool(), owner.person)
const events = () => one(pool(), `SELECT (SELECT count(*)::int FROM events) audit,
  (SELECT count(*)::int FROM possession_movements) movements`)
const transfer = (item: string, quantity: number, from = keeper, to = successor) =>
  transaction(async db => {
    const reservation = { ref: randomUUID(), item, owner: from.person, quantity }
    await reservePossession(db, reservation)
    return transferPossession(db, { ...reservation, recipient: to.person })
  })

test('Un QR privé reste disponible au propriétaire, et les lectures ne modifient aucun registre', async () => {
  const item = await mint(true, 1)
  const token = await issue(item, 'privé', { désignation: 'Coupe de réception' })
  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(await issue(item, 'privé', { désignation: 'Coupe de réception' }), token)
  const before = await events()
  assert.equal(await read(token), null)
  assert.equal(await read(token, guest), null)
  assert.equal(await read(randomBytes(32).toString('base64url'), guest), null)
  const owned = await read(token, keeper)
  assert.equal(owned?.status, 'active')
  if (owned?.status === 'active') {
    assert.equal(owned.card.name, protectedName)
    assert.equal(owned.designation, 'Coupe de réception')
    assert.equal(owned.canPrint, true)
  }
  assert.deepEqual(await read(token, keeper), owned)
  assert.deepEqual(await events(), before)
  await assert.rejects(mutate(guest, item, { operation: 'révoquer' }), /possession est indisponible/)

  await mutate(keeper, item, { operation: 'régler', portée: 'joueurs' })
  assert.equal(await read(token), null)
  const visible = await read(token, guest)
  assert.equal(visible?.status, 'active')
  if (visible?.status === 'active') assert.equal(visible.canPrint, false)
  assert.deepEqual(await exhibits(), [])
})

test('Un objet inconnu n’expose aucun renseignement réel, même si sa découverte est ultérieure', async () => {
  const item = await mint(false, 1)
  await assert.rejects(issue(item, 'public', { profil: 'oui' }), /objet identifié/)
  const token = await issue(item, 'public', { désignation: protectedName })
  const masked = {
    status: 'active',
    card: { name: 'Objet non identifié', description: null, image: null, category: null, rarity: null },
    canPrint: false, designation: null,
  }
  assert.deepEqual(await read(token), masked)
  assert.deepEqual(await read(token, guest), masked)
  assert.deepEqual(await read(token, keeper), { ...masked, canPrint: true })
  assert.deepEqual(await exhibits(), [])
  await pool().query('UPDATE possessions SET identified=true WHERE id=$1', [item])
  assert.deepEqual(await read(token), masked)
  assert.deepEqual(await exhibits(), [])
  await mutate(keeper, item, { operation: 'régler', portée: 'public', profil: 'oui' })
  const visible = await read(token)
  assert.equal(visible?.status, 'active')
  if (visible?.status === 'active') {
    assert.equal(visible.card.name, protectedName)
    assert.equal(visible.card.image, art)
    assert.equal(visible.estimate?.amount, 47)
    assert.equal(visible.estimate?.source, 'Estimation de l’orfèvre')
  }
  const profile = await exhibits()
  assert.equal(profile.length, 1)
  assert.equal(profile[0].token, token)
  assert.doesNotMatch(JSON.stringify(profile), /Annotation privée|Lieu privé|Gardien du cartel|ownership|owner|provenance/)
  await mutate(keeper, item, { operation: 'régler', portée: 'public' })
  assert.deepEqual(await exhibits(), [])
})

test('La séparation conserve le cartel du lot d’origine, le transfert complet annule chaque exposition précédente', async () => {
  const item = await mint(true, 3)
  const token = await issue(item, 'public', { profil: 'oui' })
  const split = await transfer(item, 1)
  assert.notEqual(split, item)
  assert.equal((await possessionQrLabels(pool(), successor)).some(label => label.possession === split), false)
  assert.equal((await read(token))?.status, 'active')
  const whole = await transfer(item, 2)
  assert.equal(whole, item)
  assert.equal(await read(token), null)
  assert.equal(await read(token, keeper), null)
  assert.equal((await read(token, successor))?.status, 'active')
  const current = (await possessionQrLabels(pool(), successor)).find(label => label.possession === item)
  assert.equal(current?.token, token)
  assert.equal(current?.scope, 'privé')
  assert.equal(current?.consentCurrent, false)
  assert.deepEqual(await exhibits(keeper), [])
  assert.deepEqual(await exhibits(successor), [])
  await assert.rejects(mutate(keeper, item, { operation: 'régler', portée: 'public' }), /possession est indisponible/)
  await transfer(item, 2, successor, keeper)
  assert.equal(await read(token), null)
  assert.deepEqual(await exhibits(), [])
  assert.equal(await issue(item, 'public', { profil: 'oui' }), token)
  assert.equal((await read(token))?.status, 'active')
})

test('La révocation peut retirer une exposition hors cycle, puis les étiquettes consommées ne montrent qu’un état', async () => {
  const item = await mint(true, 1)
  const previous = await issue(item, 'public')
  await pool().query("UPDATE eco_cycles SET state='publié' WHERE number=1")
  assert.equal((await read(previous))?.status, 'active')
  await mutate(keeper, item, { operation: 'révoquer' })
  await mutate(keeper, item, { operation: 'révoquer' })
  assert.deepEqual(await read(previous), { status: 'revoked' })
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(2,'ouvert')")
  await snapshotIndividualModules(pool(), 2)
  const token = await issue(item, 'public')
  assert.notEqual(token, previous)
  await pool().query("UPDATE possessions SET status='consumed' WHERE id=$1", [item])
  const before = await events()
  assert.deepEqual(await read(token), { status: 'consumed' })
  assert.deepEqual(await read(token, keeper), { status: 'consumed' })
  assert.deepEqual(await events(), before)
  await assert.rejects(issue(item, 'public'), /étiquette est indisponible/)
})
