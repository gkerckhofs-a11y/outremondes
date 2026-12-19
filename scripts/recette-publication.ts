import { chromium, expect, type Locator, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

async function imageChargee(image: Locator) {
  // Le panoramique de l’Atlas reste animé pendant toute la visite.
  await image.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}))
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
  expect(await image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThanOrEqual(1024)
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
  const auth = Boolean(process.env.OUTRECIEL_RECETTE_SESSION)
  if (!auth) {
    await expect(page.locator('a[href^="/carte"]')).toHaveCount(0)
    const r=await page.request.get(new URL('/carte?monde='+id,base).href,{maxRedirects:0})
    expect([303,307,308]).toContain(r.status())
    expect(r.headers().location).toContain('/connexion')
    return
  }
  await page.getByRole('link', { name: 'Situer ' + nom + ' dans la Salle de guerre' }).click()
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
      const session=process.env.OUTRECIEL_RECETTE_SESSION
      if(session)await page.context().addCookies([{name:'om_session',value:session,url:base}])
      await verifierAtlas(page, base, 'ronce', 'Ronce')
      await verifierAtlas(page, base, 'acc-aulneve', 'Aulnève')
      await verifierFresque(page,base)
      if(!session) expect((await page.request.get(base+'/bibliotheque/ecritures',{maxRedirects:0})).headers().location).toContain('/connexion')
      await page.close()
      console.log((session?'Paysages, ressources, aller-retour Carte–Atlas et fresque vérifiés à ':'Paysages, fresque publique et accès réservé aux Écritures vérifiés à ') + width + ' px.')
    }
  } finally {
    await browser.close()
  }
}
