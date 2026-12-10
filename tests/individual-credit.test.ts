import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { one, pool, transaction, type Fields } from '../lib/db'
import { available, personalAccount } from '../lib/economy-ledger'
import { creditLetterAction, creditLetterDesk, expireCreditLetters, verifyCreditLetter } from '../lib/individual-credit'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { migrate } from '../lib/setup'
import { type FixtureActor, makeFixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let issuer: FixtureActor, beneficiary: FixtureActor, verifier: FixtureActor
let first: FixtureActor, second: FixtureActor, stranger: FixtureActor

const expiry = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Brussels',
}).format(new Date(Date.now() + 24 * 60 * 60 * 1000)).replace(' ', 'T')

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test' })
  await migrate()
  issuer = await makeFixtureActor('valdrenn', 'Argentier', ['COMPTES', 'CONTRATS', 'NEGOCE'])
  beneficiary = await makeFixtureActor('valdrenn', 'Bénéficiaire')
  verifier = await makeFixtureActor('valdrenn', 'Vérificatrice')
  first = await makeFixtureActor('valdrenn', 'Premier financeur')
  second = await makeFixtureActor('valdrenn', 'Seconde financeuse')
  stranger = await makeFixtureActor('valdrenn', 'Témoin non habilité', ['COMPTES'])
  const staff = await makeFixtureActor('valdrenn', 'Régie')
  staff.elevated = true
  await pool().query("UPDATE people SET profession='BANQUIER_COURTIER' WHERE id=$1", [issuer.person])
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
  await pool().query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 hour',now()+interval '14 days')")
  await transaction(async (db) => {
    await configureIndividualModule(db, staff, { module: 'lettres', actif: 'oui' })
    await assert.rejects(creditLetterAction(db, issuer, { operation: 'proposer', cycle: '1' }), /activité n’est pas ouverte pour le cycle en cours/)
    await snapshotIndividualModules(db, 1)
  })
  await pool().query(`INSERT INTO grants(kind,beneficiary,goods,source)
    VALUES('personnage',$1,'{"crédits":9}','recette'),('personnage',$2,'{"crédits":5}','recette')`,
    [first.person, second.person])
})
after(async () => {
  if (!cluster) return
  await closeTestPool(pool())
  await cluster.stop()
})

const execute = (actor: FixtureActor, fields: Fields) =>
  transaction((db) => creditLetterAction(db, actor, { cycle: '1', ...fields }))
const action = (actor: FixtureActor, id: string, operation: string) => execute(actor, { id, operation })
const credits = (actor: FixtureActor) => available(pool(), personalAccount(actor.person), 'C')
const reserve = (id: string) => available(pool(), 'séquestre:lettre-crédit/' + id, 'C')
const tokenOf = async (id: string) => {
  const result = await one<{ token: string }>(pool(), 'SELECT token FROM individual_credit_letters WHERE id=$1', [id])
  assert.ok(result?.token)
  return result.token
}
const balances = () => Promise.all([credits(first), credits(second), credits(beneficiary)])
const writingCounts = () => one(pool(), `SELECT (SELECT count(*)::int FROM eco_operations) entries,
    (SELECT count(*)::int FROM eco_moves) moves,(SELECT count(*)::int FROM events) audit`)

function proposal(reference: string, override: Fields = {}): Fields {
  return {
    id: randomUUID(), operation: 'proposer', référence: reference, montant: '5',
    bénéficiaire: beneficiary.person, vérificateur: verifier.person,
    conditions: 'Garantie révocable avant clôture, pour cette opération seule.', échéance: expiry,
    financeur1: first.person, part1: '3', financeur2: second.person, part2: '2', ...override,
  }
}

test('La lettre exige le métier Argentier et conserve l’opération et les engagements proposés', async () => {
  const firstDraft = proposal('Commande Solance')
  await assert.rejects(execute(stranger, firstDraft), /Seul un Argentier/)
  await assert.rejects(execute(issuer, { ...firstDraft, vérificateur: first.person }), /vérificateur doit être distinct/)
  await execute(issuer, firstDraft)
  await execute(issuer, firstDraft)
  await assert.rejects(execute(issuer, { ...firstDraft, montant: '4' }), /autre proposition/)
  await assert.rejects(execute(issuer, proposal('COMMANDE   SOLANCE')), /déjà associée/)
  const issuerDesk = await creditLetterDesk(pool(), issuer)
  const funderDesk = await creditLetterDesk(pool(), first)
  assert.equal(issuerDesk?.isArgentier, true)
  assert.equal(issuerDesk?.letters[0]?.canIssue, false)
  assert.equal(funderDesk?.letters[0]?.ownPart, 3)
  assert.equal(funderDesk?.letters[0]?.canConsent, true)
  assert.deepEqual((await creditLetterDesk(pool(), verifier))?.letters, [])
  assert.deepEqual(await balances(), [9, 5, 0])
  await action(issuer, firstDraft.id, 'révoquer')
})

