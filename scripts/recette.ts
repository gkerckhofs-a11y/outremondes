import sharp from 'sharp'
import { chromium, expect, request, type APIRequestContext } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { TOTP } from 'otpauth'
import { freePort, startCluster } from '../tests/cluster'
import { migrate, seed } from '../lib/setup'
import { pool } from '../lib/db'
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
try {
  await migrate()
  await seed()
  const files = (await readdir(local)).filter((x) => x.startsWith('comptes-test-')).sort()
  const accounts: Account[] = JSON.parse(await readFile(join(local, files.at(-1)!), 'utf8'))
  const find = (name: string) => accounts.find((a) => a.email === name + '@outremondes.test')!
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
  for (const page of [p, m]) page.on('pageerror', (e) => errors.push(e.message))
  await p.goto(base)
  await expect(p.getByRole('heading', { name: 'Les Complaintes d’Outreciel' })).toBeVisible()
  expect(await p.locator('.house-row .house-cell').count()).toBe(6)
  await p.screenshot({ path: dir + '/portail-ordinateur.png', fullPage: true })
  await m.goto(base)
  await expect(m.getByRole('link', { name: 'Rejoindre l’Imperium' })).toBeVisible()
  expect(await m.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
  await m.screenshot({ path: dir + '/portail-mobile.png', fullPage: true })
  await p.keyboard.press('Tab')
  await expect(p.getByText('Aller au contenu')).toBeFocused()
  await p.goto(base + '/regles')
  expect(await p.locator('.listing a').count()).toBe(7)
  await p.goto(base + '/regles/regles-i')
  await expect(p.getByRole('heading', { level: 1, name: /Débuter/ })).toBeVisible()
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
  await p.goto(base + '/regles/regles-viii')
  await expect(p.getByText('Page indisponible')).toBeVisible()
  await p.goto(base + '/atlas')
  await expect(p.getByRole('heading', { name: 'L’Atlas d’Outreciel' })).toBeVisible()
  await expect(p.locator('main')).toContainText('Portes du Ciel')
  expect(await p.locator('.atlas-map line').count()).toBe(12)
  await p.goto(base + '/atlas/systemes/meros')
  await expect(p.getByRole('link', { name: /Ronce/ })).toBeVisible()
  await p.goto(base + '/bibliotheque/lignages/valdrenn')
  await expect(p.getByRole('heading', { name: 'Lignage de la Maison Valdrenn' })).toBeVisible()
  await p.getByRole('link', { name: 'Yselle I Valdrenn', exact: true }).first().click()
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
    password = 'Un-compte-de-test-2026'
  await m.goto(base + '/maisons/valdrenn')
  await expect(m.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Maison Valdrenn')
  await expect(m.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    base + '/maisons/valdrenn',
  )
  await m.getByRole('link', { name: /Créer mon compte pour candidater/ }).click()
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
  await p.getByLabel(/Votre message au recruteur/).fill('Prêt à rejoindre la cour.')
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
  await rp.getByRole('button', { name: 'Proposer une place' }).click()
  await p.reload()
  await p.getByRole('button', { name: 'Confirmer ma place' }).click()
  await p.getByLabel('Nom du personnage').fill('Ariane de Meros')
  await p.getByRole('combobox', { name: /Genre du personnage/ }).selectOption('autre')
  await p.getByLabel(/Autodésignation si/).fill('Identité personnelle de recette')
  await p.getByLabel(/Pronoms du personnage/).fill('Pronom privé de recette')
  await p.getByLabel('Forme d’adresse des titres').selectOption('masculine')
  await p.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
  await expect(p.getByLabel(/Autodésignation si/)).toHaveValue('Identité personnelle de recette')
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
  await sp.goto(base + '/regie')
  await sp.locator('#fiches details summary').filter({ hasText: 'Ariane de Meros' }).click()
  await sp.getByRole('button', { name: 'Approuver la fiche' }).click()
  await p.goto(base + '/jeu')
  await expect(p.getByRole('heading', { name: 'Ariane de Meros' })).toBeVisible()
  await p.screenshot({ path: dir + '/terminal.png', fullPage: true })
  await p.goto(base + '/personnage')
  await p.getByRole('link', { name: 'Voir ma fiche publique' }).click()
  expect(await p.content()).not.toMatch(
    /Rumeur privée|Identité personnelle de recette|Pronom privé de recette/,
  )
  await expect(p).toHaveTitle(/Outreciel/)
  success(
    'Inscription mobile, confirmation sur un second appareil, candidature, quatre étapes de fiche et terminal personnel',
  )
  await p.goto(base + '/personnage')
  await p.getByText('Déclarer ou actualiser ma situation', { exact: true }).click()
  await p.getByLabel('Situation déclarée').selectOption('EXTERNAL_NOBLE')
  await p.getByLabel('Lignage extérieur').selectOption('sereim')
  await p
    .getByLabel('Provenance RP et référence à examiner')
    .fill('Déposition confidentielle sur Ariane')
  await p.getByLabel(/Je consens à présenter/).check()
  await p.getByRole('button', { name: 'Enregistrer ma déclaration' }).click()
  await p.goto(base + '/jeu')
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
  await expect(p.getByText(/Droit de port reconnu pour la lame/)).toBeVisible()
  expect(await p.content()).not.toContain('Déposition confidentielle sur Ariane')
  success(
    'Noble extérieur en régie, admission indépendante de la Maison d’accueil et motif confidentiel',
  )
  const founder = await apiLogin(find('fondateur')),
    fc = await pageFor(founder)
  await fc.goto(base + '/fondation')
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
  await fc.getByLabel('Couleur de la quatrième figure').selectOption('Argent')
  await fc.getByLabel('Fond céleste').selectOption('Orbites')
  const designBefore = await fc.locator('input[name="composition"]').inputValue()
  expect(JSON.parse(designBefore).charge).toBe('Griffon')
  expect(JSON.parse(designBefore).studio.companion).toBe('Chêne arraché')
  expect(JSON.parse(designBefore).studio.third.charge).toBe('Nef solaire')
  expect(JSON.parse(designBefore).studio.fourth.charge).toBe('Licorne')
  await expect(fc.getByRole('link', { name: /Exporter le blason/ })).toHaveAttribute(
    'href',
    /^data:image\/svg/,
  )
  const exportBefore = await fc
    .getByRole('link', { name: /Exporter le blason/ })
    .getAttribute('href')
  expect(decodeURIComponent(exportBefore!)).not.toContain('/art/armorial/')
  await fc.getByRole('button', { name: 'Continuer vers l’allégeance' }).click()
  await fc.getByLabel('Maison ducale protectrice').selectOption('valdrenn')
  await fc.getByRole('button', { name: 'Ouvrir le projet de Maison' }).click()
  await expect(fc).toHaveURL(/\/fondation\/[0-9a-f-]+/)
  const houseURL = new URL(fc.url()),
    hid = houseURL.pathname.split('/').at(-1)!
  await fc.goto(base + '/fondation/' + hid + '?etape=1')
  expect(JSON.parse(await fc.locator('input[name="composition"]').inputValue())).toEqual(
    JSON.parse(designBefore),
  )
  await expect(fc.getByRole('link', { name: /Exporter le blason/ })).toHaveAttribute(
    'href',
    exportBefore!,
  )
  await fc.goto(houseURL.href)
  success('Armorial gravé, placements automatiques en diagonale, couleurs inversées et quatre quartiers indépendants enregistrés puis rouverts')
  await fc.getByLabel('Nom de famille ou de lignage').fill('Lignée des Veilleurs')
  await fc.getByLabel('Histoire des origines').fill('Archives de Meros')
  await fc.getByRole('button', { name: 'Enregistrer et continuer' }).click()
  await expect(fc.getByRole('heading', { name: 'Les compagnons' })).toBeVisible()
  await fc.getByRole('link', { name: '1. Identité' }).click()
  const customImage = await sharp({
    create: { width: 64, height: 64, channels: 3, background: '#43335a' },
  })
    .png()
    .toBuffer()
  await fc.locator('input[name="image"]').setInputFiles({
    name: 'blason-original.png',
    mimeType: 'image/png',
    buffer: customImage,
  })
  await fc.getByLabel(/Je dispose des droits de diffusion/).check()
  await fc.getByRole('button', { name: 'Enregistrer l’image' }).click()
  await expect(fc.getByText('Blason importé en attente de relecture.')).toBeVisible()
  await sp.goto(base + '/regie')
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
  await fc.goto(base + houseURL.pathname + '?etape=5')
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
      complément: 'HERALDIQUE',
      rumeur1: 'A',
      rumeur2: 'B',
      rumeur3: 'C',
      cercle1: 'Régie',
      cercle2: 'Maison',
      cercle3: 'Public RP',
    })
  }
  await sp.goto(base + '/regie')
  for (let i = 0; i < 6; i++) {
    const detail = sp.locator('#fiches details').filter({ hasText: 'Fondateur numéro ' + i })
    await detail.locator('summary').click()
    await detail.getByRole('button', { name: 'Approuver la fiche' }).click()
  }
  await fc.goto(base + houseURL.pathname + '?etape=6')
  expect(await fc.locator('input[name="membres"]:checked').count()).toBe(6)
  const claimants = fc.locator('input[name="nobles"]')
  expect(await claimants.count()).toBe(4)
  for (const c of await claimants.all()) await c.check()
  await fc.getByRole('button', { name: 'Soumettre le dossier' }).click()
  await sp.goto(base + '/regie')
  const proof = sp.locator('#fondations details').filter({ hasText: '6 fiches' })
  await proof.locator('summary').click()
  await proof.getByLabel('Premier fief').selectOption('ronce')
  await proof.getByRole('button', { name: 'Reconnaître la Maison' }).click()
  for (const [i, g] of pages.entries()) {
    await g.goto(base + '/jeu')
    await expect(g.getByText('Préparation de la campagne')).toBeVisible()
    await expect(g.getByText(/Fief ancestral · Ronce/)).toBeVisible()
    await expect(
      g.getByText(
        i < 4 ? /Droit de port reconnu pour la lame/ : /Aucun droit de port nobiliaire reconnu/,
      ),
    ).toBeVisible()
  }
  await sp.goto(base + '/regie')
  await sp.locator('#actes summary').filter({ hasText: 'reconnaissance' }).click()
  await expect(sp.locator('#actes details[open]').getByText(/Hommage version 1/)).toBeVisible()
  success(
    'Fondation, cinq liens individuels, hommage, six fiches distinctes, investiture de Ronce et six terminaux',
  )
  await fc.goto(base + '/jeu/ma-maison')
  await fc.getByText('Publication et recrutement de la Maison').click()
  await fc.getByLabel('Publier la Maison dans l’annuaire.').check()
  await fc.getByRole('button', { name: 'Enregistrer les préférences' }).click()
  await fc.goto(base + '/jeu/ma-maison')
  await fc.getByText('Personnaliser le premier fief', { exact: true }).click()
  await fc.getByLabel('Capitale', { exact: true }).fill('Camp de l’Aube')
  await fc.getByLabel('Palais', { exact: true }).fill('La Citadelle rouge')
  await fc
    .getByLabel('Récit du fief', { exact: true })
    .fill('Les Veilleurs ont dressé le premier camp.')
  await fc.getByRole('button', { name: 'Soumettre à la régie' }).click()
  await m.goto(base + '/atlas/ronce')
  await expect(m.locator('main')).not.toContainText('La Citadelle rouge')
  await sp.goto(base + '/regie')
  await sp.getByText(/Proposition pour ronce/).click()
  await sp.getByLabel('Examen du canon et des droits').fill('Noms et récit validés.')
  await sp.getByRole('button', { name: 'Publier cette version' }).click()
  await m.reload()
  await expect(m.locator('main')).toContainText('La Citadelle rouge')
  success('Premier fief tiré, investiture et publication de la capitale et du palais dans l’Atlas')
  const cadet = pages[1]
  await cadet.goto(base + '/personnage')
  await cadet.getByRole('link', { name: 'Voir ma fiche publique' }).click()
  const anon = await browser.newContext()
  const visiteur = await anon.newPage()
  await visiteur.goto(cadet.url())
  await expect(visiteur.getByText(/Droit de port reconnu pour la lame/)).toBeVisible()
  expect(await visiteur.content()).not.toMatch(
    /Acte confidentiel de test nobiliaire|Motifs publics · Noblesse de lignage|<[^>]+>Lord de la Maison/,
  )
  await visiteur.goto(base + '/maisons/' + hid)
  await expect(visiteur.getByText('Lady de la Maison', { exact: true })).toBeVisible()
  await visiteur.getByRole('link', { name: /Fondateur numéro 0/ }).click()
  await expect(visiteur.locator('main')).toContainText('Lady')
  await fc.goto(base + '/jeu')
  await expect(fc.getByText(/Titre féodal · Lady/)).toBeVisible()
  await fc.goto(base + '/personnage')
  await fc.getByLabel('Visibilité de la forme d’adresse').selectOption('privée')
  await fc.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await visiteur.reload()
  await expect(visiteur.locator('main')).toContainText('Titulaire de la seigneurie')
  await expect(visiteur.locator('main')).not.toContainText('Lady')
  success(
    'Identité RP en brouillon, Lady fondatrice et changement de visibilité sur la fiche publique',
  )
  await visiteur.goto(base + '/regie/noblesse')
  await expect(visiteur.getByRole('heading', { name: 'Se connecter' })).toBeVisible()
  await anon.close()
  success('Quatre nobles, deux membres de suite et confidentialité du motif sur une fiche publique')
  expect(errors).toEqual([])
  await writeFile(dir + '/résultats.json', JSON.stringify(results, null, 2))
} finally {
  await Promise.all(contexts.map((c) => c.dispose()))
  await browser.close()
  if (server && !server.killed) server.kill('SIGTERM')
  await pool().end()
  await cluster.stop()
  await rm(local, { recursive: true, force: true })
}
