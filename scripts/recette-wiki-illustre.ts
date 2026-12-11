import { expect, type Browser, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import sharp from 'sharp'
import { passwordHash } from '../lib/auth'
import { pool } from '../lib/db'
import { wikiPassages } from '../lib/wiki-passages'
import { makeFixtureActor } from '../tests/campagne-terrestre'

export async function testIllustratedRevision(browser: Browser, base: string) {
  const author = await makeFixtureActor('valdrenn','Gardienne des Cérémonials',['PROTOCOLE'])
  const coauthor = await makeFixtureActor('valdrenn','Gardien des Cérémonials associé',['PROTOCOLE'])
  const illustrator = await makeFixtureActor('valdrenn','Illustratrice de Solance',['ARTS'])
  const member = await makeFixtureActor('valdrenn','Lecture du cérémonial')
  const reviewer = await makeFixtureActor('valdrenn','Relecture du cérémonial')
  await pool().query("UPDATE people SET profession='GARDIEN_CEREMONIALS' WHERE account=ANY($1::uuid[])", [[author.id, coauthor.id]])
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'illustrer','arts')",[illustrator.id])
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives')",[reviewer.id])
  const open = async (id?: string) => {
    const ctx = await browser.newContext({baseURL:base,viewport:{width:390,height:844}})
    if (id) {
      const password = randomBytes(18).toString('base64url')
      await pool().query('UPDATE accounts SET hash=$2 WHERE id=$1',[id,await passwordHash(password)])
      const res = await ctx.request.post('/action/connexion',{headers:{origin:base,accept:'application/json'},form:{email:id+'@example.test',password}})
      expect((await res.json()).ok).toBe(true)
    }
    const page = await ctx.newPage()
    page.setDefaultTimeout(8000)
    return page
  }
  const writer = await open(author.id), coWriter = await open(coauthor.id),
    artist = await open(illustrator.id), proof = await open(reviewer.id), guest = await open(), reader = await open(member.id)
  try {
    const passage = wikiPassages.find(p => p.skill === 'PROTOCOLE')!
    const record = async (page: Page) => {
      const entry = page.locator('details.record').filter({ hasText: passage.heading })
      if (!(await entry.evaluate((el: HTMLDetailsElement) => el.open))) await entry.locator('summary').first().click()
      return entry
    }
    await writer.goto('/bibliotheque/wiki/protocole')
    await writer.getByRole('link',{name:passage.heading}).click()
    await writer.getByRole('link',{name:'Proposer une révision du passage'}).click()
    const body = writer.getByRole('textbox',{name:'Texte',exact:true})
    await expect(body).toHaveValue(passage.original)
    await body.fill('Le pain est présenté aux convives.\n\nLa duchesse salue la convoyeuse.')
    await writer.getByRole('button',{name:'Garder en brouillon'}).click()
    await (await record(writer)).locator('select[name="coauteur"]').selectOption(coauthor.person)
    await writer.getByRole('button',{name:'Inviter à cosigner'}).click()
    await (await record(writer)).locator('select[name="illustrateur"]').selectOption(illustrator.person)
    await writer.getByRole('button',{name:'Inviter à déposer des fresques'}).click()
    await expect(writer.getByRole('button',{name:'Signer et soumettre cette version'})).toHaveCount(0)
    await artist.goto('/bibliotheque/contribuer')
    await (await record(artist)).getByRole('button',{name:'Ajouter une fresque'}).click()
    const png = await sharp({create:{width:8,height:8,channels:3,background:'#345283'}}).png().toBuffer()
    await artist.getByLabel('Fichier image').setInputFiles({name:'scene.png',mimeType:'image/png',buffer:png})
    await artist.getByLabel('Titre de la fresque').fill('Le banquet de Meros')
    await artist.getByLabel('Crédit ou provenance').fill('Atelier des Verrières')
    await artist.getByLabel('Description de l’image pour l’accessibilité').fill('Une étude bleue pour le banquet')
    await artist.getByLabel(/Après le paragraphe/).fill('1')
    await artist.getByRole('button',{name:'Signer et déposer les fresques'}).click()
    const imagePath = '/illustrations/' + passage.id + '/1/1'
    expect((await guest.request.get(imagePath)).status()).toBe(404)
    await coWriter.goto('/bibliotheque/contribuer')
    await (await record(coWriter)).getByRole('button',{name:'Signer cette version'}).click()
    await writer.goto('/bibliotheque/contribuer')
    await (await record(writer)).getByRole('button',{name:'Signer et soumettre cette version'}).click()
    await proof.goto('/bibliotheque/contribuer')
    const submitted = await record(proof)
    await expect(submitted.getByRole('img',{name:'Une étude bleue pour le banquet'})).toBeVisible()
    expect((await proof.request.get(imagePath)).headers()['content-type']).toBe('image/webp')
    await submitted.getByRole('button',{name:'Valider et publier'}).click()
    await guest.goto('/bibliotheque/monde-9/p34')
    await expect(guest).toHaveURL(/\/bibliotheque\/monde-9\/p34$/u)
    await expect(guest.getByRole('main')).toBeVisible()
    await expect(guest.getByText('Le pain est présenté aux convives.',{exact:true})).toHaveCount(0)
    await expect(guest.getByRole('img',{name:'Une étude bleue pour le banquet'})).toHaveCount(0)
    await expect(guest.getByText('Signé par Gardienne des Cérémonials, Gardien des Cérémonials associé')).toHaveCount(0)
    expect((await guest.request.get(imagePath)).status()).toBe(404)
    await reader.goto('/bibliotheque/monde-9/p34')
    const img = reader.getByRole('img',{name:'Une étude bleue pour le banquet'})
    await expect(img).toBeVisible()
    await expect.poll(() => img.evaluate(n => (n as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect(reader.locator('figcaption').filter({hasText:'Le banquet de Meros'})).toContainText('Atelier des Verrières')
    await expect(reader.locator('figcaption').filter({hasText:'Le banquet de Meros'})).toContainText('Illustratrice de Solance')
    await expect(reader.getByText('Signé par Gardienne des Cérémonials, Gardien des Cérémonials associé')).toBeVisible()
    const first = reader.locator('p').filter({hasText:'Le pain est présenté aux convives.'}).first()
    await expect(first.locator('xpath=following-sibling::*[1]')).toHaveClass('edition-gallery')
    expect((await reader.request.get(imagePath)).status()).toBe(200)
    expect(await reader.locator('body').evaluate(el => el.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await Promise.all([writer,coWriter,artist,proof,guest,reader].map(p => p.context().close()))
  }
}
