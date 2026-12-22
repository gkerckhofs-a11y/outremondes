import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { one, pool, transaction, type Actor, type Db, type Fields } from '../lib/db'
import { available, checkBooks, houseAccount, personalAccount, post } from '../lib/economy-ledger'
import { distributionAction, distributionOffice } from '../lib/individual-distribution'
import { configureIndividualModule, individualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let staff: Actor
const cycle = 1
const submit = (actor: Actor, f: Omit<Fields, 'cycle'>, n = cycle) =>
  transaction((db) => distributionAction(db, actor, { ...f, cycle: String(n) }))
const office = (actor: Actor) => distributionOffice(pool(), actor)
const personBalance = (person: string) => available(pool(), personalAccount(person), 'C')
const houseBalance = (house: string) => available(pool(), houseAccount(house), 'C')

async function member(db: Db, house: string, name: string, profession: string) {
  const id = randomUUID(), person = randomUUID()
  await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,$3,'essai','pilote',true)",
    [id, id + '@example.test', name])
  await db.query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')", [id, house])
  await db.query("INSERT INTO people(id,account,house,state,profession,skills,sheet) VALUES($1,$2,$3,'actif',$4,$5,$6)",
    [person, id, house, profession, ['COMPTES', 'CONTRATS', 'NEGOCE'], { nom: name }])
  await db.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,'Activation de recette')",
    [person, { crédits: 3, 'sceaux rouges': 3, prestige: 3 }])
  return { id, person, elevated: false }
}

async function fragment(credits: number, options: { reserve?: number; charges?: boolean } = {}) {
  const house = 'finance-' + randomUUID()
  const home = houseAccount(house)
  return transaction(async (db) => {
    await db.query("INSERT INTO houses(id,name,state,mode) VALUES($1,$1,'reconnu','Conservation')", [house])
    const lord = await member(db, house, 'Lady des Comptes', 'DIPLOMATE')
    const broker = await member(db, house, 'Argentier de Maison', 'BANQUIER_COURTIER')
    const steward = await member(db, house, 'Intendance de Maison', 'INTENDANT')
    const beneficiary = await member(db, house, 'Explorateur des Comptes', 'EXPLORATEUR')
    const title = await one(db,
      "INSERT INTO acts(house,kind,actor,details) VALUES($1,'reconnaissance',$2,'{}') RETURNING id", [house, staff.id])
    await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)', [house, lord.person, title!.id])
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2)", [steward.id, house])
    await post(db, {
      id: 'production/1/' + house, cycle, kind: 'production', label: 'Production de recette',
      detail: { house, profile: 'Mixte', reference: true, occupied: false },
    }, [{ asset: 'C', units: credits, from: 'source:production', to: home }])
    if (options.charges) {
      await post(db, {
        id: 'production/1/stérile/' + house, cycle, kind: 'production', label: 'Fief stérile de recette',
        detail: { house, profile: 'Stratégique stérile', reference: false, occupied: false },
      }, [])
    }
    if (options.reserve) {
      await post(db, {
        id: 'séquestre/' + house, cycle, kind: 'profession-commande', label: 'Fonds réservés pour une commande',
        detail: { house },
      }, [{ asset: 'C', units: options.reserve, from: home, to: 'séquestre:profession/commande/' + house }])
    }
    return { house, lord, broker, steward, beneficiary }
  })
}

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
  await transaction(async (db) => {
    staff = { ...await member(db, 'valdrenn', 'Régie économique', 'DIPLOMATE'), elevated: true }
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
    await db.query("INSERT INTO eco_cycles(number,state) VALUES($1,'ouvert')", [cycle])
    await configureIndividualModule(db, staff, { module: 'distribution', actif: 'oui' })
    assert.equal(await individualModule(db, 'distribution', cycle), null)
    await snapshotIndividualModules(db, cycle)
  })
})

after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

function draft(person: string, amount: number, id: string = randomUUID()): Fields {
  return { id, operation: 'préparer', motif: 'Soutenir une mission de la Maison', ['montant_' + person]: String(amount) }
}
const confirm = (actor: Actor, id: string, version = '1') => submit(actor, { id, operation: 'confirmer', version })
const delegate = (actor: Actor, person: string, limit: number) => submit(actor, {
  operation: 'déléguer', personne: person, plafond: String(limit), motif: 'Délégation votée par la Maison',
})

