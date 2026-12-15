import { chromium, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { atlasTabs } from '../lib/atlas-routes'
import { systems } from '../lib/gate-network'

const check = expect.configure({ timeout: 20_000 })

export async function verifierCarteStellaire(page: Page, joueur: boolean) {
  const shell = page.locator('main.observatory-shell')
  await check(shell.locator('canvas#scene')).toBeVisible()
  await check(shell.locator('#mapName')).toHaveText('Les Portes du Ciel')
  await check(shell.locator('#markers .node')).toHaveCount(systems.length)
  const noms = await shell.locator('#markers .node span').allTextContents()
  expect(noms.sort()).toEqual(systems.map(s => s.name).sort())
  await check(shell.locator('#home')).toHaveAttribute('href', joueur ? '/jeu' : '/')
  const onglets = joueur ? atlasTabs : atlasTabs.filter(([id]) => ['carte', 'mondes', 'voyages'].includes(id))
  const nav = shell.locator('#atlas-nav')
  await check(nav.getByRole('link')).toHaveCount(onglets.length)
  for (const [id, , href] of onglets) {
    // Les joueurs voyagent dans l’Atlas 3D ; le réseau public reste consultable.
    const destination = joueur && id === 'voyages' ? '/jeu/voyages' : href
    await check(nav.locator('a[href="' + destination + '"]')).toBeVisible()
  }
  await check(nav.locator('#atlas')).toHaveAttribute('aria-current', 'page')
  await check(shell.locator('#classique')).toHaveAttribute('href', '/atlas?vue=classique')
  if (!joueur) {
    await check(shell.locator('a[href^="/jeu"], a[href^="/carte"]')).toHaveCount(0)
    await check(shell.locator('#astrolabe')).toBeHidden()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

export async function ouvrirAtlasClassique(page: Page, base: string) {
  await verifierCarteStellaire(page, true)
  await page.locator('main.observatory-shell #classique').click()
  await check(page).toHaveURL(new URL('/atlas?vue=classique', base).href)
  await check(page.locator('.atlas-map')).toBeVisible()
}

export async function verifierObservatoire(page: Page, base: string) {
  const shell = page.locator('main.observatory-shell')
  const fiche = shell.locator('#sheet')
  async function verifierMonde(id: string, nom: string) {
    await check(shell.locator('#story #title')).toHaveText(nom)
    await check(shell.locator('#ribbon .chip[aria-current="true"]')).toHaveText(nom)
    await check(fiche).toHaveAttribute('href', '/atlas/' + id)
    await check(shell.locator('#astrolabe')).toBeHidden()
    await check(page).toHaveURL(url => url.searchParams.get('monde') === id)
  }

  await page.goto(new URL('/atlas', base).href, { waitUntil: 'domcontentloaded' })
  await verifierCarteStellaire(page, false)
  await shell.locator('#markers .node').filter({ hasText: /^Meros$/ }).click()
  await check(shell.locator('#mapName')).toHaveText('Système de Meros')
  await shell.locator('#markers .node').filter({ hasText: /^Ronce$/ }).click()
  await verifierMonde('ronce', 'Ronce')
  await shell.locator('#mondes').click()
  await check(page.locator('.atlas-catalogue-grid')).toBeVisible()

  // Les anciens liens directs de l’Observatoire doivent toujours ouvrir la bonne planète.
  await page.goto(new URL('/atlas?vue=observatoire&monde=ronce', base).href, {
    waitUntil: 'domcontentloaded',
  })
  await verifierMonde('ronce', 'Ronce')
  await check(shell.locator('canvas#scene')).toBeVisible()
  await shell.locator('#ribbon .chip').filter({ hasText: /^Aulnève$/ }).click()
  await verifierMonde('acc-aulneve', 'Aulnève')
  await shell.locator('#up').click()
  await check(shell.locator('#mapName')).toHaveText('Système de Meros')
  await check(page).toHaveURL(url => url.searchParams.get('systeme') === 'meros')
  await shell.locator('#markers .node').filter({ hasText: /^Ronce$/ }).click()
  await verifierMonde('ronce', 'Ronce')
  await fiche.click()
  await check(page).toHaveURL(new URL('/atlas/ronce', base).href)
  await check(page.getByRole('heading', { level: 1, name: 'Ronce', exact: true })).toBeVisible()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Indiquer l’URL de la version à vérifier.')
  const base = new URL(process.argv[2]).origin
  const proxy = process.env.OUTRECIEL_RECETTE_PROXY
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    proxy: proxy ? { server: proxy } : undefined,
  })
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: width === 390 ? 'reduce' : 'no-preference',
      })
      try {
        await verifierObservatoire(page, base)
        console.log('Observatoire public, ruban, système et fiche classique vérifiés à ' + width + ' px.')
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
}
