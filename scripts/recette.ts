import sharp from 'sharp'
import { chromium, expect, request, type APIRequestContext, type Page } from '@playwright/test'
import { verifierFresque } from './recette-publication'
import { ouvrirAtlasClassique, verifierCarteStellaire } from './recette-observatoire'
import { testIllustratedRevision } from './recette-wiki-illustre'
import { testCreditVerification } from './recette-lettre-credit'
import { testPossessions } from './recette-possessions'
import { spawn } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { TOTP } from 'otpauth'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'
import { migrate, seed } from '../lib/setup'
import { pool } from '../lib/db'
import { catalogue,books } from '../lib/catalogue'
import { fencingSchools,fencingArt } from '../lib/escrime-catalogue'
import { welcomeRecords } from '../lib/welcome-catalogue'
import { setTimeout as wait } from 'node:timers/promises'

import { tmpdir } from 'node:os'
import { join } from 'node:path'
const local = await mkdtemp(join(tmpdir(), 'outremondes-recette-'))
process.env.OUTREMONDES_LOCAL_DIR = local
const cluster = await startCluster(),
  port = await freePort(),
  base = 'http://127.0.0.1:' + port
Object.assign(process.env, {
  DATABASE_URL: cluster.url,
  CAMPAIGN_KIND: 'test',
  APP_URL: base,
  MAIL_MODE: 'file',
  NEXT_TELEMETRY_DISABLED: '1',
})
const dir = '.local/recette'
await mkdir(dir, { recursive: true })
type Account = { email: string; password: string; otp?: string }
type Result = {
  ok: boolean
  destination: string
  invitation?: string
  code?: string
  message?: string
}
// Les pages de registre et les salons partagent un bandeau compact.
async function assertCompactHeading(page: Page, title: string, illustrated = false) {
  const head=page.locator('main.wrap.page > .page-head-compact')
  await expect(head).toHaveCount(1)
  await expect(head.getByRole('heading',{level:1})).toHaveText(title)
  await page.evaluate(()=>document.fonts.ready)
  const metrics=await head.evaluate(el=>{
    const css=getComputedStyle(el),r=el.getBoundingClientRect()
    const text=[...el.querySelectorAll('.page-heading h1,.page-heading .eyebrow,.page-heading .intro')]
    const art=el.querySelector('.salon-art'),a=art?.getBoundingClientRect()
    const heading=el.querySelector('.page-heading')!.getBoundingClientRect()
    return {height:r.height,background:css.backgroundColor,colors:text.map(n=>getComputedStyle(n).color),viewport:innerWidth,minHeight:css.minHeight,
      artVisible:!!a&&a.width>0&&a.height>0,
      separated:!a||!a.width||heading.right<=a.left+1,
      contained:r.left>=-1&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1}
  })
  const luminance=(value:string)=>{
    const rgb=value.match(/[\d.]+/g)?.slice(0,3).map(Number)
    if(!rgb||rgb.length!==3)throw Error('Couleur RGB attendue : '+value)
    const lin=rgb.map(v=>{const x=v/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4})
    return .2126*lin[0]+.7152*lin[1]+.0722*lin[2]
  }
  const bg=luminance(metrics.background)
  const ratio=Math.min(...metrics.colors.map(color=>{const fg=luminance(color);return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)}))
  expect(metrics.minHeight).toBe('0px')
  expect(metrics.height).toBeLessThanOrEqual(metrics.viewport<=700?200:150)
  expect(ratio).toBeGreaterThanOrEqual(4.5)
  expect(metrics.contained).toBe(true)
  expect(metrics.separated).toBe(true)
  expect(metrics.artVisible).toBe(illustrated&&metrics.viewport>700)
  if (process.env.OUTRECIEL_CAPTURES) await head.screenshot({path:process.env.OUTRECIEL_CAPTURES+'/bandeau-'+title+'-'+metrics.viewport+'.png'})
}

async function capture(page: Page, slug: string) {
  const dir = process.env.OUTRECIEL_CAPTURES
  if (!dir) return
  await mkdir(dir, { recursive: true })
  const original = page.viewportSize()
  for (const [device, width, height] of [
    ['ordinateur', 1440, 900],
    ['mobile', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.images]
          .filter((i) => i.loading !== 'lazy')
          .map((i) => i.decode().catch(() => {})),
      )
    })
    expect(
      await page.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth),
      slug + ' ' + device,
    ).toBe(true)
    await sharp(await page.screenshot({ animations: 'disabled' }))
      .webp({ quality: 79 })
      .toFile(join(dir, slug + '-' + device + '.webp'))
  }
  if (original) await page.setViewportSize(original)
}
const results: string[] = []
const success = (text: string) => {
  results.push(text)
  console.log('✓ ' + text)
}
const headers = { origin: base, accept: 'application/json' }
async function action(
  ctx: APIRequestContext,
  name: string,
  form: Record<string, string> = {},
  valid = true,
) {
  const r = await ctx.post(base + '/action/' + encodeURIComponent(name), {
    headers,
    form,
  })
  const out = (await r.json()) as Result
  if (valid) expect(out.ok, `Action ${name}. ${out.message || ''}`).toBe(true)
  else expect(out.ok, `Refus attendu pour ${name}`).toBe(false)
  return out
}
const contexts: APIRequestContext[] = []
async function apiLogin(acc: Account) {
  const ctx = await request.newContext()
  contexts.push(ctx)
  await action(ctx, 'connexion', {
    email: acc.email,
    password: acc.password,
    code: acc.otp ? new TOTP({ secret: acc.otp }).generate() : '',
  })
  return ctx
}
async function mailbox(email: string) {
  for (const name of (await readdir(join(local, 'courrier'))).sort().reverse()) {
    const m = JSON.parse(await readFile(join(local, 'courrier', name), 'utf8'))
    if (m.to === email) return m.body as string
  }
  throw Error('Message de test absent')
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
let server: ReturnType<typeof spawn> | undefined
async function startTestServer() {
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)],
    { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let logs = ''
  server.stderr?.on('data', (d) => (logs += d))
  server.stdout?.on('data', (d) => (logs += d))
  let ready = false
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) {
        ready = true
        break
      }
    } catch {}
    await wait(200)
  }
  if (!ready) throw Error('Démarrage du serveur : ' + logs)
}

