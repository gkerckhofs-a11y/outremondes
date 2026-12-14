import { chromium, expect, type BrowserContext } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { randomBytes } from 'node:crypto'
import sharp from 'sharp'
import { TOTP, Secret } from 'otpauth'
import { pool, one } from '../lib/db'
import { passwordHash } from '../lib/auth'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster, freePort } from '../tests/cluster'
import { a0, b1, amber, opal, firstArmy, landFixture, makeFixtureActor, publishStep, warrant, appoint, type FixtureActor } from '../tests/campagne-terrestre'

const cluster = await startCluster(), port = await freePort(), base = 'http://127.0.0.1:' + port
Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url, APP_URL: base, NEXT_TELEMETRY_DISABLED: '1', MAIL_MODE: 'file' })
let server: ReturnType<typeof spawn> | undefined, browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const checks: string[] = []
function checked(label: string) { checks.push(label); console.log('✓ ' + label) }
try {
  await migrate()
  const f = await landFixture()
  await publishStep(f.staff, 1, 'ouvrir'); await warrant(f.staff, amber, 1); await warrant(f.staff, opal, 1); await appoint(f.lord, f.officer, f.deputy)
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], { stdio: 'ignore', env: process.env })
  await expect.poll(async () => { try { return (await fetch(base)).status } catch { return 0 } }, { timeout: 30000 }).toBe(200)
  if (process.argv.includes('--visite')) {
    const roles: [string, FixtureActor][] = [['capitaine', f.officer], ['ambre', f.lord], ['opale', f.other], ['regie', f.staff]]
    let staffSecret = ''
    console.log('Campagne éphémère des Verrières · ' + base + '/jeu/armees')
    console.log('Les comptes ci-dessous appartiennent uniquement à cette démonstration locale.')
    for (const [role, a] of roles) {
      const email = role + '@verrieres.example', pw = randomBytes(15).toString('base64url'), secret = a.elevated ? new Secret().base32 : null
      await pool().query('UPDATE accounts SET email=$2,hash=$3,otp_secret=$4 WHERE id=$1', [a.id, email, await passwordHash(pw), secret])
      console.log(email + '   ' + pw)
      if (secret) staffSecret = secret
    }
    const reader = createInterface({ input: process.stdin, output: process.stdout })
    const showCode = () => console.log('Code temporaire de la régie · ' + new TOTP({ secret: staffSecret }).generate())
    showCode()
    console.log('Entrée renouvelle le code de régie. Ctrl+C ferme la campagne et efface les données d’essai.')
    reader.on('line', showCode)
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM'), once(reader, 'close')])
    reader.close()
  } else {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--disable-dev-shm-usage'] })
    async function visit(a: FixtureActor, width: number): Promise<BrowserContext> {
      const pw = randomBytes(24).toString('base64url'), secret = a.elevated ? new Secret().base32 : null
      await pool().query('UPDATE accounts SET hash=$1,otp_secret=$2 WHERE id=$3', [await passwordHash(pw), secret, a.id])
      const ctx = await browser!.newContext({ baseURL: base, viewport: { width, height: width === 390 ? 844 : 900 }, locale: 'fr-BE' })
      const login = await ctx.request.post('/action/connexion', { headers: { origin: base, accept: 'application/json' }, form: { email: a.id + '@example.test', password: pw, code: secret ? new TOTP({ secret }).generate() : '' } })
      expect((await login.json()).ok).toBe(true)
      return ctx
    }
    const screen = process.env.OUTRECIEL_CAPTURES
    const adm = await visit(f.staff, 1440), officer = await visit(f.officer, 390), rival = await visit(f.other, 390), member = await visit(f.member, 390)
    const p = await officer.newPage(), r = await rival.newPage(), s = await adm.newPage(), ordinary = await member.newPage()
    await p.goto('/jeu/ma-maison')
    await p.locator('.palace-navigation-2 details:not([open]) > summary').click()
    await p.getByRole('navigation',{name:'Dans ma Maison'}).getByRole('link',{name:'Salle de guerre',exact:true}).click()
    await expect(p.getByRole('heading', { name: 'Table de guerre',exact:true })).toBeVisible()
    await p.locator('.palace-navigation-3 details:not([open]) > summary').click()
    await p.getByRole('navigation',{name:'Salle de guerre',exact:true}).getByRole('link',{name:'Ordres du cycle',exact:true}).click()
    await expect(p.getByRole('heading', { name: 'Ordres du cycle' })).toBeVisible()
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    checked('Accès depuis le tableau de Maison sur téléphone de 390 px')
    await p.getByLabel('Ordre du groupe').selectOption('attaquer')
    await p.getByLabel('Fief visé').selectOption(b1)
    await expect(p.getByRole('status').filter({ hasText: 'mobilisation' })).toContainText('occupation effective')
    await p.getByRole('button', { name: 'Sceller mon ordre' }).click()
    await expect(p.getByText('Ordre scellé · attaquer · version 1 · Cendre')).toBeVisible()
    checked('Coût d’occupation présenté et ordre scellé par un officier')
    if (screen) {
      await mkdir(screen, { recursive: true })
      await p.locator('#armees').scrollIntoViewIfNeeded()
      await p.evaluate(() => window.scrollTo(0, document.querySelector('#armees')!.getBoundingClientRect().top + scrollY - 12))
      await sharp(await p.screenshot({ animations: 'disabled' })).webp({ quality: 79 }).toFile(join(screen, 'ordre-mobile.webp'))
    }
    const stale = await officer.request.post('/action/guerre', {
      headers: { origin: base, accept: 'application/json' },
      form: { cycle: '1', operation: 'ordre', groupe: firstArmy(amber), ordre: 'tenir', depot: a0, version: '0', retour: '/jeu/armees' }
    })
    expect((await stale.json()).ok).toBe(false)
    await p.reload(); await expect(p.getByText(/Ordre scellé · attaquer · version 1/)).toBeVisible()
    checked('Un second envoi périmé conserve la version scellée')
    await r.goto('/jeu/armees'); await ordinary.goto('/jeu/armees')
    await expect(r.getByText(/Ordre scellé · attaquer/)).toHaveCount(0)
    await expect(ordinary.getByLabel('Ordre du groupe')).toHaveCount(0)
    expect(await r.content()).not.toContain(firstArmy(amber))
    checked('Ordre secret absent du HTML adverse et du formulaire d’un membre sans mandat')
    const outsider = await visit(await makeFixtureActor('sereim', 'Visiteuse'), 390)
    expect((await outsider.request.get('/jeu/armees')).status()).toBe(404)
    expect((await officer.request.get('/regie/guerres')).status()).toBe(404)
    checked('Carte réservée aux participants et régie réservée au greffe')
    await s.goto('/regie/guerres'); await s.getByRole('link', { name: 'Cycles, simulation et publication' }).click()
    await s.getByRole('button', { name: 'Geler le cycle 1' }).click()
    await s.getByRole('link', { name: 'Simuler la clôture du cycle 1' }).click()
    await expect(s.getByText(/1 combat/)).toBeVisible()
    expect((await one(pool(), 'SELECT controller FROM fiefs WHERE id=$1', [b1]))!.controller).toBe(opal)
    checked('Simulation de régie à blanc sur ordinateur de 1 440 px')
    await s.getByRole('button', { name: 'Publier le bilan du cycle 1' }).click()
    await p.goto('/jeu/armees#rapports')
    await p.getByText('Cycle 1 · Calcédoine · attaquer').click()
    await expect(p.getByText(/Assaut · victoire/)).toBeVisible()
    await expect(p.getByText(/Force 1 contre 0/)).toHaveCount(0)
    await expect(p.getByText(/Position finale · Cendre/)).toBeVisible()
    expect((await one(pool(), 'SELECT holder FROM fiefs WHERE id=$1', [b1]))!.holder).toBe(opal)
    checked('Rapport du capitaine et prise de Cendre sans transfert de titre')
    await r.reload(); await expect(r.getByText('Cycle 1 · Calcédoine · attaquer')).toHaveCount(0)
    await expect(p.getByLabel('Ordre du groupe')).toHaveCount(0)
    checked('Rapports privés et commandes fermées après la publication')
    if (screen) {
      await p.setViewportSize({ width: 1440, height: 900 }); await p.locator('#rapports').scrollIntoViewIfNeeded()
      await sharp(await p.locator('#rapports').screenshot({ animations: 'disabled' })).webp({ quality: 82 }).toFile(join(screen, 'rapport-maison.webp'))
    }
    console.log(checks.length + ' parcours et contrôles vérifiés.')
  }
} finally {
  await browser?.close()
  if (server && server.exitCode === null) { const exited = new Promise(r => server!.once('exit', r)); server.kill('SIGTERM'); await Promise.race([exited, wait(3000)]) }
  await closeTestPool(pool()); await cluster.stop()
}