test('Deux accords explicites et une provision disponible précèdent une émission atomique', async () => {
  const fields = proposal('Couverture commerce')
  await execute(issuer, fields)
  await assert.rejects(action(stranger, fields.id, 'consentir'), /indisponible/)
  await action(first, fields.id, 'consentir')
  await action(first, fields.id, 'consentir')
  await action(first, fields.id, 'retirer-consentement')
  await action(second, fields.id, 'consentir')
  await assert.rejects(action(issuer, fields.id, 'émettre'), /Chaque financeur/)
  assert.deepEqual(await balances(), [9, 5, 0])
  await action(first, fields.id, 'consentir')
  await assert.rejects(action(stranger, fields.id, 'émettre'), /Seul l’Argentier/)
  await Promise.all([action(issuer, fields.id, 'émettre'), action(issuer, fields.id, 'émettre')])
  assert.deepEqual(await balances(), [6, 3, 0])
  assert.equal(await reserve(fields.id), 5)
  const token = await tokenOf(fields.id)
  assert.equal((await creditLetterDesk(pool(), beneficiary))?.letters[0]?.token, token)
  assert.equal((await creditLetterDesk(pool(), first))?.letters[0]?.token, null)
  const counts = await writingCounts()
  assert.equal(await verifyCreditLetter(pool(), stranger, token), null)
  assert.equal(await verifyCreditLetter(pool(), beneficiary, token), null)
  assert.equal(await verifyCreditLetter(pool(), verifier, token + '?montant=4'), null)
  assert.equal(await verifyCreditLetter(pool(), verifier, token), true)
  assert.equal(await verifyCreditLetter(pool(), verifier, token), true)
  assert.deepEqual(await writingCounts(), counts)
  assert.deepEqual(await balances(), [6, 3, 0])
  await assert.rejects(action(stranger, fields.id, 'révoquer'), /indisponible/)
  await pool().query("UPDATE people SET profession='INTENDANT' WHERE id=$1", [issuer.person])
  await Promise.all([action(issuer, fields.id, 'révoquer'), action(issuer, fields.id, 'révoquer')])
  await pool().query("UPDATE people SET profession='BANQUIER_COURTIER' WHERE id=$1", [issuer.person])
  assert.equal(await verifyCreditLetter(pool(), verifier, token), null)
  assert.equal(await reserve(fields.id), 0)
  assert.deepEqual(await balances(), [9, 5, 0])
})

test('Une source insuffisante ne débite aucun des autres financeurs', async () => {
  const fields = proposal('Garantie sur progression', { part2: '6' })
  await execute(issuer, fields)
  await action(first, fields.id, 'consentir')
  await action(second, fields.id, 'consentir')
  await assert.rejects(action(issuer, fields.id, 'émettre'), /réserve convenue/)
  assert.equal(await reserve(fields.id), 0)
  assert.deepEqual(await balances(), [9, 5, 0])
  await action(issuer, fields.id, 'révoquer')
})

test('Le résultat fixe reste confidentiel, puis l’échéance restitue les crédits au cycle actif', async () => {
  const fields = proposal('Vérification d’une couverture partielle', { montant: '6' })
  await execute(issuer, fields)
  await action(first, fields.id, 'consentir')
  await action(second, fields.id, 'consentir')
  await action(issuer, fields.id, 'émettre')
  const token = await tokenOf(fields.id)
  assert.equal(await verifyCreditLetter(pool(), verifier, token), false)
  assert.equal(await verifyCreditLetter(pool(), stranger, token), null)
  await pool().query("UPDATE eco_cycles SET state='publié' WHERE number=1")
  assert.equal(await creditLetterDesk(pool(), issuer), null)
  assert.equal(await verifyCreditLetter(pool(), verifier, token), false)
  await pool().query("UPDATE individual_credit_letters SET valid_until=now()-interval '1 minute' WHERE id=$1", [fields.id])
  const before = await writingCounts()
  assert.equal(await verifyCreditLetter(pool(), verifier, token), null)
  assert.deepEqual(await writingCounts(), before)
  assert.equal(await transaction((db) => expireCreditLetters(db, 1)), 0)
  assert.equal(await reserve(fields.id), 5)
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(2,'ouvert')")
  assert.equal(await transaction((db) => expireCreditLetters(db, 2)), 1)
  assert.equal(await transaction((db) => expireCreditLetters(db, 2)), 0)
  assert.equal(await reserve(fields.id), 0)
  assert.deepEqual(await balances(), [9, 5, 0])
  const refund = await one(pool(), "SELECT cycle FROM eco_operations WHERE id=$1",
    ['lettre-crédit/' + fields.id + '/restituer'])
  assert.equal(refund?.cycle, 2)
})
