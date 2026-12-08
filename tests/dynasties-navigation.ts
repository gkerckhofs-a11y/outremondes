import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'
import { pool, type Actor } from '../lib/db'
import { digest, token } from '../lib/auth'
import type { PublicDossier, PrivateDossier } from '../lib/dynasty-import'
import { freePort } from './cluster'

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
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 850 })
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
        for (const label of [
          'Intendance',
          'Conseil',
          'Salle de guerre',
          'Lignage',
          'Compagnons',
          'Domaines',
          'Vassalité',
        ])
          assert.ok(
            (await page
              .getByRole('link', { name: label, exact: true })
              .count()) > 0,
            'Onglet ' + label,
          )
        await page.goto(origin+'/jeu/ma-maison?onglet=guerre')
        const palace=page.getByRole('navigation',{name:'Dans ma Maison'})
        assert.equal(await palace.getByRole('link',{name:'Salle de guerre'}).getAttribute('aria-current'),'location')
        await page.getByText('Les opérations sont indisponibles pour cette campagne.',{exact:false}).first().waitFor()
        await palace.getByRole('link',{name:'Intendance'}).click()
        await page.getByRole('table',{name:'Flux en crédits par cycle'}).waitFor()
        await palace.getByRole('link',{name:'Domaines'}).click()
        const image=page.locator('.palace-domain>img').first()
        await image.scrollIntoViewIfNeeded()
        const imagePath=await image.getAttribute('src')
        assert.ok(imagePath)
        for(const [suffix, expected] of [['',250],['?largeur=500',500]] as const){
          const response:Response=await fetch(origin+imagePath+(suffix||'?largeur=250'))
          const {default:sharp}=await import('sharp')
          assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width,expected)
        }
        assert.ok(await image.evaluate(async (node)=>{const img=node as HTMLImageElement;await img.decode();return img.getBoundingClientRect().width<=250 && img.naturalWidth>=img.getBoundingClientRect().width}))
      }
    } finally {
      await browser.close()
    }
  } finally {
    app.kill()
    await stopped
  }
}