async function stopTestServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const stopped = new Promise<void>(resolve => server!.once('exit', () => resolve()))
  server.kill('SIGTERM')
  const graceful = await Promise.race([stopped.then(() => true), wait(3500).then(() => false)])
  if (!graceful) {
    server.kill('SIGKILL')
    await stopped
  }
}
try {
  await migrate()
  await seed()
  const files = (await readdir(local)).filter((x) => x.startsWith('comptes-test-')).sort()
  const accounts: Account[] = JSON.parse(await readFile(join(local, files.at(-1)!), 'utf8'))
  const find = (name: string) => accounts.find((a) => a.email === name + '@outremondes.test')!
  await startTestServer()
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 960 },
  })
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 1,
    hasTouch: true,
  })
  const p = await desktop.newPage(),
    m = await mobile.newPage()
  p.setDefaultTimeout(8000)
  m.setDefaultTimeout(8000)
  const errors: string[] = []
  for (const page of [p, m])
    page.on('pageerror', (e) => errors.push(new URL(page.url()).pathname + ' · ' + e.message))
  await p.goto(base)
  await expect(p.getByRole('heading', { name: 'Les Complaintes d’Outreciel' })).toBeVisible()
  expect(await p.locator('.house-row .house-cell').count()).toBe(6)
  await p.screenshot({ path: dir + '/portail-ordinateur.png', fullPage: true })
  await m.goto(base)
  await expect(m.locator('.mast a[href="/inscription"]')).toBeVisible()
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  await m.screenshot({ path: dir + '/portail-mobile.png', fullPage: true })
  await p.keyboard.press('Tab')
  await expect(p.getByText('Aller au contenu')).toBeFocused()
  const reader=await apiLogin(find('solo'))
  const readerState=await reader.storageState()
  await desktop.addCookies(readerState.cookies)
  await mobile.addCookies(readerState.cookies)
  await reader.dispose()
  await verifierFresque(p, base)
  await verifierFresque(m, base)
  await p.goto(base + '/regles')
  await expect(p.locator('.world-volumes .volume-title[href^="/regles/regles-"]')).toHaveCount(7)
  await p.goto(base + '/regles/regles-i')
  await expect(p.getByRole('heading', { level: 1, name: /Débuter/ })).toBeVisible()
  for (const page of [p, m]) {
    await page.goto(base + '/bibliotheque/wiki')
    await expect(page.locator('.wiki-table tbody tr')).toHaveCount(catalogue.skills.length)
    await page.getByRole('searchbox').fill('heraldique')
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click()
    await expect(page.locator('.wiki-table tbody tr')).toHaveCount(1)
    await page.getByRole('link', { name: 'Blasons et lignages commentés' }).click()
    await expect(page.getByRole('heading', { name: 'Notices publiées' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Se connecter pour contribuer' })).toHaveCount(0)
    expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBe(true)
  }
  await p.goto(base + '/bibliotheque/wiki/protocole')
  await p.getByRole('link', {name:'Un couvert chez les Valdrenn'}).click()
  await expect(p.getByRole('link', {name:'Encyclopédie · Usages de cour et préséances'})).toBeVisible()
  await expect(p.getByRole('link', {name:'Proposer une révision du passage'})).toHaveCount(0)
  success('Wiki accessible sur ordinateur et mobile, recherche par compétence, rubrique et droits publics')
  await p.goto(base + '/bibliotheque/monde-8')
  expect(await p.locator('main').innerText()).not.toMatch(/Seconde partie|archives scellées/i)
  const rail = p.getByRole('navigation', { name: 'Sommaire' })
  const railBox = await rail.boundingBox(),
    textBox = await p.locator('article.book').boundingBox()
  expect(railBox!.x).toBeGreaterThanOrEqual(textBox!.x + textBox!.width)
  const firstChapter = rail.locator('a[href^="#p"]').first()
  const anchor = (await firstChapter.getAttribute('href'))!
  await firstChapter.click()
  expect(new URL(p.url()).hash).toBe(anchor)
  await m.goto(base + '/bibliotheque/monde-8')
  await expect(m.locator('details.index-mobile')).not.toHaveAttribute('open', '')
  await m.getByText('Sommaire', { exact: true }).filter({ visible: true }).click()
  await expect(m.getByRole('navigation', { name: 'Sommaire' })).toBeVisible()
  await m.goto(base + '/bibliotheque')
  await expect(m.locator('.library-hero img')).toBeVisible()
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  success('Bibliothèque illustrée, sommaire à droite sur ordinateur et dépliable sur mobile')
  for (const page of [p, m]) {
    await page.goto(base + '/bibliotheque')
    await page.getByRole('searchbox', { name: 'Rechercher dans la bibliothèque' }).fill('quorum')
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('quorum')
    const hit = page.locator('.library-section').filter({ has: page.getByRole('heading', { name: 'Guides des règles' }) }).getByRole('link').first()
    await hit.click()
    await expect(page).toHaveURL(/\/regles\/regles-[iv]+\/p\d+\?q=quorum/)
    await expect(page.locator('article.book')).toContainText(/quorum/i)
    await page.getByRole('link', { name: 'Résultats pour « quorum »' }).click()
    await expect(page.getByRole('searchbox')).toHaveValue('quorum')
    await page.getByRole('searchbox').fill('règle 103')
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click()
    await page.getByRole('link', { name: /^Règle 103 ·/ }).click()
    await expect(page).toHaveURL(/\/regles\/numeros\/103\?q=/)
    await page.getByRole('link', { name: /Résultats pour/ }).click()
    await page.getByRole('searchbox').fill('zzzzintrouvable')
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Aucun résultat')
    await expect(page.locator('.library-section')).toHaveCount(0)
    await page.getByRole('link', { name: 'Effacer la recherche' }).click()
    await expect(page.getByRole('searchbox')).toHaveValue('')
  }
  await m.goto(base + '/bibliotheque/monde-1')
  const menu = m.locator('.index-mobile')
  await menu.locator(':scope > summary').click()
  const target = menu.locator('a[href^="#p"]').nth(6)
  const fragment = (await target.getAttribute('href'))!
  await target.click()
  await expect(menu).not.toHaveAttribute('open', '')
  await expect(m.locator(fragment)).toBeFocused()
  await expect(menu.locator(':scope > summary')).toBeInViewport()
  await menu.locator(':scope > summary').click()
  await m.keyboard.press('Escape')
  await expect(menu).not.toHaveAttribute('open', '')
  await expect(menu.locator(':scope > summary')).toBeFocused()
  success('Bibliothèque : recherche dans les guides, retour aux résultats et sommaire mobile en cours de lecture')
  await m.goto(base + '/regles/regles-iii')
  await m.locator('.index-mobile > summary').click()
  const mobileShelf = m.locator('.index-mobile')
  await mobileShelf.getByText('Changer de livre et consulter les index').click()
  await mobileShelf.getByText('Fiches métiers', { exact: true }).click()
  await mobileShelf.getByRole('link', { name: 'Intendant', exact: true }).click()
  await expect(m.getByRole('heading', { name: 'Intendant', level: 1 })).toBeVisible()
  await expect(m.locator('.skill-cards').first().getByRole('heading')).toHaveText([
    'Gestion',
    'Comptes',
    'Contrats',
  ])
  await expect(m.locator('.skill-cards').nth(1).getByRole('heading')).toHaveText([
    'Négoce',
    'Logistique',
    'Héraldique',
  ])
  await m.locator('.skill-cards').getByRole('link', { name: 'Logistique' }).click()
  await expect(m.getByRole('heading', { name: 'Un exemple en jeu' })).toBeVisible()
  await expect(
    m
      .locator('article section')
      .filter({
        has: m.getByRole('heading', { name: /choisir en complément/ }),
      })
      .getByRole('link', { name: 'Intendant' }),
  ).toBeVisible()
  await m.locator('.index-mobile > summary').click()
  await m.locator('.index-mobile').getByText('Livres du Monde', { exact: true }).click()
  await m
    .locator('.index-mobile')
    .getByRole('link', { name: /Cérémonial des six Maisons/ })
    .click()
  await expect(m).toHaveURL(/bibliotheque\/monde-9$/)
  for (const n of [1, 36, 113]) {
    await p.goto(base + '/regles/numeros/' + n)
    await p.locator('.rule-pager a[rel=next]').click()
    await expect(p).toHaveURL(new RegExp('/regles/numeros/' + (n + 1) + '$'))
  }
  await expect(p.locator('.rule-pager a[rel=next]')).toHaveCount(0)
  await p.goto(base + '/atlas/reseau')
  await p.getByLabel('Porte de départ').selectOption('solance')
  await p.getByLabel('Porte d’arrivée').selectOption('kareth')
  await p.getByRole('button', { name: 'Tracer sur la carte' }).click()
  await expect(p.getByRole('heading', { name: '2 traversées au minimum' })).toBeVisible()
  await p.getByRole('radio', { name: 'Solance → Halys → Kareth' }).check()
  await expect(p.getByRole('radio', { name: 'Solance → Halys → Kareth' })).toBeChecked()
  await expect(p.locator('.system-branches details')).toHaveCount(9)
  await p.goto(base + '/atlas/systemes/orvane')
  await p.getByLabel('Rechercher un monde').fill('Amande-aux-Écumes')
  await p.locator('.local-chart a').first().click()
  await expect(p.getByRole('heading', { name: 'Medros', exact: true })).toBeVisible()
  await m.goto(base + '/bibliotheque/lignages?q=yselle')
  await m.getByRole('link', { name: 'Voir l’entourage de Yselle I Valdrenn' }).click()
  await expect(m.getByRole('heading', { name: 'Parents', exact: true })).toBeVisible()
  await m.locator('#entourage').getByRole('link', { name: 'Mira Valdrenn', exact: true }).click()
  await expect(m.getByRole('heading', { name: 'Enfants', exact: true })).toBeVisible()
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  success(
    'Lecture numérique continue, fiches métiers et compétences, changement de livre, ramifications des portes et navigation familiale',
  )
  await p.goto(base + '/regles')
  await p.getByRole('link', { name: 'Faire mes premiers pas' }).click()
  const opening = p.locator('.chapter-opening').first()
  await expect(opening).toContainText('Vous arrivez à la cour')
  await opening.getByRole('link', { name: 'Maison', exact: true }).click()
  await expect(p.getByRole('heading', { name: 'Maison', level: 1 })).toBeVisible()
  await p.getByRole('link', { name: 'Revenir au passage' }).click()
  await expect(p).toHaveURL(/regles-i\/p4#p4$/)
  await p.goto(base + '/regles/regles-ii/p4')
  const detail = p.locator('.rule-detail').first()
  await detail.locator('summary').click()
  const definitionInDetail = detail.locator('.lex-word').first()
  const returnTo = new URL((await definitionInDetail.getAttribute('href'))!, base).searchParams.get(
    'retour',
  )!
  await definitionInDetail.click()
  await p.getByRole('link', { name: 'Revenir au passage' }).click()
  await expect(p).toHaveURL(base + returnTo)
  await expect(p.locator(':target')).toBeVisible()
  await p.goto(base + '/regles/numeros/28')
  await expect(p.locator('#en-clair')).toContainText('Votre honneur mesure')
  await p.locator('#en-clair').getByRole('link', { name: 'prestige', exact: true }).click()
  await expect(p.getByRole('heading', { name: 'Prestige', level: 1 })).toBeVisible()
  await p.getByRole('link', { name: 'Revenir au passage' }).click()
  await expect(p).toHaveURL(/numeros\/28#en-clair$/)
  await m.goto(base + '/regles/lexique')
  await m.getByRole('searchbox').fill('erebium')
  await m.getByRole('button', { name: 'Rechercher' }).click()
  await m.locator('.gloss-index').getByRole('link', { name: 'Nacre', exact: true }).click()
  await expect(m.locator('article')).toContainText('Larmes des Anciens')
  await m.getByRole('link', { name: 'Revenir aux résultats' }).click()
  await expect(m.getByRole('searchbox')).toHaveValue('erebium')
  await m.goto(base + '/regles/metiers')
  await expect(m.locator('.job-directory img')).toHaveCount(22)
  await m.locator('.job-directory').getByRole('link', { name: 'Intendant', exact: true }).click()
  const portrait = m.locator('article .job-portrait').first()
  await expect(portrait).toBeVisible()
  expect(
    await portrait.evaluate((el: HTMLImageElement) =>
      el.decode().then(() => el.naturalWidth > 300),
    ),
  ).toBe(true)
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  success(
    'Parcours de première lecture, lexique mobile avec alias, retour au passage exact et portraits de métier',
  )
  // V5.3 : toutes les compétences et les planches intégrales, sur deux tailles d'écran.
  await m.goto(base + '/regles/competences')
  await expect(m.locator('.skill-directory img')).toHaveCount(catalogue.skills.length)
  for(const image of await m.locator('.skill-directory img').all()){
    await image.scrollIntoViewIfNeeded()
    await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
  for(const page of [m,p]) {
    for(const [job,count] of [['legionnaire',2],['garde',1]] as const) {
      await page.goto(base+'/regles/metiers/'+job)
      const gallery=page.locator('#uniformologie')
      await expect(gallery.locator('figure')).toHaveCount(count)
      for(const img of await gallery.locator('img').all()){
        await img.scrollIntoViewIfNeeded()
        await expect.poll(()=>img.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
        expect(await img.evaluate(el=> {
          const image=el as HTMLImageElement, box=image.getBoundingClientRect()
          return getComputedStyle(image).objectFit==='contain' &&
            Math.abs((box.width-2)/(box.height-2)-image.naturalWidth/image.naturalHeight)<0.035
        })).toBe(true)
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
    }
  }
  const fencingBook=(await books()).find(book=>book.slug==='monde-4')!
  for(const school of fencingSchools){
    const ix=fencingBook.body.findIndex(([kind,title])=>kind==='h'&&title===school.heading)
    expect(ix).toBeGreaterThan(0)
    await m.goto(base+'/bibliotheque/monde-4/p'+ix)
    const scene=m.locator('img[src="'+fencingArt[school.id].src+'"]')
    await expect(scene).toHaveCount(1)
    await scene.scrollIntoViewIfNeeded()
    await expect.poll(()=>scene.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    expect(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
  }
  success('Ballet des Lames · six scènes d’école accessibles et lisibles sur mobile')
  await m.goto(base + '/regles/metiers/banquier-courtier')
  await expect(m).toHaveURL(/\/regles\/metiers\/argentier$/)
  await expect(m.getByRole('heading', { name: 'Argentier', level: 1, exact: true })).toBeVisible()
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  success('La fiche mobile Argentier reste accessible depuis son adresse historique')
  await p.goto(base + '/regles/regles-viii')
  await expect(p.getByText('Page indisponible')).toBeVisible()
  await p.goto(base)
  await capture(p, '01-portail')
  const theme = await p.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    return {
      colors: ['--ink', '--ivory', '--gold', '--wine', '--slate'].map((v) =>
        root.getPropertyValue(v).trim(),
      ),
      body: getComputedStyle(document.body).fontFamily,
      title: getComputedStyle(document.querySelector('h1')!).fontFamily,
    }
  })
  expect(theme.colors).toEqual(['#17232f', '#f3ede0', '#c5ab79', '#743644', '#46535a'])
  expect(theme.body).toContain('Source Sans 3')
  expect(theme.title).toContain('Cormorant Garamond')
  const luminance = (hex: string) => {
    const cs = hex
      .slice(1)
      .match(/../g)!
      .map((x) => parseInt(x, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return cs[0] * 0.2126 + cs[1] * 0.7152 + cs[2] * 0.0722
  }
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [a, b].map(luminance).sort((a, b) => b - a)
    return (hi + 0.05) / (lo + 0.05)
  }
  for (const [a, b] of [
    [0, 1],
    [0, 2],
    [3, 1],
    [4, 1],
  ])
    expect(ratio(theme.colors[a], theme.colors[b])).toBeGreaterThan(4.5)
  await p.keyboard.press('Tab')
  await expect(p.getByRole('link', { name: /contenu/i }).first()).toBeFocused()
  success('DA01 · typographies, cinq couleurs et quatre contrastes de texte mesurés')
  for (const h of catalogue.houses) {
    const link = p.locator('.house-cell').filter({ hasText: h.name })
    await expect(link.locator('img')).toHaveAttribute('src', '/art/' + h.id + '.png')
    await link.click()
    await expect(p.locator('main')).toContainText(h.motto)
    await p.getByText('Signe de livrée et version monochrome').click()
    for (const suffix of ['', '-monochrome']) {
      const img = p.locator('.livery img[src$="' + h.id + suffix + '.svg"]')
      await expect(img).toBeVisible()
      expect(
        await img.evaluate((el: HTMLImageElement) => el.decode().then(() => el.naturalWidth > 0)),
      ).toBe(true)
    }
    await p.goto(base)
  }
  success('DA03 · six blasons, devises et liens de Maison')
  await p.goto(base + '/bibliotheque/monde-1')
  await p.getByRole('link', { name: 'Ouvrir l’armorial illustré' }).click()
  await expect(p.locator('.ducal-gallery a')).toHaveCount(6)
  await expect(p.getByRole('img', { name: 'Blason de l’Imperium d’Outreciel' })).toBeVisible()
  await p.getByRole('link', { name: 'Essayer les figures dans l’atelier' }).click()
  await expect(p.locator('.arms-tiles button')).toHaveCount(13)
  await p.getByRole('button', { name: 'Roue à six rayons', exact: true }).click()
  await p.getByLabel('Partition', { exact: true }).selectOption('Parti')
  await p.getByRole('button', { name: 'Figure secondaire', exact: true }).click()
  await p.getByRole('searchbox').fill('clefs croisées')
  await p.getByRole('button', { name: 'Deux clefs croisées', exact: true }).click()
  await expect(p.locator('.arms-caption')).toContainText('Deux clefs croisées')
  await expect(p.getByRole('link', { name: /Exporter le blason/ })).toHaveAttribute(
    'href',
    /^data:image\/svg/,
  )
  await m.goto(base + '/bibliotheque/monde-2/p24')
  await expect(m.locator('figure.heraldic-plate img')).toBeVisible()
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  success(
    'Armorial ducal illustré, armes impériales et composition des nouvelles gravures dans l’atelier public',
  )
  const beforeAtlas = await pool().query(
    'SELECT (SELECT count(*)::int FROM world_reservations) réservations,(SELECT count(*)::int FROM grants) dotations,(SELECT count(*)::int FROM acts) actes',
  )
  await p.goto(base + '/atlas')
  await ouvrirAtlasClassique(p, base)
  await expect(p.getByRole('heading', { name: 'L’Atlas d’Outreciel' })).toBeVisible()
  await expect(p.locator('main')).toContainText('Portes du Ciel')
  expect(await p.locator('.atlas-map svg a[aria-label^="Porte du Ciel"]').count()).toBe(12)
  await expect(p.locator('main')).toContainText('Parcourez les mondes de l’Imperium')
  await expect(p.locator('main')).not.toContainText(/systèmes répertoriés \(\d+ tracés\)/)
  await capture(p, '02-atlas')
  const stars = p.locator('.atlas-map svg a[aria-label^="Sélectionner le système"]')
  await expect(stars).toHaveCount(9)
  await p.getByLabel('Agrandir', { exact: true }).click()
  await p.getByRole('button', { name: 'Recentrer' }).click()
  await p.getByLabel('Sélectionner le système de Meros').focus()
  await p.keyboard.press('Enter')
  await expect(p.getByLabel('Choisir un système')).toHaveValue('meros')
  await p.getByRole('link',{name:'Ouvrir le système',exact:true}).click()
  await expect(p).toHaveURL(/systemes\/meros$/)
  await capture(p, '03-systeme')
  await p.locator('.local-chart').scrollIntoViewIfNeeded()
  const orbitalCard=p.locator('.atlas-orbital-gallery a').filter({has:p.locator('.is-orbital')}).first()
  await expect(orbitalCard).toBeVisible()
  await expect(orbitalCard.locator('.atlas-world-name')).toHaveCSS('color','rgb(255, 243, 219)')
  await expect(orbitalCard.locator('.is-orbital > img')).toHaveCSS('object-fit','contain')
  await expect(orbitalCard.locator('.is-orbital > img')).toHaveCSS('border-radius','0px')
  expect(await orbitalCard.locator('.is-orbital > img').evaluate((img:HTMLImageElement)=>img.decode().then(()=>img.naturalWidth))).toBeGreaterThan(0)
  await capture(p, '12-carte-locale')
  await p.getByLabel('Rechercher un monde').fill('aulneve')
  await p.locator('.local-chart a').first().click()
  await expect(p.getByRole('heading', { name: 'Aulnève', exact: true })).toBeVisible()
  await capture(p, '04-monde')
  await p.getByRole('link', { name: 'Revenir à la carte précédente' }).click()
  await expect(p.getByLabel('Rechercher un monde')).toHaveValue('aulneve')
  await p.locator('.local-chart a').first().click()
  await p.getByRole('link', { name: 'Ronce', exact: true }).click()
  await expect(p.getByRole('heading', { name: 'Ronce', exact: true })).toBeVisible()
  await p
    .getByRole('navigation', { name: 'Destinations par la Porte du Ciel' })
    .locator('a')
    .first()
    .click()
  await expect(p).toHaveURL(/atlas\/systemes\//)
  const hidden = welcomeRecords.find((w) => w.opening === 'réserve')!
  const anonAtlas = await request.newContext()
  for (const path of ['/atlas', '/atlas?vue=classique', '/atlas?vue=mondes', '/atlas/systemes/meros', '/atlas/acc-aulneve']) {
    const response = await anonAtlas.get(base + path)
    expect(response.status()).toBe(200)
    expect(await response.text()).not.toContain(hidden.name)
  }
  for (const id of [hidden.id, 'inconnue']) {
    const r = await anonAtlas.get(base + '/planche/p/' + id)
    expect(r.status()).toBe(404)
    expect(await r.body()).toHaveLength(0)
    expect((await anonAtlas.get(base+'/planche/p/'+id+'?largeur=320')).status()).toBe(404)
    expect(r.headers()['cache-control']).toContain('no-store')
    expect((await anonAtlas.get(base + '/atlas/' + id)).status()).toBe(404)
  }
  for (const path of ['/planche/s/meros', '/planche/p/acc-aulneve']) {
    const img = await anonAtlas.get(base + path)
    expect(img.headers()['content-type']).toBe('image/webp')
    const data = await sharp(await img.body()).metadata()
    expect(data.width).toBe(720)
  }
  const thumbnail=await anonAtlas.get(base+'/planche/p/acc-aulneve?largeur=320')
  expect(thumbnail.status()).toBe(200)
  expect((await sharp(await thumbnail.body()).metadata()).width).toBe(320)
  await anonAtlas.dispose()
  const afterAtlas = await pool().query(
    'SELECT (SELECT count(*)::int FROM world_reservations) réservations,(SELECT count(*)::int FROM grants) dotations,(SELECT count(*)::int FROM acts) actes',
  )
  expect(afterAtlas.rows).toEqual(beforeAtlas.rows)
  await m.emulateMedia({ reducedMotion: 'reduce' })
  await m.goto(base + '/atlas')
  await ouvrirAtlasClassique(m, base)
  const control = m.getByRole('button', { name: 'Agrandir' })
  await control.tap()
  expect(
    await m
      .locator('.map-transform')
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe('0s')
  await m.getByLabel('Sélectionner le système de Meros').tap()
  await expect(m.getByLabel('Choisir un système')).toHaveValue('meros')
  await m.getByRole('link',{name:'Ouvrir le système',exact:true}).tap()
  await expect(m.getByRole('heading', { name: 'Système de Meros' })).toBeVisible()
  success(
    'AT06/DA02 · accès direct anonyme, planches, réserve cachée, intégrité des registres et carte tactile',
  )
  success('AT01–AT05 · cartes, clavier, filtres, zoom, fiches et passage entre systèmes')
  await p.goto(base + '/atlas/systemes/meros')
  await expect(p.getByRole('link', { name: 'Ronce', exact: true }).first()).toBeVisible()
  await p.goto(base + '/bibliotheque/lignages/valdrenn')
  await expect(p.getByRole('heading', { name: 'Lignage de la Maison Valdrenn' })).toBeVisible()
  await assertCompactHeading(p,'Lignage de la Maison Valdrenn')
  await expect(p.locator('.dynasty-viewer').first()).toBeVisible()
  await p.getByRole('button', { name: /Consulter Yselle I Valdrenn,/ }).first().click()
  await expect(p.getByRole('link', { name: 'Consulter la fiche complète de Yselle I Valdrenn' })).toBeVisible()
  await p.getByRole('link', { name: 'Consulter la fiche complète de Yselle I Valdrenn' }).click()
  await expect(p.getByRole('heading', { name: 'Yselle I Valdrenn', exact: true })).toBeVisible()
  success(
    'Portail ordinateur et mobile, six blasons, bibliothèque, règles, atlas et navigation clavier',
  )
  for (const page of [p, m]) {
    await page.goto(base + '/bibliotheque/mondes')
    await page.getByRole('link', { name: /Cérémonial des six Maisons/ }).click()
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Cérémonial des six Maisons/,
      }),
    ).toBeVisible()
    expect(await page.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(
      true,
    )
    await page.goto(base + '/regles/regles-ii#noblesse')
    await expect(page.locator('#noblesse')).toHaveText(/La noblesse dans l’Imperium/)
    await page.goto(base + '/regles/regles-iii')
    await expect(
      page.getByRole('heading', {
        name: 'Gardien des Cérémonials',
        exact: true,
      }),
    ).toBeVisible()
  }
  success('Neuvième Livre du Monde et guides joueurs V0.5 sur ordinateur et mobile')
  const email = 'joueur-' + randomUUID() + '@example.test',
    password = 'Aa1!' + randomUUID()
  await desktop.clearCookies()
  await mobile.clearCookies()
  await m.goto(base + '/maisons/valdrenn')
  await expect(m.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Maison Valdrenn')
  await expect(m.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    base + '/maisons/valdrenn',
  )
  await m.getByRole('link', { name: /Rejoindre cette Maison/ }).click()
  await m.getByLabel('Votre pseudonyme').fill('Recrue mobile')
  await m.getByLabel('Adresse électronique').fill(email)
  await m.getByLabel(/Mot de passe/).fill(password)
  await m.getByRole('checkbox').check()
  await m.getByRole('button', { name: 'Créer mon compte gratuit' }).click()
  await expect(m.getByRole('heading', { name: /Confirmer mon adresse/ })).toBeVisible()
  await p.goto(await mailbox(email))
  await p.getByRole('button', { name: 'Confirmer mon adresse' }).click()
  await p.getByLabel('Adresse électronique').fill(email)
  await p.getByLabel('Mot de passe', { exact: true }).fill(password)
  await p.getByRole('button', { name: 'Se connecter' }).click()
  await expect(p).toHaveURL(/maisons\/valdrenn/)
  await p.getByLabel(/Votre message à la Maison/).fill('Prêt à rejoindre la cour.')
  await p.getByRole('button', { name: 'Déposer ma candidature' }).click()
  const recruiter = await apiLogin(find('recruteur')),
    staff = await apiLogin(find('regie'))
  const pageFor = async (ctx: APIRequestContext) => {
    const state = await ctx.storageState()
    const c = await browser.newContext({ storageState: state })
    return c.newPage()
  }
  const rp = await pageFor(recruiter),
    sp = await pageFor(staff)
  await rp.goto(base + '/recrutement')
  await expect(rp.getByRole('link',{name:'Actions en attente · 1',exact:true})).toBeVisible()
  const beforeAdmission=await rp.request.get(base+'/api/nexus/actions')
  expect(beforeAdmission.status()).toBe(200)
  expect((await beforeAdmission.json()).house).toBe(1)
  await rp.getByRole('button', { name: 'Accepter et intégrer à la Maison' }).click()
  await expect(rp.getByRole('link',{name:'Actions en attente · 1',exact:true})).toHaveCount(0)
  expect((await (await rp.request.get(base+'/api/nexus/actions')).json()).house).toBe(0)
  await p.reload()
  await expect(p.getByRole('button', { name: 'Confirmer ma place' })).toHaveCount(0)
  await p.getByRole('link', { name: 'Ouvrir ma fiche' }).click()
  await p.getByLabel('Nom du personnage').fill('Ariane de Meros')
  await p.getByRole('combobox', { name: /Genre du personnage/ }).selectOption('autre')
  await p.getByLabel(/Si vous choisissez « Autre »/).fill('Identité personnelle de recette')
  await p.getByLabel(/Pronoms du personnage/).fill('Pronom privé de recette')
  await p.getByLabel('Forme d’adresse des titres').selectOption('masculine')
  await p.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
  await expect(p.getByLabel(/Si vous choisissez « Autre »/)).toHaveValue('Identité personnelle de recette')
  await p.getByLabel('Monde d’origine').fill('Meros')
  await p.getByLabel('Présentation publique').fill('Chroniqueuse de test')
  await p.getByRole('button', { name: 'Enregistrer et continuer' }).click()
  await p.getByLabel(/Histoire du personnage/).fill('Récit réservé de la recette')
  await p.getByLabel(/Ambition · privée/).fill('Écrire une complainte')
  await p.getByRole('button', { name: 'Enregistrer et continuer' }).click()
  await p.getByLabel('Métier civil').selectOption('GARDIEN_CEREMONIALS')
  await p.getByLabel('Compétence complémentaire').selectOption('ARTS')
  for (const [i, box] of (await p.getByLabel('Texte de la rumeur').all()).entries())
    await box.fill('Rumeur privée ' + i)
  await p.getByRole('button', { name: 'Enregistrer et continuer' }).click()
  await p.getByRole('checkbox').check()
  await p.getByRole('button', { name: 'Soumettre à la régie' }).click()
  await sp.goto(base + '/regie?vue=joueurs#fiches')
  await sp.locator('#fiches details summary').filter({ hasText: 'Ariane de Meros' }).click()
  await sp.getByRole('button', { name: 'Approuver la fiche' }).click()
  await p.goto(base + '/jeu')
  await expect(p.getByRole('heading', { name: 'Aujourd’hui',exact:true })).toBeVisible()
  await expect(p.locator('.page-heading')).toContainText('Ariane de Meros')
  await p.screenshot({ path: dir + '/terminal.png', fullPage: true })
  await p.goto(base + '/personnage')
  await p.getByRole('link', { name: 'Voir ma fiche publique' }).click()
  await p.waitForURL('**/personnages/*', { waitUntil: 'load' })
  expect(await p.content()).not.toMatch(
    /Rumeur privée|Identité personnelle de recette|Pronom privé de recette/,
  )
  await expect(p).toHaveTitle(/Outreciel/)
  success(
    'Inscription mobile, confirmation sur un second appareil, candidature, quatre étapes de fiche et terminal personnel',
  )
  await p.goto(base + '/personnage?onglet=titres')
  await p.getByText('Déclarer ou actualiser ma situation', { exact: true }).click()
  await p.getByLabel('Situation déclarée').selectOption('EXTERNAL_NOBLE')
  await p.getByLabel('Lignage extérieur').selectOption('sereim')
  await p
    .getByLabel('Origine et référence à examiner')
    .fill('Déposition confidentielle sur Ariane')
  await p.getByLabel(/Je consens à présenter/).check()
  await p.getByRole('button', { name: 'Enregistrer ma déclaration' }).click()
  await p.goto(base + '/personnage?onglet=titres')
  await expect(p.getByText(/Aucun droit de port nobiliaire reconnu/)).toBeVisible()
  await sp.goto(base + '/regie/noblesse')
  const claim = sp.locator('details.record').filter({ hasText: 'Ariane de Meros' })
  await claim.locator('summary').click()
  await claim
    .getByLabel('Attestation motivée de l’autorité du lignage')
    .fill('Admission examinée par la régie')
  await claim.getByRole('button', { name: 'Reconnaître cette admission' }).click()
  await p.goto(base + '/personnage')
  await p.getByRole('link', { name: 'Voir ma fiche publique' }).click()
  await p.waitForURL('**/personnages/*', { waitUntil: 'load' })
  await expect(p.getByText(/Droit de port reconnu pour la lame/)).toBeVisible()
  expect(await p.content()).not.toContain('Déposition confidentielle sur Ariane')
  success(
    'Noble extérieur en régie, admission indépendante de la Maison d’accueil et motif confidentiel',
  )
  const founder = await apiLogin(find('fondateur')),
    fc = await pageFor(founder)
  await fc.goto(base + '/fondation')
  await capture(fc, '05-allegeance')
  await fc.getByLabel('Maison ducale protectrice').selectOption('valdrenn')
  await fc.getByRole('button', { name: 'Ouvrir le projet de Maison' }).click()
  const notice = fc
    .locator('.world-choice')
    .filter({ has: fc.locator('summary', { hasText: 'Aulnève' }) })
  await notice.locator('summary').click()
  await capture(fc, '06-choix')
  await notice.getByRole('checkbox').check()
  await notice.getByRole('button', { name: 'Choisir ce monde · Aulnève' }).click()
  await expect(fc.getByRole('heading', { name: 'Monde fondateur · Aulnève' })).toBeVisible()
  await capture(fc, '07-heraldique')
  await fc.getByLabel('Nom de la Maison').fill('Les Veilleurs du pilote')
  await fc.getByLabel('Devise', { exact: true }).fill('Toujours debout')
  await fc.getByLabel('Couleurs de la Maison').fill('Ivoire et or')
  await fc.getByLabel('Description des armes').fill('Une étoile de test')
  await fc.getByLabel('Présentation de la Maison').fill('Famille de test')
  await fc.getByRole('button', { name: 'Lion rampant', exact: true }).click()
  await fc.setViewportSize({ width: 390, height: 844 })
  const search = fc.getByRole('searchbox', { name: /Rechercher parmi les/ })
  await search.fill('fleur de lys')
  await search.press('Enter')
  await expect(fc.getByRole('button', { name: 'Fleur de lis', exact: true })).toBeVisible()
  await search.fill('introuvable')
  await expect(fc.getByText('Aucune figure trouvée.', { exact: false })).toBeVisible()
  await fc.getByRole('button', { name: 'Effacer la recherche' }).click()
  expect(await fc.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  await fc.getByRole('button', { name: 'Créatures fabuleuses', exact: true }).click()
  await fc.getByRole('button', { name: 'Griffon', exact: true }).click()
  await fc.setViewportSize({ width: 1440, height: 960 })
  const partition = fc.getByLabel('Partition', { exact: true })
  const distribution = fc.getByLabel('Répartition des motifs')
  await partition.selectOption('Tranché')
  await expect(fc.getByLabel('Disposition des figures')).toHaveValue('Suivre la partition')
  await expect(fc.getByRole('button', { name: 'Figure secondaire', exact: true })).toHaveAttribute(
    'aria-description',
    'Bas droit',
  )
  await fc.getByRole('button', { name: 'Figure secondaire', exact: true }).click()
  await expect(fc.getByLabel('Taille de la figure secondaire')).toHaveValue(
    'Même taille que la principale',
  )
  await distribution.selectOption('Même figure, couleurs inversées')
  const repeatSize = fc.getByLabel('Taille des motifs répétés')
  await expect(repeatSize).toHaveValue('Même taille partout')
  const drawnScales = async () => {
    const url = await fc.getByRole('link', { name: /Exporter le blason/ }).getAttribute('href')
    return [...decodeURIComponent(url!).matchAll(/<use\b[^>]*?scale\([-\d.]+ ([\d.]+)\)/g)].map(
      (m) => Number(m[1]),
    )
  }
  const linked = await drawnScales()
  expect(linked).toHaveLength(2)
  expect(linked[0]).toBe(linked[1])
  await repeatSize.selectOption('Adapter à chaque emplacement')
  const separate = await drawnScales()
  expect(separate[0]).toBeGreaterThan(separate[1])
  await repeatSize.selectOption('Même taille partout')
  await distribution.selectOption('Par champ')
  await partition.selectOption('Taillé')
  await expect(fc.getByRole('button', { name: 'Figure secondaire', exact: true })).toHaveAttribute(
    'aria-description',
    'Bas gauche',
  )
  await partition.selectOption('Parti')
  await fc.getByLabel('Seconde couleur').selectOption('Argent')
  await distribution.selectOption('Même figure, couleurs inversées')
  await expect(fc.getByText('Chaque motif reprend la couleur du champ opposé.')).toBeVisible()
  await partition.selectOption('Écartelé')
  await distribution.selectOption('Chaque emplacement')
  await fc.getByRole('button', { name: 'Figure secondaire', exact: true }).click()
  await fc.getByRole('button', { name: 'Astres', exact: true }).click()
  await fc.getByRole('button', { name: 'Monde annelé', exact: true }).click()
  await search.fill('chene arrache')
  await fc.getByRole('button', { name: 'Chêne arraché', exact: true }).click()
  await fc.getByLabel('Couleur de la figure secondaire').selectOption('Azur')
  await fc.getByLabel('Orientation de la figure secondaire').selectOption('Contournée')
  await fc.getByLabel('Taille de la figure secondaire').selectOption('Petite')
  await expect(fc.getByLabel('Taille de la figure secondaire')).toHaveValue('Petite')
  await fc
    .getByLabel('Taille de la figure secondaire')
    .selectOption('Même taille que la principale')
  await fc.getByRole('button', { name: 'Troisième figure', exact: true }).click()
  await search.fill('nef solaire')
  await fc.getByRole('button', { name: 'Nef solaire', exact: true }).click()
  await fc.getByLabel('Couleur de la troisième figure').selectOption('Gueules')
  await fc
    .locator('.arms-hit polygon')
    .filter({ has: fc.locator('title', { hasText: 'Bas droit' }) })
    .click()
  await expect(fc.getByRole('button', { name: 'Quatrième figure', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await search.fill('licorne')
  await fc.getByRole('button', { name: 'Licorne', exact: true }).click()
  await search.fill('Valdrenn')
  await fc.getByRole('button', { name: 'Cerf couronné', exact: true }).click()
  await fc.getByLabel('Couleur de la quatrième figure').selectOption('Argent')
  await fc.getByLabel('Fond céleste').selectOption('Orbites')
  const designBefore = await fc.locator('input[name="composition"]').inputValue()
  expect(JSON.parse(designBefore).charge).toBe('Griffon')
  expect(JSON.parse(designBefore).studio.companion).toBe('Chêne arraché')
  expect(JSON.parse(designBefore).studio.linkedSizes).toBe(true)
  expect(JSON.parse(designBefore).studio.third.charge).toBe('Nef solaire')
  expect(JSON.parse(designBefore).studio.fourth.charge).toBe('Cerf couronné')
  await expect(fc.getByRole('link', { name: /Exporter le blason/ })).toHaveAttribute(
    'href',
    /^data:image\/svg/,
  )
  await fc.locator('.arms-stage').scrollIntoViewIfNeeded()
  await capture(fc, '13-atelier')
  const exportBefore = await fc
    .getByRole('link', { name: /Exporter le blason/ })
    .getAttribute('href')
  expect(decodeURIComponent(exportBefore!)).not.toContain('/art/armorial/')
  await fc.getByRole('button', { name: 'Enregistrer et continuer' }).click()
  await expect(fc).toHaveURL(/etape=4/)
  await capture(fc, '08-lignage')
  const houseURL = new URL(fc.url()),
    hid = houseURL.pathname.split('/').at(-1)!
  await fc.goto(base + '/fondation/' + hid + '?etape=3')
  expect(JSON.parse(await fc.locator('input[name="composition"]').inputValue())).toEqual(
    JSON.parse(designBefore),
  )
  await expect(fc.getByRole('link', { name: /Exporter le blason/ })).toHaveAttribute(
    'href',
    exportBefore!,
  )
  await fc.goto(houseURL.href)
  success(
    'Armorial gravé, placements automatiques en diagonale, couleurs inversées et quatre quartiers indépendants enregistrés puis rouverts',
  )
  await fc.getByLabel('Nom de famille ou de lignage').fill('Lignée des Veilleurs')
  await fc.getByLabel('Histoire des origines').fill('Archives de Meros')
  await fc.getByRole('button', { name: 'Enregistrer et continuer' }).click()
  await expect(fc.getByRole('heading', { name: 'Les compagnons' })).toBeVisible()
  await capture(fc, '09-compagnons')
  await fc.getByRole('link', { name: '3. Identité héraldique' }).click()
  const lantern =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="120" viewBox="0 0 100 120"><path fill="#302b50" stroke="#dfc58d" stroke-width="4" d="M5 5h90v50c0 25-16 46-45 60C21 101 5 80 5 55Z"/><g fill="#e2c47d"><path d="m50 17 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm0 17 18 13H32Zm-16 17h32l-7 32H41Zm5 36h22v5H39Z"/><path fill="#302b50" d="m40 55 5 23h3V55Zm12 0v23h3l5-23Z"/></g></svg>'
  const customImage = await sharp(Buffer.from(lantern)).png().toBuffer()
  await fc.locator('input[name="image"]').setInputFiles({
    name: 'blason-original.png',
    mimeType: 'image/png',
    buffer: customImage,
  })
  await fc.getByLabel(/Je dispose des droits de diffusion/).check()
  await fc.getByRole('button', { name: 'Enregistrer l’image' }).click()
  await expect(fc.getByText('Blason importé en attente de relecture.')).toBeVisible()
  await sp.goto(base + '/regie?vue=maisons#fiefs')
  const imageURL = await sp.getByAltText('Blason proposé', { exact: true }).getAttribute('src')
  const publicHttp = await request.newContext()
  try {
    expect((await publicHttp.get(base + imageURL)).status()).toBe(404)
  } finally {
    await publicHttp.dispose()
  }
  await sp
    .getByLabel(/Contrôle des droits, de la lisibilité/)
    .fill('Droits et originalité vérifiés pour la recette.')
  await sp.getByRole('button', { name: 'Approuver le blason' }).click()
  await expect(sp.getByAltText('Blason proposé', { exact: true })).toHaveCount(0)
  success('Assistant de fondation, export héraldique et modération d’un blason original')
  const pages = [fc],
    clients = [founder]
  for (let i = 1; i <= 5; i++) {
    const c = await apiLogin(find('compagnon' + i))
    clients.push(c)
    const inv = await action(founder, 'inviter', { maison: hid })
    const raw = inv.invitation!.split('/').at(-1)!
    await action(c, 'rejoindre', { jeton: raw })
    await action(c, 'rejoindre', { jeton: raw }, false)
    pages.push(await pageFor(c))
  }
  await fc.goto(base + houseURL.pathname + '?etape=6')
  await fc
    .getByLabel('Protection, obligations, durée et révision')
    .fill('Protection de Valdrenn et révision mutuelle.')
  await fc.getByRole('button', { name: 'Proposer cette version' }).click()
  await rp.goto(base + '/recrutement')
  await rp.getByRole('button', { name: 'Accepter cette version' }).click()
  for (let i = 0; i < 6; i++) {
    const g = pages[i]
    await g.goto(base + '/personnage')
    const revision = await g
      .locator('form[action="/action/fiche"] input[name="revision"]')
      .inputValue()
    await action(clients[i], 'fiche', {
      choix: 'soumettre',
      revision,
      nom: 'Fondateur numéro ' + i,
      genre: i === 0 ? 'femme' : 'homme',
      formeAdresse: i === 0 ? 'féminine' : 'masculine',
      diffusionAdresse: 'publique',
      situation: i < 4 ? 'LINEAGE' : 'RETINUE',
      fondement: 'ADMISSION',
      provenance: 'Acte confidentiel de test nobiliaire',
      consentement: 'oui',
      visibilité: i === 0 ? 'PUBLIC' : 'PRIVATE',
      publication: 'oui',
      origine: 'Meros',
      présentation: 'Présentation de test',
      histoire: 'Réservé',
      ambition: 'Fonder',
      métier: 'DIPLOMATE',
      complément: i === 0 ? 'NEGOCE' : 'HERALDIQUE',
      rumeur1: 'A',
      rumeur2: 'B',
      rumeur3: 'C',
      cercle1: 'Régie',
      cercle2: 'Maison',
      cercle3: 'Public RP',
    })
  }
  await sp.goto(base + '/regie?vue=joueurs#fiches')
  for (let i = 0; i < 6; i++) {
    const detail = sp.locator('#fiches details').filter({ hasText: 'Fondateur numéro ' + i })
    await detail.locator('summary').click()
    await detail.getByRole('button', { name: 'Approuver la fiche' }).click()
  }
  await fc.goto(base + houseURL.pathname + '?etape=6')
  expect(await fc.locator('input[name="membres"]:checked').count()).toBe(6)
  await capture(fc, '10-hommage')
  const claimants = fc.locator('input[name="nobles"]')
  expect(await claimants.count()).toBe(4)
  for (const c of await claimants.all()) await c.check()
  await fc.getByRole('button', { name: 'Soumettre le dossier' }).click()
  await sp.goto(base + '/regie?vue=maisons#fondations')
  const proof = sp.locator('#fondations details').filter({ hasText: '6 fiches' })
  await proof.locator('summary').click()
  await expect(proof).toContainText('Aulnève')
  await proof.getByRole('button', { name: 'Reconnaître la Maison' }).click()
  for (const [i, g] of pages.entries()) {
    await g.goto(base + '/accueil')
    await expect(g).toHaveURL(base+'/jeu')
    await expect(g.getByRole('heading',{name:'Mes affaires en cours'})).toBeVisible()
    await g.goto(base+'/jeu/ma-maison')
    await expect(g.getByRole('heading',{name:'Accueil du palais',exact:true})).toBeVisible()
    await expect(g.locator('.palace-hero-facts')).toContainText('Aulnève')
    await g.goto(base+'/personnage?onglet=titres')
    await expect(
      g.getByText(
        i < 4 ? /Droit de port reconnu pour la lame/ : /Aucun droit de port nobiliaire reconnu/,
      ),
    ).toBeVisible()
  }
  await sp.goto(base + '/regie?vue=archives#actes')
  await sp.locator('#actes summary').filter({ hasText: 'reconnaissance' }).click()
  await expect(sp.locator('#actes details[open]').getByText(/Hommage version 1/)).toBeVisible()
  success(
    'Fondation, cinq liens individuels, hommage, six fiches distinctes, investiture d’Aulnève et six terminaux',
  )
  await fc.goto(base+'/jeu')
  await expect(fc.locator('.salon-arms img')).toBeVisible()
  await expect(fc.locator('.salon-head')).toContainText('Fondateur numéro 0')
  for (const width of [360,768,1440]) {
    await fc.setViewportSize({width,height:900})
    await fc.goto(base+'/jeu')
    const nav=fc.getByRole('navigation',{name: width>900?'Espace joueur':'Navigation du joueur sur mobile',exact:true})
    await expect(nav.getByRole('link',{name:width>900?'Aujourd’hui':'Accueil'})).toHaveAttribute('aria-current','location')
    await fc.locator('.player-tools a[href="/jeu/correspondances"]').click()
    await expect(fc.getByRole('heading',{name:'Missives reçues'})).toBeVisible()
    await fc.getByRole('link',{name:/^Actions en attente · \d+$/}).click()
    await expect(fc.getByRole('heading',{name:'Mes notifications'})).toBeVisible()
    if(width<=900){
      const more=nav.getByRole('button',{name:'Menu'})
      await more.focus()
      await fc.keyboard.press('Enter')
      await expect(fc.getByRole('dialog')).toBeVisible()
      await fc.keyboard.press('Escape')
      await expect(more).toBeFocused()
    }
    await fc.getByRole('link',{name:'Recherche globale'}).click()
    await fc.getByRole('searchbox').fill('Ronce')
    await fc.getByRole('button',{name:'Rechercher'}).click()
    await expect(fc.getByRole('heading',{name:'Planètes de l’Atlas'})).toBeVisible()
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  }
  for(const width of [360,768,1440]){
    await fc.setViewportSize({width,height:900})
    await fc.goto(base+'/jeu/ma-maison')
    const palace=fc.getByRole('navigation',{name:'Dans ma Maison'})
    const openPalaceNav=async()=>{const summary=fc.locator('.palace-navigation-2 details:not([open]) > summary');if(await summary.isVisible())await summary.click()}
    await expect(fc.getByRole('heading',{name:'Accueil du palais',exact:true})).toBeVisible()
    if(width<=900) {
      const directory=fc.getByRole('navigation',{name:'Espaces de la Maison'})
      await expect(directory.getByRole('link')).toHaveCount(9)
      await directory.getByRole('link',{name:'Conseil',exact:true}).click()
    }
    await openPalaceNav()
    await expect(palace.getByRole('link')).toHaveCount(7)
    for(const label of ['Intendance','Conseil','Salle de guerre','Administration','Domaines','Archives','Vassalité']){
      await openPalaceNav()
      await palace.getByRole('link',{name:label,exact:true}).click()
      await openPalaceNav()
      await expect(palace.getByRole('link',{name:label,exact:true})).toHaveAttribute('aria-current','location')
      expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    }
    await fc.reload()
    await openPalaceNav()
    await expect(palace.getByRole('link',{name:'Vassalité'})).toHaveAttribute('aria-current','location')
    await fc.goto(base+'/jeu/ma-maison?onglet=domaines&salon=revendications')
    await expect(fc.getByRole('heading',{name:'Revendications territoriales',exact:true})).toBeVisible()
    await expect(fc.locator('main')).toContainText('ni titre de propriété, ni réservation, ni contrôle militaire')
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await expect(fc.locator('a[href="/jeu/pass"]')).toHaveCount(0)
    await fc.goto(base+'/jeu/vie-imperiale')
    await expect(fc.locator('main').getByRole('link',{name:/Rencontres GN/})).toBeVisible()
    const imperialNav=fc.getByRole('navigation',{name:'Dans la Vie impériale',exact:true})
    await expect(imperialNav.getByRole('link')).toHaveCount(6)
    const primaryNav=fc.getByRole('navigation',{name:width>900?'Espace joueur':'Navigation du joueur sur mobile',exact:true})
    const primaryAtlas=width>900?primaryNav.getByRole('link',{name:'Atlas',exact:true}):primaryNav.getByRole('button',{name:'Explorer'})
    await primaryAtlas.click()
    if(width<=900)await fc.getByRole('dialog',{name:'Explorer'}).getByRole('link',{name:'Carte 3D',exact:true}).click()
    await expect(fc).toHaveURL(base+'/atlas')
    await ouvrirAtlasClassique(fc, base)
    await expect(primaryAtlas).toHaveAttribute('aria-current','location')
    const atlasNav=fc.getByRole('navigation',{name:'Dans l’Atlas'})
    await expect(atlasNav.getByRole('link')).toHaveCount(6)
    await expect(atlasNav.getByRole('link',{name:'Carte stellaire',exact:true})).toHaveAttribute('aria-current','page')
    await fc.getByLabel('Choisir un système').selectOption('meros')
    await expect(fc.locator('.stellar-directory')).toContainText('Ronce')
    await fc.locator('.stellar-directory').getByRole('link',{name:'Ronce',exact:true}).click()
    await expect(fc.getByRole('heading',{name:'Ronce',exact:true})).toBeVisible()
    await expect(atlasNav.getByRole('link',{name:'Les Mondes',exact:true})).toHaveAttribute('aria-current','page')
    await expect(fc.getByRole('link',{name:'Situer Ronce dans la Salle de guerre'})).toHaveAttribute('href','/jeu/ma-maison?onglet=guerre&systeme=meros&monde=ronce')
    await fc.getByRole('link',{name:'Revenir à la carte précédente'}).click()
    await expect(fc.getByLabel('Choisir un système')).toHaveValue('meros')
    await atlasNav.getByRole('link',{name:'Les Mondes',exact:true}).click()
    await expect(fc.getByRole('heading',{name:'Catalogue des mondes'})).toBeVisible()
    await fc.getByLabel('Rechercher un monde').fill('Ronce')
    await expect(fc.locator('.atlas-catalogue-grid').getByRole('link',{name:'Ronce',exact:true})).toBeVisible()
    await atlasNav.getByRole('link',{name:'Voyages',exact:true}).click()
    if(width<=900){
      await expect(fc).toHaveURL(/vue=liste/)
      await expect(fc.getByRole('region',{name:'Ma position'})).toContainText('Les réservations sont fermées')
      await expect(fc.getByRole('region',{name:'Choisir une destination'})).toHaveCount(0)
      await expect(primaryAtlas).toHaveAttribute('aria-current','location')
      await fc.getByRole('link',{name:'Carte 3D',exact:true}).click()
    }
    await expect(fc.locator('main.observatory-shell #travel-panel')).toBeVisible()
    await expect(fc.locator('#travel-panel')).toContainText('Aucun cycle économique ouvert')
    await expect(fc.getByRole('button',{name:'Mes billets'})).toBeVisible()
    await expect(fc.getByRole('button',{name:'Établir ma position'})).toHaveCount(0)
    await expect(atlasNav.getByRole('link',{name:'Voyages',exact:true})).toHaveAttribute('aria-current','page')
    await atlasNav.getByRole('link',{name:'Découvertes',exact:true}).click()
    await expect(fc.getByRole('heading',{name:'Registre des découvertes'})).toBeVisible()
    await atlasNav.getByRole('link',{name:'Carte stellaire',exact:true}).click()
    await verifierCarteStellaire(fc, true)
    const scene = fc.locator('main.observatory-shell')
    await scene.locator('#markers .node').filter({hasText:/^Meros$/}).click()
    await scene.locator('#markers .node').filter({hasText:/^Ronce$/}).click()
    await expect(scene.locator('#title')).toHaveText('Ronce')
    await scene.locator('#mondes').click()
    await expect(fc.getByRole('heading',{name:'Catalogue des mondes'})).toBeVisible()
    await expect(atlasNav.getByRole('link',{name:'Carte stellaire',exact:true})).toHaveAttribute('href',/monde=ronce/)
    await atlasNav.getByRole('link',{name:'Carte stellaire',exact:true}).click()
    await expect(scene.locator('#title')).toHaveText('Ronce')
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await fc.goto(base+'/jeu/politique?vue=lois&chambre=lords')
    await assertCompactHeading(fc,'Chambre des Lords',true)
    await expect(imperialNav.getByRole('link',{name:'Politique',exact:true})).toHaveAttribute('aria-current','page')
    await expect(fc.getByRole('navigation',{name:'Dans cette rubrique impériale'}).getByRole('link',{name:'Chambre des Lords',exact:true})).toHaveAttribute('aria-current','page')
    await fc.goto(base+'/bibliotheque')
    const libraryNav=fc.getByRole('navigation',{name:'Dans la Bibliothèque impériale',exact:true})
    await expect(libraryNav.getByRole('link',{name:'Accueil',exact:true})).toHaveAttribute('aria-current','page')
    await expect(fc.locator('.library-catalogue > .library-index')).toBeHidden()
    await expect(fc.locator('.section-collection-card')).not.toHaveCount(0)
    await libraryNav.getByRole('link',{name:'Les Règles',exact:true}).click()
    await expect(libraryNav.getByRole('link',{name:'Les Règles',exact:true})).toHaveAttribute('aria-current','page')
    await fc.goto(base+'/bibliotheque/monde-9/p13')
    await expect(libraryNav.getByRole('link',{name:'Le Monde',exact:true})).toHaveAttribute('aria-current','page')
    await expect(fc.locator('.library-reader .library-index')).toBeVisible()
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  }
  for (const width of [360,1440]) {
    await fc.setViewportSize({width,height:900})
    await fc.goto(base+'/bibliotheque/medecine')
    await expect(fc.getByRole('heading',{name:'Codex médical',exact:true})).toBeVisible()
    await expect(fc.getByText('30 / 30 notices')).toBeVisible()
    await expect(fc.getByText('Songe des Portes',{exact:false})).toHaveCount(0)
    await fc.getByLabel('Milieu, nom ou signe').fill('Floraison écarlate')
    await fc.locator('form[action*="medecine"]').getByRole('button').click()
    await expect(fc.getByText('1 / 30 notices')).toBeVisible()
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await fc.goto(base+'/bibliotheque/confins/main')
    const hull=fc.locator('img[src="/art/course/flotte/main.webp"]')
    await expect(hull).toBeVisible()
    await hull.scrollIntoViewIfNeeded()
    await hull.evaluate(img=>(img as HTMLImageElement).decode())
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await fc.goto(base+'/regles/piraterie')
    await expect(fc.getByRole('heading',{name:'Retrouver sa liberté'})).toBeVisible()
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await fc.goto(base+'/bibliotheque/monde-1')
    await expect(fc.getByRole('heading',{name:'IX. Les forces des confins'})).toBeVisible()
    await expect(fc.getByRole('heading',{name:'Les pirates, enfants de la route'})).toBeVisible()
    await expect(fc.locator('figure').getByRole('img',{name:/équipage.*passerelle d’un vaisseau pirate/})).toHaveCount(1)
    await expect(fc.locator('figure').getByRole('img',{name:/pirates humains.*pavillon/})).toHaveCount(1)
    expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await fc.goto(base+'/regles/metiers/garde')
    await expect(fc.getByRole('heading',{name:'Garde',exact:true})).toBeVisible()
    await expect(fc.locator('main')).toContainText('Protection')
  }
  expect((await fc.goto(base+'/regie/confins'))?.status()).toBe(404)
  expect((await fc.goto(base+'/regie/corsaires'))?.status()).toBe(404)
  await sp.goto(base+'/regie/corsaires')
  await expect(sp.getByText('Les douze pavillons',{exact:true})).toBeVisible()
  await fc.goto(base+'/jeu/corsaires')
  await expect(fc.getByRole('link',{name:'Règles de la course'})).toBeVisible()
  await expect(fc.getByText('Les douze pavillons',{exact:true})).toHaveCount(0)
  success('Course · amiral, règles, Chambre et droits de Régie')
  await sp.goto(base+'/regie/confins')
  await sp.getByLabel('Nom du groupe').fill('Pavillon fictif de recette')
  await sp.getByLabel('Famille narrative').selectOption('pirates')
  await sp.getByLabel('Identité, chefs et motivations').fill('Témoin réservé à la Régie')
  await sp.getByRole('button',{name:'Inscrire le dossier'}).click()
  await expect(sp.getByText('Pavillon fictif de recette · pirates')).toBeVisible()
  await fc.goto(base+'/jeu/recherche?q=Pavillon+fictif+de+recette')
  await expect(fc.getByText('Témoin réservé à la Régie')).toHaveCount(0)
  success('Confins · chapitre et illustrations à 360 et 1440 px, métier et dossier de Régie privé')
  await fc.goto(base+'/jeu/ma-maison?onglet=vassalite')
  const rupture=fc.locator('details').filter({has:fc.getByText('Renier ma vassalité',{exact:true})})
  await rupture.locator('summary').click()
  await rupture.getByLabel('Objet du dossier').fill('Consultation sur le serment des Veilleurs')
  await rupture.getByLabel('Motif, conditions et garanties proposées').fill('Demande de délibération sans effet sur le fief.')
  await rupture.getByRole('button',{name:'Soumettre au Conseil'}).click()
  await expect(fc.getByRole('heading',{name:'Consultation sur le serment des Veilleurs'})).toBeVisible()
  await expect(fc.getByRole('navigation',{name:'Dans ma Maison'}).getByRole('link')).toHaveCount(7)
  await fc.getByText('Retirer la proposition',{exact:true}).click()
  await fc.getByLabel('Motif de la décision').fill('Demande retirée par le mandataire de la Maison.')
  await fc.getByRole('button',{name:'Confirmer la décision'}).click()
  await fc.goto(base+'/jeu/ma-maison?onglet=vassalite')
  await expect(fc.getByRole('link',{name:'Consultation sur le serment des Veilleurs'}).locator('..')).toContainText('retiré')
  success('Vassalité : dossier, retrait motivé et consultation de l’acte dans le palais')
  await fc.goto(base+'/jeu')
  const mainAction = fc
    .locator('.actions')
    .getByRole('link', { name: 'Mon personnage', exact: true })
  await mainAction.focus()
  await expect(mainAction).toBeFocused()
  await capture(fc, '11-terminal')
  await fc.goto(base + '/jeu/ma-maison')
  const administration = fc.getByRole('navigation',{name:'Dans ma Maison'}).getByRole('link',{name:'Administration',exact:true})
  await expect(administration).toHaveAttribute('href','/jeu/ma-maison?onglet=compagnons')
  await administration.click()
  await fc.getByRole('navigation',{name:'Administration de la Maison'}).getByRole('link',{name:'Préférences',exact:true}).click()
  await fc.getByText('Publication et recrutement de la Maison').click()
  await fc.getByLabel('Publier la Maison dans l’annuaire.').check()
  await fc.getByRole('button', { name: 'Enregistrer les préférences' }).click()
  await fc.goto(base + '/jeu/ma-maison')
  await fc.getByRole('navigation',{name:'Dans ma Maison'}).getByRole('link',{name:'Domaines',exact:true}).click()
  await fc.getByText('Personnaliser le premier fief', { exact: true }).click()
  const fiefForm = fc.locator('details[open]').filter({has:fc.getByText('Personnaliser le premier fief',{exact:true})})
  await fiefForm.getByLabel('Capitale', { exact: true }).fill('Camp de l’Aube')
  await fiefForm.getByLabel('Palais', { exact: true }).fill('La Citadelle rouge')
  await fiefForm
    .getByLabel('Récit du fief', { exact: true })
    .fill('Les Veilleurs ont dressé le premier camp.')
  await fiefForm.getByRole('button', { name: 'Soumettre à la régie' }).click()
  await m.goto(base + '/atlas/acc-aulneve')
  await expect(m.locator('main')).not.toContainText('La Citadelle rouge')
  await sp.goto(base + '/regie?vue=maisons#fiefs')
  await sp.getByText(/Proposition pour acc-aulneve/).click()
  await sp.getByLabel('Examen du canon et des droits').fill('Noms et récit validés.')
  await sp.getByRole('button', { name: 'Publier cette version' }).click()
  await m.reload()
  await expect(m.locator('main')).toContainText('La Citadelle rouge')
  success(
    'Premier fief choisi, investiture et publication de la capitale et du palais dans l’Atlas',
  )
  const cadet = pages[1]
  await cadet.goto(base + '/personnage')
  await cadet.getByRole('link', { name: 'Voir ma fiche publique' }).click()
  const anon = await browser.newContext()
  const visiteur = await anon.newPage()
  await visiteur.goto(cadet.url())
  await expect(visiteur.getByRole('heading',{name:'Se connecter'})).toBeVisible()
  await visiteur.goto(base+'/maisons/'+hid)
  await expect(visiteur.getByText('Lignage et membres')).toHaveCount(0)
  const memberReader=await apiLogin(find('solo'))
  const memberReaderState=await memberReader.storageState()
  await anon.addCookies(memberReaderState.cookies)
  await memberReader.dispose()
  await visiteur.goto(cadet.url())
  await expect(visiteur.getByText(/Droit de port reconnu pour la lame/)).toBeVisible()
  expect(await visiteur.content()).not.toMatch(
    /Acte confidentiel de test nobiliaire|Motifs publics · Noblesse de lignage|<[^>]+>Lord de la Maison/,
  )
  await visiteur.goto(base + '/maisons/' + hid)
  await expect(visiteur.getByText('Lady de la Maison', { exact: true })).toBeVisible()
  await visiteur.getByRole('link', { name: /Fondateur numéro 0/ }).click()
  await expect(visiteur.locator('main')).toContainText('Lady')
  await fc.goto(base + '/personnage?onglet=titres')
  await expect(fc.getByText(/Titre féodal · Lady/)).toBeVisible()
  await fc.goto(base + '/personnage')
  await fc.getByRole('link',{name:'Paramètres du personnage',exact:true}).click()
  await fc.getByRole('link',{name:'Modifier mon identité'}).click()
  await fc.getByLabel('Nom du personnage').fill('Alix des Verrières')
  await fc.getByText('Genre, pronoms et affichage du titre', { exact: true }).click()
  await fc.getByLabel('Visibilité de la forme d’adresse').selectOption('privée')
  await fc.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect(fc.getByRole('heading', { level: 1 })).toHaveText('Alix des Verrières')
  await visiteur.reload()
  await expect(visiteur.getByRole('heading', { level: 1 })).toHaveText('Alix des Verrières')
  await expect(visiteur.locator('main')).toContainText('Titulaire de la seigneurie')
  await expect(visiteur.locator('main')).not.toContainText('Lady')
  success(
    'Identité RP en brouillon, Lady fondatrice et changement de visibilité sur la fiche publique',
  )
  await anon.clearCookies()
  await visiteur.goto(base + '/regie/noblesse')
  await expect(visiteur.getByRole('heading', { name: 'Se connecter' })).toBeVisible()
  await fc.goto(base + '/jeu')
  await fc.getByRole('navigation',{name:'Mes raccourcis'}).getByRole('link',{name:'Ma Maison'}).click()
  await fc.getByRole('link',{name:'Conseil',exact:true}).click()
  await expect(fc.getByRole('heading', { name: 'Salle du Conseil', exact: true })).toBeVisible()
  await fc.getByText('Proposer une alliance', { exact: true }).click()
  await fc.getByLabel('Maison partenaire').selectOption('varkhan')
  await fc.getByLabel('Titre du texte').fill('Traité de la bibliothèque')
  await fc.getByLabel('Engagements des deux Maisons').fill('Nos Maisons ouvrent une ambassade commune.')
  await fc.getByRole('button', { name: 'Proposer le traité' }).click()
  await expect(fc.getByRole('heading', { name: 'Traité de la bibliothèque', exact: true })).toBeVisible()
  await fc.getByLabel('Mandataire proposé').selectOption({ index: 1 })
  await fc.getByRole('button', { name: 'Ouvrir le vote du Conseil' }).click()
  await fc.goto(base+'/jeu')
  if (process.env.OUTRECIEL_NAV_VIEWS) {
    await mkdir(process.env.OUTRECIEL_NAV_VIEWS,{recursive:true})
    for (const width of [360,1440]) {
      await fc.setViewportSize({width,height:900})
      await fc.evaluate(()=>document.fonts.ready)
      await sharp(await fc.screenshot({animations:'disabled'})).webp({quality:82}).toFile(join(process.env.OUTRECIEL_NAV_VIEWS,'aujourdhui-'+width+'.webp'))
    }
  }
  await fc.locator('#today-priorities').getByRole('link',{name:'Vote · Traité de la bibliothèque',exact:true}).click()
  await fc.getByRole('button', { name: 'pour', exact: true }).click()
  await expect(fc.getByText(/Votre bulletin actuel · pour/)).toBeVisible()
  const docket = fc.url()
  await fc.goto(base+'/jeu')
  await expect(fc.locator('#today-priorities')).not.toContainText('Traité de la bibliothèque')
  await fc.goto(docket)
  await cadet.goto(base+'/jeu/ma-maison?onglet=gestion')
  await expect(cadet).toHaveURL(base+'/jeu/ma-maison?onglet=compagnons')
  await expect(cadet.getByRole('heading',{name:'Administration',exact:true})).toBeVisible()
  await expect(cadet.getByRole('heading',{name:'Administration seigneuriale'})).toHaveCount(0)
  await expect(cadet.locator('form[action="/action/maison-v54"]')).toHaveCount(0)
  await cadet.goto(base+'/jeu/recherche?q='+encodeURIComponent('Déposition confidentielle sur Ariane'))
  await expect(cadet.getByRole('status')).toContainText('Aucun résultat')
  await cadet.goto(docket)
  await expect(cadet.getByText(/Vous pouvez voter/)).toBeVisible()
  await visiteur.goto(docket)
  await expect(visiteur.getByRole('heading', { name: 'Se connecter' })).toBeVisible()
  await visiteur.goto(base + '/institutions')
  await expect(visiteur.getByRole('heading',{name:'Se connecter'})).toBeVisible()
  await anon.addCookies(memberReaderState.cookies)
  await visiteur.goto(base + '/institutions')
  await expect(visiteur.getByRole('heading', { name: 'Chambre des Guildes' })).toBeVisible()
  await expect(visiteur.locator('main')).not.toContainText('Traité de la bibliothèque')
  await expect(visiteur.getByRole('heading', { name: 'Institutions impériales', level: 1, exact: true })).toBeVisible()
  const cards = visiteur.locator('main a.institution-card')
  await expect(cards).toHaveCount(22)
  expect(new Set(await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')))).size).toBe(22)
  await expect(cards.locator('img.institution-crest')).toHaveCount(22)
  await expect(cards.filter({ hasText: 'Collège impérial de médecine' })).toHaveAttribute('href','/institutions/medecine')
  await expect(visiteur.getByRole('link', { name: 'Armorial des institutions', exact: true })).toHaveAttribute('href', /#institutions$/)
  const guildLink = visiteur.locator('.salon-card').filter({ hasText: 'Guilde des Sciences' })
  await guildLink.click()
  await expect(visiteur.getByRole('heading', { name: 'Guilde des Sciences' })).toBeVisible()
  await expect(visiteur.locator('.salon-head')).toContainText('Que le savoir soit éprouvé')
  await visiteur.getByRole('link', { name: 'Les métiers des Sciences', exact: true }).click()
  await expect(visiteur.locator('article.book')).toContainText('Les métiers des Sciences')
  const activeTab = fc.getByRole('navigation', { name: 'Dans ma Maison', exact: true }).locator('[aria-current]')
  await expect(activeTab).toHaveText('Conseil')
  expect(await activeTab.evaluate(el => [getComputedStyle(el).textDecorationLine, getComputedStyle(el).backgroundColor])).toEqual(['none', 'rgb(38, 59, 81)'])
  success('Salons de l’Imperium, sources des guildes et repère de navigation unique')
  await fc.getByRole('navigation',{name:'Espace joueur'}).getByRole('link',{name:'Vie impériale',exact:true}).click()
  await fc.getByRole('navigation',{name:'Dans la Vie impériale'}).getByRole('link',{name:'Rencontres GN',exact:true}).click()
  const meetingNav=fc.getByRole('navigation',{name:'Dans cette rubrique impériale',exact:true})
  await expect(meetingNav.getByRole('link')).toHaveCount(2)
  await expect(meetingNav.getByRole('link',{name:'À venir',exact:true})).toHaveAttribute('aria-current','page')
  await meetingNav.getByRole('link',{name:'Proposer une rencontre',exact:true}).click()
  await expect(meetingNav.getByRole('link',{name:'Proposer une rencontre',exact:true})).toHaveAttribute('aria-current','page')
  await expect(fc.locator('.meeting-experience')).toHaveCount(2)
  await expect(fc.getByRole('heading',{name:'Les rencontres de salon',exact:true})).toBeVisible()
  await expect(fc.getByRole('heading',{name:'Les rencontres d’aventure',exact:true})).toBeVisible()
  await expect(fc.getByRole('heading',{name:'Le Kit Orga',exact:true})).toBeVisible()
  await expect(fc.locator('.meeting-aura')).toContainText('+5 points d’Aura par personnage participant')
  await expect.poll(()=>fc.locator('.meeting-experience img').evaluateAll(imgs=>imgs.every(el=>(el as HTMLImageElement).naturalWidth>0))).toBe(true)
  await fc.getByText('Tous les formats de rencontre',{exact:true}).click()
  await expect(fc.locator('.meeting-format-category li')).toHaveCount(20)
  await fc.locator('.meeting-format-guide').getByRole('link',{name:'Proposer une rencontre d’aventure',exact:true}).click()
  const picker=fc.locator('#formulaire-rencontre')
  await expect(picker.locator('input[name=experience][value=aventure]')).toBeChecked()
  await expect(picker.getByLabel('Type de rencontre',{exact:true})).toHaveValue('Expédition')
  await expect(picker.locator('input[name=kit]')).toBeChecked()
  await expect(picker.locator('select[name=format] option[value=Bal]')).toHaveCount(0)
  await picker.locator('input[name=experience][value=salon]').check()
  await expect(picker.locator('select[name=format] option[value=Expédition]')).toHaveCount(0)
  await picker.getByLabel('Type de rencontre',{exact:true}).selectOption('Bal')
  await expect(picker.locator('input[name=kit]')).not.toBeChecked()
  await fc.getByText('Préparer une expédition dans le Nexus',{exact:true}).click()
  await expect(fc.locator('#organiser-expedition')).toContainText('deux à six personnages')
  await expect(fc.locator('#organiser-expedition')).toContainText('Carnet d’exploration individuelle')
  expect(await fc.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await meetingNav.getByRole('link',{name:'À venir',exact:true}).click()
  await fc.getByRole('navigation',{name:'Mes rencontres personnelles'}).getByRole('link',{name:'Saison mondaine et invitations',exact:true}).click()
  await fc.getByText('Organiser une réception', {exact:true}).click()
  await fc.getByLabel('Type de réception').selectOption('Banquet diplomatique')
  await fc.getByLabel('Nom de la réception').fill('Banquet des deux Maisons')
  await fc.getByLabel('Date et heure de Bruxelles').fill('2040-06-02T18:00')
  await fc.getByLabel('Carton d’invitation').fill('Nous vous attendons pour dîner.')
  await fc.getByLabel('Lieu et consignes pratiques').fill('Salon des cartes, entrée latérale.')
  await fc.getByRole('button',{name:'Créer la réception'}).click()
  // The six player accounts used by this journey are read from their own logged-in browser profiles.
  await cadet.goto(base+'/jeu')
  const guestNom=await cadet.locator('.player-account summary').innerText()
  await fc.getByLabel('Inviter un personnage').selectOption({label:guestNom})
  await fc.getByRole('button',{name:'Envoyer le carton'}).click()
  await cadet.goto(base+'/jeu')
  await cadet.getByRole('link',{name:'Invitation · Banquet des deux Maisons'}).click()
  await expect(cadet.locator('main')).toContainText('Banquet des deux Maisons')
  await expect(cadet.locator('main')).not.toContainText('Salon des cartes, entrée latérale.')
  await cadet.getByRole('button',{name:'Accepter',exact:true}).click()
  await expect(cadet.locator('main')).toContainText('Salon des cartes, entrée latérale.')
  await cadet.getByRole('button',{name:'Décliner',exact:true}).click()
  await expect(cadet.locator('main')).not.toContainText('Salon des cartes, entrée latérale.')
  success('Banquet diplomatique : invitation et accès au lieu privé selon la réponse')
  success('Traité depuis le terminal, scrutin privé personnel et Cour impériale publique')
  // Continue with the Maison and the award actually created by the foundation journey above.
  await pool().query("INSERT INTO eco_buildings(fief,kind,active_from,damaged,source) VALUES('acc-aulneve','fortification',1,true,'Ouvrage endommagé de recette')")
  await sp.goto(base+'/regie')
  await sp.getByRole('link',{name:'Économie des Maisons',exact:true}).click()
  await sp.getByRole('link',{name:'Simuler l’ouverture du cycle 1'}).click()
  await expect(sp.getByRole('heading',{name:'Bilan à blanc · cycle 1'})).toBeVisible()
  expect((await pool().query('SELECT * FROM eco_cycles')).rowCount).toBe(0)
  await sp.getByRole('button',{name:'Ouvrir le cycle 1'}).click()
  const mobileIntendance = await browser.newContext({
    storageState: await fc.context().storageState(),
    viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1, hasTouch: true,
  })
  const intendant = await mobileIntendance.newPage()
  intendant.on('pageerror', error => errors.push(error.message))
  await intendant.goto(base+'/jeu/ma-maison?onglet=intendance')
  await intendant.getByRole('link',{name:'Intendance et dépôts'}).click()
  await expect(intendant.getByRole('heading',{name:'Aulnève'})).toBeVisible()
  await expect(intendant.locator('section').filter({has:intendant.getByRole('heading',{name:'Trésor de la Maison'})})).toContainText('10')
  await expect(intendant.getByRole('heading',{name:'Ma bourse'})).toHaveCount(0)
  await intendant.goto(base+'/jeu/intendance?vue=personnel')
  await assertCompactHeading(intendant,'Avoirs personnels')
  await expect(intendant.locator('section').filter({has:intendant.getByRole('heading',{name:'Ma bourse'})})).toContainText('3')
  await intendant.goto(base+'/jeu/intendance')
  await intendant.getByLabel('Fief de retrait').selectOption('acc-aulneve')
  await intendant.getByLabel('Matière de secours').selectOption('V')
  await intendant.getByLabel('Quantité et prix').selectOption('1')
  await intendant.getByRole('button',{name:'Acheter au secours impérial'}).click()
  await expect(intendant.getByText('Encore disponibles ce cycle · 1 V et 2 A.')).toBeVisible()
  await intendant.getByText('Préparer un projet',{exact:true}).click()
  await intendant.getByLabel('Ouvrage et coût').selectOption('réparer/fortification')
  await intendant.getByRole('button',{name:'Inscrire le projet'}).click()
  await expect(intendant.getByText(/Projet · Réparation · fortification · préparé/)).toBeVisible()
  await intendant.goto(base+'/jeu/intendance')
  await capture(intendant,'14-intendance')
  if(process.env.OUTRECIEL_CAPTURES) await sharp(await intendant.screenshot({fullPage:true,animations:'disabled'}))
    .webp({quality:82}).toFile(join(process.env.OUTRECIEL_CAPTURES,'intendance-mobile-complete.webp'))
  // A second dated depot in Meros, granted after opening, makes a local journey possible.
  await pool().query("UPDATE fiefs SET holder=$1,controller=$1 WHERE id='ronce'",[hid])
  await pool().query("INSERT INTO eco_world_records VALUES('ronce',$1,now(),'Titre de recette','Industriel')",[hid])
  const ouvrirConvois = async () => {
    await intendant.locator('.palace-navigation-3 details:not([open]) > summary').click()
    await intendant.getByRole('navigation',{name:'Dans l’intendance'}).getByRole('link',{name:'Convois',exact:true}).click()
  }
  await ouvrirConvois()
  await intendant.getByText('Départ · Aulnève · système Meros',{exact:true}).click()
  const freightForm=intendant.locator('details[open] form')
  await freightForm.getByLabel('Dépôt d’arrivée').selectOption('ronce')
  await freightForm.getByLabel(/Vivres/).fill('1')
  await freightForm.getByRole('button',{name:'Réserver le convoi pour 1 C'}).click()
  await expect(intendant.getByText('Cycle 1 · préparé · 1 V')).toBeVisible()
  await cadet.goto(base+'/jeu/intendance')
  await expect(cadet.getByRole('heading',{name:'Trésor de la Maison'})).toHaveCount(0)
  await cadet.getByRole('link',{name:'Mes avoirs personnels'}).click()
  await expect(cadet.getByRole('heading',{name:'Ma bourse'})).toBeVisible()
  await expect(cadet.getByRole('heading',{name:'Trésor de la Maison'})).toHaveCount(0)
  await cadet.getByRole('link',{name:'Bourse des matières',exact:true}).click()
  await expect(cadet.getByRole('heading',{name:'Bourse des matières'})).toBeVisible()
  await intendant.locator('.palace-navigation-3 details:not([open]) > summary').click()
  await intendant.getByRole('navigation',{name:'Dans l’intendance'}).getByRole('link',{name:'Bourse des matières',exact:true}).click()
  await intendant.getByText('Aulnève · Alliages · 2 disponibles',{exact:true}).click()
  const saleForm=intendant.locator('details[open] form')
  await saleForm.getByLabel('Unités dans le lot').fill('1')
  await saleForm.getByLabel('Prix du lot en crédits').fill('2')
  await saleForm.getByRole('button',{name:'Publier l’offre ferme'}).click()
  await cadet.reload()
  await cadet.getByLabel('Compte payeur').selectOption('personnage')
  await cadet.getByRole('button',{name:'Acheter ce lot pour 2 C'}).click()
  await expect(cadet.getByText('Aucune offre ferme en cours.')).toBeVisible()
  await cadet.getByRole('link',{name:'Mes avoirs personnels',exact:true}).click()
  await expect(cadet.locator('section').filter({has:cadet.getByRole('heading',{name:'Ma bourse'})})).toContainText('1 crédit personnel')
  await expect(cadet.getByText(/Aulnève · Alliages · 1 disponible/)).toBeVisible()
  success('Vente ferme de la Maison, achat personnel et remise au même dépôt depuis les Comptoirs')
  await anon.clearCookies()
  await visiteur.goto(base+'/jeu/intendance')
  await expect(visiteur.getByRole('heading',{name:'Se connecter'})).toBeVisible()
  await sp.getByRole('button',{name:'Geler le cycle 1'}).click()
  await sp.getByRole('link',{name:'Simuler la clôture du cycle 1'}).click()
  await sp.getByRole('button',{name:'Publier le bilan du cycle 1'}).click()
  await sp.getByRole('link',{name:'Simuler l’ouverture du cycle 2'}).click()
  await sp.getByRole('button',{name:'Ouvrir le cycle 2'}).click()
  await intendant.goto(base+'/jeu/intendance')
  await expect(intendant.getByText('Ouvrages · fortification en service.')).toBeVisible()
  await ouvrirConvois()
  await expect(intendant.getByText('Remise complète au cycle 1.')).toBeVisible()
  await mobileIntendance.close()
  success('Intendance mobile, bourses distinctes, secours, réparation et publication au cycle suivant')
  success('Affrètement mobile, séquestre du fret et remise du convoi local à la clôture')
  await anon.close()
  success('Quatre nobles, deux membres de suite et confidentialité du motif sur une fiche publique')
  await testIllustratedRevision(browser,base)
  success('Révision illustrée d’un passage depuis le téléphone, image privée à la relecture puis publiée dans le livre')
  await testCreditVerification(browser,base)
  success('Lettre de crédit · couverture sur mobile pour le vérificateur désigné et refus pour un autre compte')
  await testPossessions(browser,base)
  success('Possessions · QR sans révélation prématurée et vente privée encaissée une seule fois après acceptation mobile')
  await fc.goto(base + '/personnage')
  const publicCard = fc.getByRole('link', { name: 'Voir ma fiche publique' })
  const characterHref = await publicCard.getAttribute('href')
  expect(characterHref).toBeTruthy()
  await stopTestServer()
  await startTestServer()
  await fc.goto(base + '/personnage')
  await expect(publicCard).toHaveAttribute('href', characterHref!)
  await publicCard.click()
  await expect(fc.locator('main')).toContainText('Alix des Verrières')
  await m.goto(base + '/atlas/acc-aulneve')
  await expect(m.locator('main')).toContainText('La Citadelle rouge')
  success('Après redémarrage du serveur, la session, le personnage et le palais publié restent accessibles')
  expect(errors).toEqual([])
  await writeFile(dir + '/résultats.json', JSON.stringify(results, null, 2))
} finally {
  await Promise.all(contexts.map((c) => c.dispose()))
  await browser.close()
  await stopTestServer()
  await closeTestPool(pool())
  await cluster.stop()
  await rm(local, { recursive: true, force: true })
}
