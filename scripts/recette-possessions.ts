import { randomBytes, randomUUID } from 'node:crypto'
import { expect, type Browser, type BrowserContext } from '@playwright/test'
import { digest } from '../lib/auth'
import { one, pool, type Fields } from '../lib/db'
import { available, latestCycle, personalAccount } from '../lib/economy-ledger'
import { makeFixtureActor, type FixtureActor } from '../tests/campagne-terrestre'

export async function testPossessions(browser: Browser, base: string) {
  const staff = await makeFixtureActor('valdrenn', 'Régie des possessions')
  const seller = await makeFixtureActor('valdrenn', 'Marchande des Verrières')
  const buyer = await makeFixtureActor('sereim', 'Acheteur des Verrières')
  const third = await makeFixtureActor('sereim', 'Témoin des Verrières')
  const db = pool()
  const active = await latestCycle(db)
  expect(active?.trading).toBe(true)
  const cycle = String(active!.number)
  await db.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES($1,'possessions','{}')", [cycle])
  await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
  await db.query('UPDATE people SET published=true WHERE id=ANY($1::uuid[])', [[seller.person, buyer.person, third.person]])
  await db.query(`INSERT INTO grants(kind,beneficiary,goods,source)
    VALUES('personnage',$1,'{"crédits":3}','Recette de l’inventaire')`, [buyer.person])

  const contexts: BrowserContext[] = []
  async function actor(who?: FixtureActor, elevated = false) {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 390, height: 844 } })
    contexts.push(ctx)
    if (who) {
      const token = randomBytes(32).toString('base64url')
      await db.query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,$3,now()+interval '1 hour')",
        [digest(token), who.id, elevated])
      await ctx.addCookies([{ name: 'om_session', value: token, url: base }])
    }
    return ctx
  }
  async function act(ctx: BrowserContext, name: string, form: Fields, allowed = true) {
    const response = await ctx.request.post('/action/' + encodeURIComponent(name), {
      headers: { origin: base, accept: 'application/json' },
      form: { cycle, retour: '/jeu/possessions', ...form },
    })
    const out = await response.json() as { ok: boolean; message?: string }
    expect(out.ok, `Action ${name} ${form.operation} ${out.message ?? ''}`).toBe(allowed)
  }
  try {
    const regie = await actor(staff, true), from = await actor(seller), to = await actor(buyer)
    const stranger = await actor(third), visitor = await actor()
    const modele = randomUUID(), invented = 'Éclat de Sélurion'
    const objet = randomUUID(), unknown = randomUUID()
    await act(regie, 'possession', { operation: 'créer-modèle', modele, nom: invented, categorie: 'composant-mineral',
      description: 'Un reflet de couleur au bord de la pierre.', rarete: 'Rare', empilable: 'oui', legalite: 'licite', cessible: 'oui' })
    await act(regie, 'possession', { operation: 'publier-modèle', modele, version: '1', revision: '1' })
    for (const [id, quantite, identifie] of [[objet, '2', 'oui'], [unknown, '1', 'non']]) {
      await act(regie, 'possession', { operation: 'attribuer', objet: id, modele, version: '1', personnage: seller.person,
        quantite, identifie, provenance: 'Dépôt réservé des Verrières', condition: 'Intact' })
    }
    const beforeQr = await one(db, 'SELECT count(*)::int AS n FROM possession_movements')
    await act(from, 'possession-qr', { operation: 'émettre', possession: unknown, portée: 'public' })
    const label = await one<{ token: string }>(db, 'SELECT token FROM possession_qr_labels WHERE possession=$1', [unknown])
    expect(label?.token).toMatch(/^[a-zA-Z0-9_-]{43}$/)
    const qrPage = await visitor.newPage()
    expect((await qrPage.goto('/possessions/q/' + label!.token))?.status()).toBe(200)
    await expect(qrPage.locator('main')).not.toContainText(invented)
    await expect(qrPage.locator('main')).not.toContainText('Dépôt réservé')
    expect((await one(db, 'SELECT count(*)::int AS n FROM possession_movements'))?.n).toBe(beforeQr?.n)

    const id = randomUUID()
    await act(from, 'echange-possessions', { operation: 'proposer', mode: 'vente', visibilite: 'privée',
      id, destinataire: buyer.person, objet, quantite: '1', credits: '2', message: 'Proposition de la recette mobile.' })
    await act(stranger, 'echange-possessions', { operation: 'accepter', id }, false)
    const page = await to.newPage()
    await page.goto('/jeu/politique?vue=lettre')
    await page.locator('.missive-preview').click()
    await expect(page.getByText('Proposition de la recette mobile.')).toBeVisible()
    await page.getByRole('link',{name:'Consulter la proposition jointe'}).click()
    await expect(page.getByRole('button', { name: 'Acheter pour 2 C' })).toBeVisible()
    await page.getByRole('button', { name: 'Acheter pour 2 C' }).click()
    await act(to, 'echange-possessions', { operation: 'accepter', id })
    const sale = await one<{ state: string; received_item: string }>(db, 'SELECT state,received_item FROM possession_trades WHERE id=$1', [id])
    expect(sale?.state).toBe('acceptée')
    expect(sale?.received_item).not.toBe(objet)
    expect(await available(db, personalAccount(buyer.person), 'C')).toBe(1)
    expect(await available(db, personalAccount(seller.person), 'C')).toBe(2)
    await page.goto('/jeu/possessions?objet=' + sale!.received_item)
    await expect(page.getByText(invented, { exact: true }).first()).toBeVisible()
    expect(await page.locator('body').evaluate(el => el.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()))
  }
}