test('Un mandat financier distinct ouvre le bureau et la Maison distribue sans crédit supplémentaire', async () => {
  const f = await fragment(30, { reserve: 5, charges: true })
  const other = await fragment(7)
  assert.equal(await office(f.steward), null)
  assert.equal(await office(f.broker), null)
  assert.equal(await office(f.beneficiary), null)
  assert.equal((await office(f.lord))?.role, 'titulaire')
  await assert.rejects(submit(f.steward, draft(f.beneficiary.person, 1)), { code: 'mandat' })
  await assert.rejects(delegate(f.lord, f.steward.person, 8), { code: 'mandat' })
  await assert.rejects(delegate(f.lord, other.broker.person, 8), { code: 'mandat' })
  await delegate(f.lord, f.broker.person, 8)

  const view = await office(f.broker)
  assert.equal(view?.role, 'argentier')
  assert.equal(view?.available, 25)
  assert.equal(view?.reserved, 5)
  assert.equal(view?.priorityCharges, 1)
  assert.equal(view?.distributable, 24)
  assert.equal(view?.revenue, 30)
  assert.equal(view?.mandateRemaining, 8)
  assert.ok(view?.recipients.every(({ id }) => id !== other.beneficiary.person))
  const proposal = { ...draft(f.beneficiary.person, 4), ['montant_' + f.steward.person]: '2' }
  await assert.rejects(submit(f.broker, { ...proposal, ['montant_' + other.beneficiary.person]: '1' }),
    { code: 'bénéficiaires' })
  await submit(f.broker, proposal)
  assert.equal(await personBalance(f.beneficiary.person), 3)
  assert.equal(await houseBalance(f.house), 25)
  await assert.rejects(confirm(other.lord, proposal.id), { code: 'distribution' })
  await Promise.all([confirm(f.broker, proposal.id), confirm(f.broker, proposal.id)])
  assert.equal(await personBalance(f.beneficiary.person), 7)
  assert.equal(await personBalance(f.steward.person), 5)
  assert.equal(await houseBalance(f.house), 19)
  assert.equal((await office(f.broker))?.mandateRemaining, 2)
  assert.equal((await office(f.lord))?.delegates.find(d=>d.person===f.broker.person)?.remaining,2)
  await delegate(f.lord,f.broker.person,7)
  assert.equal((await office(f.broker))?.mandateRemaining,1)
  await delegate(f.lord,f.broker.person,8)
  assert.equal((await office(f.lord))?.distributed, 6)
  const payment = await one(pool(), 'SELECT count(*)::int AS n FROM eco_moves WHERE operation=$1', ['distribution/' + proposal.id])
  assert.equal(payment?.n, 2)
  const notice = await one(pool(), "SELECT count(*)::int AS n FROM notifications WHERE account=$1 AND body LIKE '%versé 4 C.%'", [f.beneficiary.id])
  assert.equal(notice?.n, 1)
  await checkBooks(pool(), cycle)
})

test('Confirmation exacte, plafond, appartenance et révocation sont contrôlés de nouveau', async () => {
  const f = await fragment(25)
  await delegate(f.lord, f.broker.person, 6)
  const first = draft(f.beneficiary.person, 4)
  await submit(f.broker, first)
  await confirm(f.broker, first.id)

  const second = draft(f.beneficiary.person, 2)
  await submit(f.broker, second)
  await submit(f.broker, { ...draft(f.beneficiary.person, 3, second.id), version: '1' })
  await assert.rejects(confirm(f.broker, second.id), { code: 'version' })
  await assert.rejects(confirm(f.broker, second.id, '2'), { code: 'plafond' })
  await pool().query("UPDATE seats SET state='préparatoire' WHERE account=$1", [f.beneficiary.id])
  await assert.rejects(confirm(f.lord, second.id, '2'), { code: 'bénéficiaires' })
  await pool().query("UPDATE seats SET state='actif' WHERE account=$1", [f.beneficiary.id])
  await pool().query("UPDATE people SET profession='INTENDANT' WHERE id=$1", [f.broker.person])
  await assert.rejects(confirm(f.broker, second.id, '2'), { code: 'mandat' })
  await pool().query("UPDATE people SET profession='BANQUIER_COURTIER' WHERE id=$1", [f.broker.person])
  await submit(f.lord, { operation: 'révoquer', personne: f.broker.person, motif: 'Fin du mandat' })
  await assert.rejects(confirm(f.broker, second.id, '2'), { code: 'mandat' })
  await confirm(f.lord, second.id, '2')
  assert.equal(await personBalance(f.beneficiary.person), 10)
  assert.equal(await houseBalance(f.house), 18)
})

test('Les escrows et les charges prioritaires protègent la couverture en cas de confirmations concurrentes', async () => {
  const f = await fragment(13, { reserve: 5, charges: true })
  const tooMuch = draft(f.steward.person, 8)
  await submit(f.lord, tooMuch)
  await assert.rejects(confirm(f.lord, tooMuch.id), { code: 'provision' })
  await submit(f.lord, { operation: 'annuler', id: tooMuch.id, version: '1' })
  await assert.rejects(confirm(f.lord, tooMuch.id), { code: 'distribution' })

  const first = draft(f.steward.person, 7), second = draft(f.beneficiary.person, 7)
  await submit(f.lord, first)
  await submit(f.lord, second)
  const settled = await Promise.allSettled([confirm(f.lord, first.id), confirm(f.lord, second.id)])
  assert.equal(settled.filter((result) => result.status === 'fulfilled').length, 1)
  const failed = settled.find((result) => result.status === 'rejected')
  assert.equal(failed?.reason.code, 'provision')
  const winner = settled[0].status === 'fulfilled' ? first : second
  await confirm(f.lord, winner.id)
  assert.equal(await houseBalance(f.house), 1)
  assert.equal(await personBalance(f.steward.person) + await personBalance(f.beneficiary.person), 13)
  assert.equal((await office(f.lord))?.reserved, 5)
  await checkBooks(pool(), cycle)
})

