import { chromium, expect, type Locator, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

async function imageChargee(image: Locator) {
  await image.scrollIntoViewIfNeeded()
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate(node => {
    const img = node as HTMLImageElement
    return img.complete && img.naturalWidth > 0 && img.naturalHeight > 0
  })).toBe(true)
}

export async function verifierFresque(page: Page, base: string) {
  await page.goto(new URL('/bibliotheque/monde-9/p13', base).href)
  await expect(page.getByRole('heading', { name: /Le premier pain/i })).toBeVisible()
  const image = page.locator('figure.world-fresco img')
  await expect(image).toHaveCount(1)
  await expect(image).toHaveAttribute('src', '/art/chroniques/premier-pain-du-duc.webp')
  await imageChargee(image)
}

async function verifierAtlas(page: Page, base: string, id: string, nom: string) {
  const fiche = new URL('/atlas/' + id, base)
  await page.goto(fiche.href)
  await expect(page.getByRole('heading', { name: nom, level: 1 })).toBeVisible()
  const image = page.getByRole('img', { name: new RegExp('^Paysage.*' + nom) })
  await imageChargee(image)
  const paysage = new URL((await image.getAttribute('src'))!, base).pathname
  expect(paysage).toBe('/planche/paysage/' + id)
  const ressources = page.getByRole('heading', { name: 'Ressources répertoriées' })
  const description = (await ressources.locator('+ p').innerText()).trim()
  expect(description.length).toBeGreaterThan(0)
  await page.getByRole('link', { name: 'Situer ' + nom + ' sur la carte de guerre' }).click()
  expect(new URL(page.url()).searchParams.get('monde')).toBe(id)
  await expect(page.getByRole('heading', { name: nom, level: 2 })).toBeVisible()
  await expect(page.getByText(description, { exact: true })).toBeVisible()
  const lien = page.getByRole('link', { name: 'Voir ' + nom + ' dans l’Atlas' })
  const vignette = lien.locator('img')
  await imageChargee(vignette)
  expect(new URL((await vignette.getAttribute('src'))!, base).pathname).toBe(paysage)
  await lien.click()
  await expect(page).toHaveURL(fiche.href)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Indiquer l’URL de la version à vérifier.')
  const base = new URL(process.argv[2]).origin
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined })
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await verifierAtlas(page, base, 'ronce', 'Ronce')
      await verifierAtlas(page, base, 'acc-aulneve', 'Aulnève')
      await verifierFresque(page, base)
      await page.close()
      console.log('Paysages, ressources, aller-retour Carte–Atlas et fresque vérifiés à ' + width + ' px.')
    }
  } finally {
    await browser.close()
  }
}
