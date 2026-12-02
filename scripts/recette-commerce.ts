import { chromium, expect, type Page } from '@playwright/test'
import { randomBytes, randomUUID, createHmac } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { Secret, TOTP } from 'otpauth'
import { pool, one } from '../lib/db'
import { passwordHash } from '../lib/auth'
import { migrate } from '../lib/setup'
import { amber, landFixture, freeze, publishStep, type FixtureActor } from '../tests/campagne-terrestre'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'
const cluster = await startCluster(),
  port = await freePort(),
  base = 'http://127.0.0.1:' + port,
  secret = randomBytes(32).toString('hex')
Object.assign(process.env, {
  CAMPAIGN_KIND: 'test',
  DATABASE_URL: cluster.url,
  APP_URL: base,
  NEXT_TELEMETRY_DISABLED: '1',
  MAIL_MODE: 'file',
  PASS_TEST_WEBHOOK_SECRET: secret,
})
let server: ReturnType<typeof spawn> | undefined,
  browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
async function capture(page: Page, name: string) {
  const dir = process.env.OUTRECIEL_CAPTURES
  if (!dir) return
  await mkdir(dir, { recursive: true })
  await sharp(await page.screenshot({ fullPage: true, animations: 'disabled' }))
    .resize({ width: 850, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toFile(join(dir, name + '.webp'))
}
async function login(a: FixtureActor, width = 390): Promise<Page> {
  const password = randomBytes(18).toString('base64url'),
    seed = a.elevated ? new Secret().base32 : null
  await pool().query('UPDATE accounts SET hash=$2,otp_secret=$3 WHERE id=$1', [
    a.id,
    await passwordHash(password),
    seed,
  ])
  const ctx = await browser!.newContext({
    baseURL: base,
    viewport: { width, height: 844 },
    locale: 'fr-BE',
  })
  const r = await ctx.request.post('/action/connexion', {
    headers: { origin: base, accept: 'application/json' },
    form: {
      email: a.id + '@example.test',
      password,
      code: seed ? new TOTP({ secret: seed }).generate() : '',
    },
  })
  expect((await r.json()).ok).toBe(true)
  return ctx.newPage()
}
try {
  await migrate()
  const f = await landFixture(),
    fin = { ...f.other, elevated: true }
  await pool().query("INSERT INTO mandates(account,role) VALUES($1,'finance')", [fin.id])
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)],
    { stdio: 'ignore', env: process.env }
  )
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(base)).status
        } catch {
          return 0
        }
      },
      { timeout: 45000 }
    )
    .toBe(200)
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    headless: true,
    args: ['--no-sandbox'],
  })
  const publicPage = await browser.newPage({ baseURL: base, viewport: { width: 390, height: 844 } })
  await publicPage.goto('/offres')
  await expect(publicPage.getByRole('link', { name: 'Créer mon compte gratuit' })).toHaveAttribute(
    'href',
    '/inscription'
  )
  await expect(publicPage.getByText(/Aucune billetterie officielle/)).toBeVisible()
  expect(
    await publicPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ).toBe(true)
  await capture(publicPage, 'offres-mobile')
  console.log('✓ Offres publiques, inscription gratuite et lecture sur mobile')
  const finance = await login(fin, 1200),
    lord = await login(f.lord, 1080),
    payer = await login(f.member),
    peer = await login(f.officer)
  await finance.goto('/compte')
  await finance.getByRole('link', { name: 'Administration des offres' }).click()
  await finance
    .getByRole('button', { name: 'Ouvrir les simulations' })
    .locator('xpath=ancestor::form')
    .getByLabel('Motif de l’opération')
    .fill('Ouverture du pilote des Verrières')
  await finance.getByRole('button', { name: 'Ouvrir les simulations' }).click()
  await expect(finance.getByText(/Ouvertes\. 0/)).toBeVisible()
  await publishStep(f.staff, 1, 'ouvrir')
  await lord.goto('/jeu/politique?vue=conseil')
  await lord.getByRole('link', { name: 'Délibérer sur le mode de la Maison' }).click()
  await lord.getByLabel('Mode proposé').selectOption('Expansion')
  await lord.getByRole('button', { name: 'Ouvrir le vote de trois jours' }).click()
  await lord.getByRole('button', { name: 'pour', exact: true }).click()
  await capture(lord, 'vote-du-conseil')
  await payer.goto('/jeu/pass')
  await payer.getByRole('button', { name: 'abstention', exact: true }).click()
  // Only the isolated fixture clock is accelerated. User-facing paths use server dates.
  await pool().query("UPDATE pass_decisions SET closes=now()-interval '1 second'")
  await pool().query(
    "UPDATE eco_cycles SET ends=date_trunc('second',now())+interval '12 seconds' WHERE number=1"
  )
  await payer.reload()
  await expect(payer.getByText(/Expansion · adopté/)).toBeVisible()
  await payer.getByRole('checkbox').check()
  await payer.getByRole('button', { name: 'Simuler ma souscription' }).click()
  await expect(payer.getByRole('heading', { name: 'Mes achats privés' })).toBeVisible()
  await expect(payer.getByRole('heading', { name: /en attente/ })).toBeVisible()
  console.log('✓ Conseil, vote, consentement et retour de souscription sans activation')
  const o = (await one(pool(), 'SELECT * FROM pass_orders'))!,
    reference = randomUUID()
  const event = JSON.stringify({
      event: reference,
      order: o.id,
      house: amber,
      kind: 'confirmation',
      serial: 1,
      installment: 1,
      currency: 'EUR',
      cents: 900,
    }),
    stamp = String(Math.floor(Date.now() / 1000))
  const push = (sig: string) =>
    fetch(base + '/api/commerce/essai', {
      method: 'POST',
      headers: { 'x-essai-date': stamp, 'x-essai-signature': sig },
      body: event,
    })
  expect((await push('')).status).toBe(401)
  const signature = createHmac('sha256', secret)
    .update(stamp + '.' + event)
    .digest('hex')
  for (let i = 0; i < 2; i++) expect((await (await push(signature)).json()).result).toBe('rapproché')
  await peer.goto('/compte/achats')
  await expect(peer.getByText('Aucune souscription à votre nom.')).toBeVisible()
  expect((await peer.goto('/regie/commerce'))?.status()).toBe(404)
  await payer.reload()
  await expect(payer.getByRole('heading', { name: /actif/ })).toBeVisible()
  await expect(payer.getByText(/Échéance 1/)).toBeVisible()
  console.log('✓ Confirmation signée et rejouée, espace du payeur et confidentialité')
  await wait(Math.max(0, o.anchor.getTime() - Date.now() + 80))
  await freeze(f.staff, 1)
  await publishStep(f.staff, 1, 'publier')
  await publishStep(f.staff, 2, 'ouvrir')
  await peer.goto('/jeu/pass')
  await expect(peer.getByText(/Mode du cycle en cours/)).toContainText('Expansion')
  await payer.getByRole('button', { name: 'Arrêter le renouvellement' }).click()
  await expect(payer.getByRole('heading', { name: /arrêté/ })).toBeVisible()
  await peer.reload()
  await expect(peer.getByText(/Mode du cycle en cours/)).toContainText('Expansion')
  await payer.getByLabel('Objet', { exact: true }).fill('Vérifier ma période')
  await payer.getByLabel('Votre demande').fill('À quelle date se termine la période de ma Maison ?')
  await payer.getByRole('button', { name: 'Envoyer ma demande' }).click()
  await expect(payer.getByRole('heading', { name: 'Vérifier ma période' })).toBeVisible()
  console.log('✓ Expansion au cycle annoncé, résiliation sans perte du cycle et assistance privée')
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit')
    server.kill('SIGTERM')
    await Promise.race([exited, wait(3000)])
  }
  await closeTestPool(pool())
  await cluster.stop()
}
