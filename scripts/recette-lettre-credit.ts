import { randomBytes, randomUUID } from 'node:crypto'
import { expect, type Browser } from '@playwright/test'
import { passwordHash } from '../lib/auth'
import { one, pool, transaction } from '../lib/db'
import { latestCycle } from '../lib/economy-ledger'
import { creditLetterAction } from '../lib/individual-credit'
import { makeFixtureActor } from '../tests/campagne-terrestre'

export async function testCreditVerification(browser: Browser, base: string) {
  const issuer = await makeFixtureActor('valdrenn', 'Argentier de recette', ['COMPTES', 'CONTRATS', 'NEGOCE'])
  const beneficiary = await makeFixtureActor('valdrenn', 'Bénéficiaire de recette')
  const verifier = await makeFixtureActor('valdrenn', 'Vérificatrice de recette')
  const lender = await makeFixtureActor('valdrenn', 'Financeur de recette')
  const db = pool()
  const current = await latestCycle(db)
  expect(current?.trading).toBe(true)
  const cycle = String(current!.number)
  const id = randomUUID()
  const reference = 'Commande confidentielle de Sélas'
  const expires = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Brussels',
  }).format(new Date(Date.now() + 24 * 60 * 60 * 1000)).replace(' ', 'T')
  const token = await transaction(async tx => {
    await tx.query("UPDATE people SET profession='BANQUIER_COURTIER' WHERE id=$1", [issuer.person])
    await tx.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES($1,'lettres','{}')", [cycle])
    await tx.query(`INSERT INTO grants(kind,beneficiary,goods,source)
      VALUES('personnage',$1,'{"crédits":3}','Recette de la lettre de crédit')`, [lender.person])
    await creditLetterAction(tx, issuer, {
      id, cycle, operation: 'proposer', référence: reference, montant: '2', échéance: expires,
      bénéficiaire: beneficiary.person, vérificateur: verifier.person,
      financeur1: lender.person, part1: '3', conditions: 'Garantie convenue pour cette commande fictive.',
    })
    await creditLetterAction(tx, lender, { id, cycle, operation: 'consentir' })
    await creditLetterAction(tx, issuer, { id, cycle, operation: 'émettre' })
    return (await one<{ token: string }>(tx, 'SELECT token FROM individual_credit_letters WHERE id=$1', [id]))!.token
  })
  const named = async (account: string) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 390, height: 844 } })
    const password = randomBytes(18).toString('base64url')
    await db.query('UPDATE accounts SET hash=$2 WHERE id=$1', [account, await passwordHash(password)])
    const res = await ctx.request.post('/action/connexion', {
      headers: { origin: base, accept: 'application/json' },
      form: { email: account + '@example.test', password },
    })
    expect((await res.json()).ok).toBe(true)
    return ctx
  }
  const checking = await named(verifier.id), other = await named(issuer.id)
  try {
    const path = '/jeu/lettre-credit/' + token
    const page = await checking.newPage()
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    await expect(page.getByRole('heading', { name: 'Vérification d’une lettre de crédit' })).toBeVisible()
    await expect(page.getByText('Cette lettre couvre l’opération enregistrée.')).toBeVisible()
    await expect(page.locator('main')).not.toContainText(reference)
    await expect(page.locator('main')).not.toContainText('Financeur de recette')
    expect((await other.request.get(path)).status()).toBe(404)
  } finally {
    await Promise.all([checking.close(), other.close()])
  }
}
