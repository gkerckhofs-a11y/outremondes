import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'
import { pool, type Actor } from '../lib/db'
import { digest, token } from '../lib/auth'
import { palaceHref } from '../lib/palace-routes'
import type { PublicDossier, PrivateDossier } from '../lib/dynasty-import'
import { freePort } from './cluster'
import { makeFixtureActor } from './campagne-terrestre'

export async function checkBrowser(
  pub: PublicDossier,
  priv: PrivateDossier,
  gm: Actor,
  winner: string,
  loser: string,
  owner: string,
) {
  const port = await freePort(),
    origin = 'http://127.0.0.1:' + port
  const app = spawn(
    process.execPath,
    [
      'node_modules/next/dist/bin/next',
      'start',
      '-p',
      String(port),
      '-H',
      '127.0.0.1',
    ],
    { env: { ...process.env, APP_URL: origin }, stdio: 'ignore' },
  )
  const stopped = new Promise((resolve) => app.once('exit', resolve))
  const privateTexts = priv.roles
    .flatMap((r) => [r.objectif_de_jeu, r.rumeur_proposee.texte])
    .concat(priv.canon_confidentiel.map((r) => r.note))
  async function cookie(id: string, elevated = false) {
    const raw = token()
    await pool().query(
      "INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,$3,now()+interval '10 minutes')",
      [digest(raw), id, elevated],
    )
    return 'om_session=' + raw
  }
  try {
    let ready = false
    for (let i = 0; i < 80; i++) {
      try {
        ready = (await fetch(origin + '/casting')).ok
      } catch {}
      if (ready) break
      await delay(250)
    }
    assert.ok(ready, 'Le casting répond sur le serveur de recette')
    const role = pub.personnes.find((p) => p.ref === 'SE3')!
    const goal = priv.roles.find((r) => r.id === role.id)!.objectif_de_jeu
    for (const path of [
      '/casting',
      '/institutions/couronne',
      '/bibliotheque/lignages',
      '/maisons/sereim/lignage',
      '/personnages/' + role.id,
      '/bibliotheque?q=casting',
    ]) {
      const response = await fetch(origin + path,{redirect:'manual'})
      assert.equal(response.status,307,path)
      assert.ok(response.headers.get('location')?.startsWith('/connexion?'))
      const html = await response.text()
      for (const value of privateTexts)
        assert.ok(
          !html.includes(value),
          'Contenu privé dans une réponse publique',
        )
    }
    const winnerCookie = await cookie(winner)
    for (const [path, credential, personal] of [
      ['/casting', winnerCookie, false],
      ['/jeu/casting', winnerCookie, true],
      ['/jeu/casting', await cookie(loser), false],
      ['/regie/casting', await cookie(gm.id, true), false],
    ] as const) {
      const response = await fetch(origin + path, {
        headers: { cookie: credential },
      })
      assert.equal(response.status, 200)
      const html = await response.text()
      assert.equal(html.includes(goal), personal)
      for (const s of privateTexts.filter((s) => s !== goal))
        assert.ok(!html.includes(s))
    }
    const forbidden = await fetch(origin + '/regie/casting', {
      headers: { cookie: winnerCookie },
    })
    assert.ok(
      forbidden.status === 404 ||
        !(await forbidden.text()).includes('Revue des notices'),
    )
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      headless: true,
      args: ['--no-sandbox'],
    })
    try {
      const ctx = await browser.newContext()
      await ctx.addCookies([
        {
          url: origin,
          name: 'om_session',
          value: (await cookie(owner)).slice('om_session='.length),
        },
      ])
      const page = await ctx.newPage()
      const profilePath = (ref:string) => '/personnages/' + pub.personnes.find(p=>p.ref===ref)!.id
      await page.goto(origin + profilePath('AE4'))
      const portrait = page.locator('.court-portrait')
      assert.match(await portrait.innerText(), /certains jurent.*forban de passage/)
      assert.equal(await portrait.locator('h3 a').getAttribute('href'),profilePath('AE2'))
      await portrait.locator('.court-next a').click()
      await page.waitForURL(origin + profilePath('OR6'))
      assert.match(await portrait.innerText(), /La chanson inachevée/i)
      const palace = page.getByRole('navigation', { name: 'Dans ma Maison', exact: true })
      async function openPalace(current: string) {
        const summary = page.locator('.palace-navigation-2 details:not([open]) > summary')
        if (await summary.isVisible()) await summary.click()
        await palace.waitFor()
        assert.equal(await palace.getByRole('link').count(), 7)
        assert.equal(await palace.locator('[aria-current="location"]').innerText(), current)
      }
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 850 })
        await page.goto(origin + '/jeu/ma-maison?onglet=archives')
        const catalogue=page.locator('.house-catalog')
        await catalogue.waitFor()
        assert.equal(await catalogue.locator('section').count(),6)
        const filter=page.getByRole('searchbox',{name:'Rechercher dans le catalogue'})
        await filter.fill('ecrits')
        assert.equal(await catalogue.locator('section').count(),1)
        await filter.fill('')
        await catalogue.getByRole('link',{name:'Textes fondateurs',exact:true}).click()
        await page.locator('#devise').waitFor()
        const drawer=page.locator('.palace-navigation-3 details:not([open]) > summary')
        if(await drawer.isVisible())await drawer.click()
        await page.getByRole('navigation',{name:'Dans les Archives',exact:true}).getByRole('link',{name:'Lignage',exact:true}).click()
        await page.locator('.lineage-branch').first().waitFor()
        await page.goto(origin + '/jeu/ma-maison/lignage')
        const name = pub.personnes.find((p) => p.ref === 'VA2')!.nom
        const tree = page
          .locator('.lineage-branch')
          .filter({
            has: page.getByRole('link', {
              name,
              exact: true,
              includeHidden: true,
            }),
          })
          .first()
        const zoom=tree.getByRole('button',{name:'Augmenter le zoom'})
        if(await zoom.count()) {
          await zoom.focus()
          await page.keyboard.press('Enter')
          await tree.locator('output').filter({ hasText: '115' }).waitFor()
        } else {
          await tree.locator('.dynasty-single-branches').waitFor()
        }
        await tree
          .getByRole('searchbox')
          .fill(pub.personnes.find((p) => p.ref === 'VA2')!.nom)
        await tree.getByLabel('État de vie').selectOption('alive')
        await tree.locator('.dynasty-results button').first().waitFor()
        assert.equal(await tree.locator('.dynasty-results button').count(), 1)
        await tree.locator('.dynasty-results button').first().click()
        const expand=tree.getByRole('button',{name:'Agrandir l’arbre'})
        if(await expand.count()) {
          await expand.click()
          await tree.getByRole('button', { name: 'Réduire la vue' }).click()
        }
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 2,
          ),
          'Débordement à ' + width + ' px',
        )
        await openPalace('Archives')
        for (const [tab, label] of [
          ['intendance', 'Intendance'],
          ['conseil', 'Conseil'],
          ['guerre', 'Salle de guerre'],
          ['compagnons', 'Administration'],
          ['domaines', 'Domaines'],
          ['vassalite', 'Vassalité'],
          ['archives', 'Archives'],
        ]) {
          const link = palace.getByRole('link', { name: label, exact: true })
          assert.ok(await link.isVisible(), 'Onglet ' + label)
          assert.equal(await link.getAttribute('href'), palaceHref(tab))
        }
        await palace.getByRole('link', { name: 'Salle de guerre', exact: true }).click()
        await openPalace('Salle de guerre')
        const briefing=page.locator('.war-cycle-briefing')
        await briefing.getByText('Consultation',{exact:true}).waitFor()
        await briefing.getByText('Opérations indisponibles.',{exact:false}).waitFor()
        assert.equal(await page.locator('.order-dossier').count(),0)
        await palace.getByRole('link',{name:'Intendance'}).click()
        const details = page.locator('.house-budget-details:not([open]) > summary')
        if (await details.isVisible()) await details.click()
        await page.getByRole('table',{name:'Flux en crédits par cycle'}).waitFor()
        await openPalace('Intendance')
        await palace.getByRole('link',{name:'Domaines'}).click()
        const image=page.locator('.palace-domain>img').first()
        await image.scrollIntoViewIfNeeded()
        const imagePath=await image.getAttribute('src')
        assert.ok(imagePath)
        const { default: sharp } = await import('sharp')
        async function imageWidth(url: string) {
          const response = await fetch(url)
          assert.equal(response.status, 200)
          return (await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width
        }
        const native = await imageWidth(origin + imagePath)
        assert.ok(native >= 500)
        for (const width of [250, 500, 640]) {
          assert.equal(await imageWidth(origin + imagePath + '?largeur=' + width), Math.min(width, native))
        }
        assert.ok(await image.evaluate(async node => {
          const img = node as HTMLImageElement
          await img.decode()
          const width = img.getBoundingClientRect().width
          return width > 0 && width <= img.parentElement!.clientWidth && img.naturalWidth >= width
        }), 'Illustration nette et contenue dans le domaine à ' + width + ' px')
      }

      await page.setViewportSize({ width: 390, height: 850 })
      const db = pool()
      const { rows: [proposer] } = await db.query(
        'SELECT id, sheet->>\'nom\' AS name FROM people WHERE account=$1',
        [owner],
      )
      assert.ok(proposer)
      const partner = await makeFixtureActor('varkhan', 'Partenaire du registre')
      const confidential = await makeFixtureActor('varkhan', 'Partenaire sous scellés')
      const fixtures = [partner, confidential]
      const familyTab = origin + '/personnage?onglet=famille'
      const registry = origin + '/jeu/registre'
      const useAccount = async (id: string, elevated = false) => {
        await ctx.addCookies([{
          url: origin,
          name: 'om_session',
          value: (await cookie(id, elevated)).slice('om_session='.length),
        }])
      }
      const { rows: [original] } = await db.query('SELECT published FROM people WHERE id=$1', [proposer.id])
      try {
        await db.query('UPDATE people SET published=true WHERE id=ANY($1::uuid[])',
          [[proposer.id, ...fixtures.map(person => person.person)]])

        for (const [person, name, secret] of [
          [partner, 'Partenaire du registre', false],
          [confidential, 'Partenaire sous scellés', true],
        ] as const) {
          await useAccount(owner)
          await page.goto(familyTab)
          await page.getByLabel('Avec quel personnage ?').selectOption(person.person)
          await page.getByLabel('Lien proposé').selectOption('concubinage')
          await page.getByText('Aperçu de la proposition').waitFor()
          if (secret) await page.getByLabel('Garder le lien confidentiel après reconnaissance').check()
          await page.getByRole('button', { name: 'Proposer le lien' }).click()
          await page.locator('.article p').filter({ hasText: new RegExp(name + '.*\\(proposé\\)') }).waitFor()

          await useAccount(owner)
          await page.goto(registry)
          const dossier = page.locator('details').filter({
            has: page.locator('summary').filter({ hasText: new RegExp(name) }),
          })
          await dossier.locator('summary').click()
          await dossier.getByRole('button', { name: 'Consentir pour cette Maison' }).click()

          await useAccount(gm.id, true)
          await page.goto(registry)
          await dossier.locator('summary').click()
          await dossier.getByRole('button', { name: 'Reconnaître cette version' }).click()
          await page.getByRole('alert').filter({ hasText: 'doivent avoir consenti' }).waitFor()

          await useAccount(person.id)
          await page.goto(familyTab)
          await page.getByRole('button', { name: 'Accepter', exact: true }).click()
          await page.getByText(/concubinage.*\(consenti\)/).waitFor()

          await useAccount(gm.id, true)
          await page.goto(registry)
          await dossier.locator('summary').click()
          await dossier.getByRole('button', { name: 'Reconnaître cette version' }).click()
          await dossier.locator('summary').click()
          await dossier.getByText(/reconnu.*Version/).waitFor()

          await useAccount(loser)
          await page.goto(origin + '/personnages/' + proposer.id)
          await page.getByRole('heading', { name: proposer.name, exact: true }).waitFor()
          const visible = page.getByRole('link', { name, exact: true })
          if (secret) assert.equal(await visible.count(), 0)
          else {
            await visible.first().waitFor()
            await page.locator('.family-peer').filter({ has: visible, hasText: 'Concubinage avec' }).first().waitFor()
          }

          await useAccount(person.id)
          await page.goto(familyTab)
          await page.getByText(/concubinage.*\(reconnu\)/).waitFor()
        }

        await useAccount(partner.id)
        await page.goto(familyTab)
        await page.getByLabel('Avec quel personnage ?').selectOption(proposer.id)
        await page.getByLabel('Lien proposé').selectOption('concubinage')
        await page.getByRole('button', { name: 'Proposer le lien' }).click()
        await page.getByRole('alert').filter({ hasText: 'Cette opération a déjà eu lieu' }).waitFor()
      } finally {
        const people = fixtures.map(person => person.person)
        const accounts = fixtures.map(person => person.id)
        await db.query('DELETE FROM family_history WHERE link IN (SELECT id FROM family WHERE a=ANY($1::uuid[]) OR b=ANY($1::uuid[]))', [people])
        await db.query('DELETE FROM family_cases WHERE link IN (SELECT id FROM family WHERE a=ANY($1::uuid[]) OR b=ANY($1::uuid[]))', [people])
        await db.query('DELETE FROM family WHERE a=ANY($1::uuid[]) OR b=ANY($1::uuid[])', [people])
        await db.query('DELETE FROM seats WHERE account=ANY($1::uuid[])', [accounts])
        await db.query('UPDATE people SET published=$2 WHERE id=$1', [proposer.id, original.published])
      }
    } finally {
      await browser.close()
    }
  } finally {
    app.kill()
    await stopped
  }
}