test('Un modèle nommé et versionné donne un brouillon réutilisable entre les cycles sans débit automatique', async () => {
  const f = await fragment(20)
  const other = await fragment(7)
  await delegate(f.lord, f.broker.person, 8)
  const proposal = draft(f.beneficiary.person, 4)
  const modele = randomUUID()
  await submit(f.broker, proposal)
  const save = { operation: 'enregistrer-modèle', id: proposal.id, version: '1', modele, nom: 'Missions du cycle' }
  await assert.rejects(submit(f.steward, save), { code: 'mandat' })
  await submit(f.broker, save)
  await submit(f.broker, save)
  assert.equal((await office(f.lord))?.templates.length, 1)
  assert.deepEqual((await office(f.lord))?.templates[0].payments, [{ person: f.beneficiary.person, amount: 4 }])
  assert.deepEqual((await office(other.lord))?.templates, [])
  const otherDraft = draft(other.beneficiary.person, 1)
  await submit(other.lord, otherDraft)
  await assert.rejects(submit(other.lord, { ...save, id: otherDraft.id }), { code: 'modèle' })

  await submit(f.broker, { ...draft(f.beneficiary.person, 3, proposal.id), version: '1' })
  await submit(f.lord, { ...save, nom: 'Missions de la Maison', version: '2', version_modele: '1' })
  assert.equal((await office(f.lord))?.templates[0].version, 2)
  assert.equal((await office(f.lord))?.templates[0].name, 'Missions de la Maison')
  assert.equal((await office(f.lord))?.templates[0].total, 3)
  await assert.rejects(submit(f.lord, { ...save, nom: 'Modèle périmé', version: '2', version_modele: '1' }),
    { code: 'version' })
  const loaded = { id: randomUUID(), modele, version_modele: '2', operation: 'charger-modèle' }
  await assert.rejects(submit(f.lord, { ...loaded, version_modele: '1' }), { code: 'version' })
  assert.equal(await personBalance(f.beneficiary.person), 3)
  assert.equal(await houseBalance(f.house), 20)

  await transaction(async (db) => {
    await db.query("UPDATE eco_cycles SET state='publié' WHERE number=$1", [cycle])
    await db.query("INSERT INTO eco_cycles(number,state) VALUES($1,'ouvert')", [cycle + 1])
    await snapshotIndividualModules(db, cycle + 1)
  })
  assert.equal((await office(f.broker))?.cycle, cycle + 1)
  assert.equal(await personBalance(f.beneficiary.person), 3)
  await assert.rejects(submit(other.lord, loaded, cycle + 1), { code: 'modèle' })
  await pool().query("UPDATE seats SET state='préparatoire' WHERE account=$1", [f.beneficiary.id])
  await assert.rejects(submit(f.broker, loaded, cycle + 1), { code: 'bénéficiaires' })
  await pool().query("UPDATE seats SET state='actif' WHERE account=$1", [f.beneficiary.id])
  await submit(f.broker, loaded, cycle + 1)
  await submit(f.broker, loaded, cycle + 1)
  const reopened = (await office(f.lord))?.drafts.find(({ id }) => id === loaded.id)
  assert.equal(reopened?.total, 3)
  assert.equal(reopened?.state, 'brouillon')
  assert.equal(await personBalance(f.beneficiary.person), 3)
  await submit(f.lord, { operation: 'retirer-modèle', modele, version_modele: '2' }, cycle + 1)
  assert.deepEqual((await office(f.broker))?.templates, [])
  const treasury = houseAccount(f.house)
  const reserve = 'séquestre:profession/commande/' + f.house
  await transaction((db) => post(db, {
    id: 'séquestre-modèle/' + f.house, cycle: cycle + 1, kind: 'profession-commande',
    label: 'Réserve en cours', detail: { house: f.house },
  }, [{ asset: 'C', units: 18, from: treasury, to: reserve }]))
  const confirmation = { operation: 'confirmer', id: loaded.id, version: '1' }
  await assert.rejects(submit(f.broker, confirmation, cycle + 1), { code: 'provision' })
  assert.equal((await office(f.broker))?.drafts.find(({ id }) => id === loaded.id)?.state, 'brouillon')
  assert.equal(await one(pool(), 'SELECT 1 FROM eco_operations WHERE id=$1', ['distribution/' + loaded.id]), undefined)
  await transaction((db) => post(db, {
    id: 'restitution-modèle/' + f.house, cycle: cycle + 1, kind: 'profession-commande',
    label: 'Réserve libérée', detail: { house: f.house },
  }, [{ asset: 'C', units: 18, from: reserve, to: treasury }]))
  await submit(f.broker, confirmation, cycle + 1)
  assert.equal(await personBalance(f.beneficiary.person), 6)
  assert.equal(await houseBalance(f.house), 17)
  await checkBooks(pool(), cycle + 1)
})
