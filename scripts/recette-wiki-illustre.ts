import { expect, type Browser } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import sharp from 'sharp'
import { passwordHash } from '../lib/auth'
import { pool } from '../lib/db'
import { wikiPassages } from '../lib/wiki-passages'
import { makeFixtureActor } from '../tests/campagne-terrestre'

export async function testIllustratedRevision(browser: Browser, base: string) {
  const author = await makeFixtureActor('valdrenn','Archiviste du cérémonial',['PROTOCOLE'])
  const reviewer = await makeFixtureActor('valdrenn','Relecture du cérémonial')
  await pool().query("INSERT INTO mandates(account,role,scope) VALUES($1,'éditer','archives')",[reviewer.id])
  const open = async (id?: string) => {
    const ctx = await browser.newContext({baseURL:base,viewport:{width:390,height:844}})
    if (id) {
      const password = randomBytes(18).toString('base64url')
      await pool().query('UPDATE accounts SET hash=$2 WHERE id=$1',[id,await passwordHash(password)])
      const res = await ctx.request.post('/action/connexion',{headers:{origin:base,accept:'application/json'},form:{email:id+'@example.test',password}})
      expect((await res.json()).ok).toBe(true)
    }
    return ctx.newPage()
  }
  const writer = await open(author.id), proof = await open(reviewer.id), reader = await open()
  try {
    const passage = wikiPassages.find(p => p.skill === 'PROTOCOLE')!
    await writer.goto('/bibliotheque/wiki/protocole')
    await writer.getByRole('link',{name:passage.heading}).click()
    await writer.getByRole('link',{name:'Proposer une révision du passage'}).click()
    const body = writer.getByRole('textbox',{name:'Texte',exact:true})
    await expect(body).toHaveValue(passage.original)
    await body.fill('Le pain est présenté aux convives.\n\nLa duchesse salue la convoyeuse.')
    await writer.getByRole('button',{name:'Ajouter une illustration'}).click()
    const png = await sharp({create:{width:8,height:8,channels:3,background:'#345283'}}).png().toBuffer()
    await writer.getByLabel('Fichier image').setInputFiles({name:'scene.png',mimeType:'image/png',buffer:png})
    await writer.getByLabel('Légende',{exact:true}).fill('Le banquet de Meros')
    await writer.getByLabel('Crédit ou provenance').fill('Atelier des Verrières')
    await writer.getByLabel(/Texte alternatif si/).fill('Une étude bleue pour le banquet')
    await writer.getByLabel(/Après le paragraphe/).fill('1')
    await writer.getByRole('button',{name:'Soumettre à relecture'}).click()
    await expect(writer.getByRole('heading',{name:'Versions accessibles'})).toBeVisible()
    const imagePath = '/illustrations/' + passage.id + '/1/1'
    expect((await reader.request.get(imagePath)).status()).toBe(404)
    await proof.goto('/bibliotheque/contribuer')
    const record = proof.locator('details.record').filter({hasText:passage.heading})
    await record.locator('summary').first().click()
    await expect(record.getByRole('img',{name:'Une étude bleue pour le banquet'})).toBeVisible()
    expect((await proof.request.get(imagePath)).headers()['content-type']).toBe('image/webp')
    await record.getByRole('button',{name:'Valider et publier'}).click()
    await reader.goto('/bibliotheque/monde-9/p34')
    const img = reader.getByRole('img',{name:'Une étude bleue pour le banquet'})
    await expect(img).toBeVisible()
    await expect.poll(() => img.evaluate(n => (n as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect(reader.locator('figcaption').filter({hasText:'Le banquet de Meros'})).toContainText('Atelier des Verrières')
    const first = reader.locator('p').filter({hasText:'Le pain est présenté aux convives.'}).first()
    await expect(first.locator('xpath=following-sibling::*[1]')).toHaveClass('edition-gallery')
    expect((await reader.request.get(imagePath)).status()).toBe(200)
    expect(await reader.locator('body').evaluate(el => el.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await Promise.all([writer,proof,reader].map(p => p.context().close()))
  }
}
