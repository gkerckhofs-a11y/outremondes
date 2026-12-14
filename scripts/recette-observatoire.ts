import { chromium, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

const check = expect.configure({ timeout: 20_000 })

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
