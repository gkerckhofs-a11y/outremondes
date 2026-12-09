import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { consume, login, passwordHash, register, session } from '../lib/auth'
import { snapshot } from '../lib/backup'
import { staffAction } from '../lib/community'
import { allowed, one, pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster } from './cluster'

test('Seule la Régie autorise une inscription et choisit les administrateurs', async () => {
  const cluster = await startCluster()
  const directory = await mkdtemp(join(tmpdir(), 'outreciel-inscriptions-'))
  Object.assign(process.env, {
    DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test', MAIL_MODE: 'file',
    OUTREMONDES_LOCAL_DIR: directory, OUTRECIEL_INSCRIPTIONS_AUTORISEES: '1',
  })
  const db = pool(), password = 'Mot de passe fictif suffisamment long'
  const form = { email: 'recrue@example.test', password, pseudonyme: 'Recrue', conditions: 'oui' }
  try {
    await migrate()
    const adminId = (await one(db, `INSERT INTO accounts(email,alias,hash,terms,verified)
      VALUES('admin@example.test','Régie',$1,'recette',true) RETURNING id`, [await passwordHash(password)]))!.id
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [adminId])
    const adminLogin = await login({ email: 'admin@example.test', password, suite: '/regie' })
    const admin = (await session(adminLogin.raw))!
    const staff = (choix: string, values: Record<string,string> = {}) =>
      transaction(client => staffAction(client, admin, { choix, motif: 'Recette fictive', ...values }))

    await assert.rejects(register(form), { code: 'inscription_sur_autorisation' })
    await assert.rejects(transaction(client => staffAction(client, { id: adminId, elevated: false },
      { choix: 'autoriser-inscription', email: form.email, motif: 'Recette fictive' })), { code: 'mandat_absent' })
    await staff('autoriser-inscription', { email: 'RECRUE@example.test' })
    assert.equal((await snapshot(db)).data.approved_registrations.length, 1)
    await staff('retirer-inscription', { email: form.email })
    await assert.rejects(register(form), { code: 'inscription_sur_autorisation' })
    await staff('autoriser-inscription', { email: form.email })
    await register(form)
    assert.equal((await snapshot(db)).data.approved_registrations.length, 0)
    const account = (await one(db, 'SELECT id FROM accounts WHERE email=$1', [form.email]))!.id
    await assert.rejects(staff('accorder-administration', { compte: account }), { code: 'compte' })
    const inbox = join(directory, 'courrier')
    const email = JSON.parse(await readFile(join(inbox, (await readdir(inbox))[0]), 'utf8'))
    assert.equal(email.to, form.email)
    const token = new URL(email.body.trim().split('\n').at(-1)).searchParams.get('jeton')
    assert.ok(token)
    await consume({ jeton: token }, 'verification')

    const first = await login({ email: form.email, password, suite: '/regie' })
    const actor = (await session(first.raw))!
    assert.equal(await allowed(db, actor, 'régie'), false)
    await assert.rejects(transaction(client => staffAction(client, actor,
      { choix: 'accorder-administration', compte: account, motif: 'Recette fictive' })), { code: 'mandat_absent' })
    await staff('accorder-administration', { compte: account })
    assert.equal(await session(first.raw), null)
    const second = await login({ email: form.email, password, suite: '/regie' })
    assert.equal(await allowed(db, (await session(second.raw))!, 'régie'), true)
    await staff('retirer-administration', { compte: account })
    assert.equal(await session(second.raw), null)
    assert.equal(await allowed(db, (await session((await login(form)).raw))!, 'régie'), false)
    await assert.rejects(staff('retirer-administration', { compte: adminId }), { code: 'compte' })
  } finally {
    await closeTestPool(db)
    await cluster.stop()
    await rm(directory, { recursive: true, force: true })
  }
})
