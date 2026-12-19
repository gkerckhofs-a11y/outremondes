import { chromium, expect, type Page } from '@playwright/test'
import { createInterface } from 'node:readline'
import { randomUUID, randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { Secret, TOTP } from 'otpauth'
import { pilotAction } from '../lib/pilot-observation'
import { pool, transaction } from '../lib/db'
import { passwordHash } from '../lib/auth'
import { migrate } from '../lib/setup'
import { landFixture, freeze, publishStep, type FixtureActor } from '../tests/campagne-terrestre'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'
const cluster = await startCluster(),
  port = await freePort(),
  base = 'http://127.0.0.1:' + port
Object.assign(process.env, {
  CAMPAIGN_KIND: 'test',
  DATABASE_URL: cluster.url,
  APP_URL: base,
  NEXT_TELEMETRY_DISABLED: '1',
  MAIL_MODE: 'file',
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
async function credentials(a: FixtureActor) {
  const password = randomBytes(18).toString('base64url'),
    seed = a.elevated ? new Secret().base32 : null
  await pool().query('UPDATE accounts SET hash=$2,otp_secret=$3 WHERE id=$1', [
    a.id,
    await passwordHash(password),
    seed,
  ])
  return { password, seed, email: a.id + '@example.test' }
}
async function login(a: FixtureActor, width = 390): Promise<Page> {
  const { password, seed, email } = await credentials(a)
  const ctx = await browser!.newContext({
    baseURL: base,
    viewport: { width, height: 844 },
    locale: 'fr-BE',
  })
  const r = await ctx.request.post('/action/connexion', {
    headers: { origin: base, accept: 'application/json' },
    form: {
      email,
      password,
      code: seed ? new TOTP({ secret: seed }).generate() : '',
    },
  })
  expect((await r.json()).ok).toBe(true)
  return ctx.newPage()
}
try {
  await migrate()
  const f = await landFixture()
  await pool().query(
    "INSERT INTO houses(id,name,state,mode) VALUES('essai-jaspe','Maison de Jaspe','reconnu','Conservation')"
  )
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
  if (process.argv.includes('--visite')) {
    const id = randomUUID()
    await transaction((db) =>
      pilotAction(db, f.staff, {
        id,
        operation: 'préparer',
        premier: '1',
        maisons: 'essai-ambre,essai-opale,essai-jaspe',
      })
    )
    for (const n of [1, 2]) {
      await publishStep(f.staff, n, 'ouvrir')
      await freeze(f.staff, n)
      await publishStep(f.staff, n, 'publier')
    }
    const access = await credentials(f.staff)
    console.log('Suivi privé des trois Maisons · ' + base + '/regie/pilote?suivi=' + id)
    console.log(
      'Compte fictif · ' +
        access.email +
        ' · Mot de passe temporaire · ' +
        access.password +
        ' · Clé TOTP éphémère · ' +
        access.seed
    )
    const input = createInterface({ input: process.stdin, output: process.stdout })
    console.log('Ctrl-C ferme la démonstration et sa base temporaire.')
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM'), once(input, 'close')])
    input.close()
  } else {
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      headless: true,
      args: ['--no-sandbox'],
    })

    const regie = await login(f.staff, 390),
      member = await login(f.member, 1080)
    await regie.goto('/regie')
    await regie.getByRole('link',{name:'Santé de la campagne',exact:true}).click()
    await expect(regie.locator('#sante-campagne')).toContainText('Vie de la campagne')
    expect((await member.goto('/regie/inscrits'))?.status()).toBe(404)
    await regie.goto('/regie')
    const cycleTracking = regie.getByRole('link', { name: 'Suivi des cycles', exact: true })
    await expect(cycleTracking).toHaveAttribute('href','/regie/pilote')
    await cycleTracking.click()
    await expect(regie.getByRole('heading', { name: 'Suivi du pilote' })).toBeVisible()
    for (const house of ['Maison d’Ambre', 'Maison d’Opale', 'Maison de Jaspe'])
      await regie.getByRole('checkbox', { name: house }).check()
    await regie.getByRole('button', { name: 'Préparer le suivi' }).click()
    await expect(regie.getByText('Clôtures publiées · 0 sur 4.')).toBeVisible()
    const suivi = new URL(regie.url()).searchParams.get('suivi')!
    const csv = '/api/pilote/' + suivi
    expect((await member.goto('/regie/pilote'))?.status()).toBe(404)
    expect((await member.request.get(csv)).status()).toBe(404)
    expect((await fetch(base + csv)).status).toBe(404)
    console.log('✓ Préparation depuis la régie, suivi et export réservés au mandat')
    for (let n = 1; n <= 4; n++) {
      await publishStep(f.staff, n, 'ouvrir')
      if (n === 1) {
        await regie.reload()
        await expect(regie.getByRole('heading', { name: 'Ouverture du cycle 1' })).toBeVisible()
        await expect(regie.getByText('Retour de terrain', { exact: true })).toHaveCount(0)
      }
      await freeze(f.staff, n)
      await publishStep(f.staff, n, 'publier')
    }
    await regie.reload()
    await expect(regie.getByText('Clôtures publiées · 4 sur 4.')).toBeVisible()
    await regie.getByRole('link', { name: 'Cycle 1 · clos' }).click()
    await regie.getByText('Saisir le bilan', { exact: true }).click()
    await regie.getByLabel('Temps de régie en minutes', { exact: false }).fill('30')
    await regie
      .getByLabel('Accueils, départs', { exact: false })
      .fill('Une Maison attend encore son premier fief.')
    await regie.getByLabel('Suite proposée').selectOption('corriger')
    await regie.getByRole('button', { name: 'Enregistrer le bilan' }).click()
    await expect(regie.getByText(/Participation déclarée · non relevée/)).toContainText('30 min')
    await regie.locator('summary').filter({hasText:'Maison de Jaspe'}).click()
    await expect(regie.getByText('La Maison ne détient aucun titre foncier.')).toBeVisible()
    expect(await regie.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true
    )
    await capture(regie, 'suivi-mobile')
    console.log('✓ Quatre clôtures, lecture sur téléphone et temps humain distinct des relevés')
    await regie.setViewportSize({ width: 1280, height: 900 })
    await regie.getByRole('link', { name: 'Cycle 4 · clos' }).click()
    await expect(regie.getByRole('heading', { name: 'Clôture du cycle 4' })).toBeVisible()
    await capture(regie, 'bilan-quatre-cycles')
    const response = await regie.request.get(csv)
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toContain('no-store')
    const content = await response.text()
    expect(content.trimEnd().split('\r\n')).toHaveLength(25)
    expect(content).toContain('maison_sans_titre_foncier')
    expect(content).not.toContain('premier fief.')
    expect(content).not.toContain('@example.test')
    console.log('✓ Lecture sur ordinateur et téléchargement de 24 relevés sans notes privées')
  }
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
