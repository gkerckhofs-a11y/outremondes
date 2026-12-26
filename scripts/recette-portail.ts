import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { chromium, expect, type Browser, type Locator, type Page } from '@playwright/test'
import sharp from 'sharp'
import { pool,transaction } from '../lib/db'
import { available,personalAccount,post } from '../lib/economy-ledger'
import { awardAura,auraBalance } from '../lib/aura'
import { digest, token } from '../lib/auth'
import { migrate } from '../lib/setup'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'
import { makeFixtureActor } from '../tests/campagne-terrestre'
import { verifierCarteStellaire } from './recette-observatoire'

const reference = process.env.PORTAIL_REFERENCE && resolve(process.env.PORTAIL_REFERENCE)
const captures = process.env.PORTAIL_CAPTURES && resolve(process.env.PORTAIL_CAPTURES)

async function startPortal(port: number, cwd = process.cwd()) {
  const url = 'http://127.0.0.1:' + port
  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'],
    { cwd, env: { ...process.env, APP_URL: url }, stdio: 'ignore' })
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url + '/connexion')).ok) return app } catch {}
    if (app.exitCode !== null) break
    await delay(250)
  }
  app.kill()
  throw Error('Le portail de recette ne répond pas.')
}

async function stopPortal(app?: ReturnType<typeof spawn>) {
  if (!app || app.exitCode !== null || app.signalCode !== null) return
  const exited = new Promise(resolve => app.once('exit', resolve))
  app.kill()
  await exited
}

async function assertSignature(link: Locator, href: string) {
  await expect(link).toHaveAttribute('href', href)
  await expect(link).toHaveText('Les Complaintes d’Outreciel')
  const rose = link.locator('svg use[href="/icon.svg#rose"]')
  await expect.poll(() => rose.evaluate(el => (el as SVGUseElement).getBBox().width)).toBeGreaterThan(0)
}

async function assertSinglePublicHeader(page: Page, width: number) {
  const mast = page.locator('.mast--public')
  await assertSignature(mast.locator('.brand'), '/')
  await expect(mast.getByRole('link',{name:'S’inscrire',exact:true})).toHaveAttribute('href','/inscription')
  const mobile = width < 960
  if (mobile) {
    await expect(mast.locator('.desktop-nav')).toBeHidden()
    await expect(mast.locator('.mobile-menu summary')).toBeVisible()
  } else {
    await expect(mast.locator('.desktop-nav')).toBeVisible()
    await expect(mast.locator('.mobile-menu summary')).toBeHidden()
  }
  const nav = mast.getByRole('navigation',{name:mobile?'Navigation mobile':'Navigation principale'})
  if (mobile) {
    await expect(mast.locator('.portal-account .account-link')).toBeHidden()
    await mast.locator('.mobile-menu summary').click()
  } else {
    await expect(mast.locator('.portal-account .account-link')).toBeVisible()
  }
  const names=['Premiers pas','Le Monde','Règles','Maisons','Atlas','Contact',...(mobile?['Se connecter']:[])]
  await expect(nav.getByRole('link')).toHaveText(names)
  await expect(nav.getByRole('link',{name:'Premiers pas',exact:true})).toHaveAttribute('href','/premiers-pas')
  await expect(nav.getByRole('link',{name:'Le Monde',exact:true})).toHaveAttribute('href','/bibliotheque/mondes')
  await expect(nav.getByRole('link',{name:'Règles',exact:true})).toHaveAttribute('href','/regles')
  await expect(nav.getByRole('link',{name:'Maisons',exact:true})).toHaveAttribute('href','/maisons')
  await expect(nav.getByRole('link',{name:'Atlas',exact:true})).toHaveAttribute('href','/atlas')
  await expect(nav.getByRole('link',{name:'Contact',exact:true})).toHaveAttribute('href','/contact')
  if (mobile) {
    await expect(nav.getByRole('link',{name:'Se connecter',exact:true})).toHaveAttribute('href','/connexion')
    const bounds=await nav.boundingBox()
    assert.ok(bounds && bounds.x>=-1 && bounds.x+bounds.width<=width+1,'menu mobile hors écran '+width)
    await mast.locator('.mobile-menu summary').click()
    await expect(mast.locator('.mobile-menu nav')).toBeHidden()
  }
  const geometry=await mast.locator('.mast-inner').evaluate(el=>{
    const rects=[...el.children].filter(e=>getComputedStyle(e).display!=='none' && e.getBoundingClientRect().width>0)
      .map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,center:r.top+r.height/2}})
    const nav=el.querySelector('.desktop-nav') as HTMLElement
    const links=getComputedStyle(nav).display==='none'?[]:[...nav.querySelectorAll('a')].map(a=>a.getBoundingClientRect())
    return {
      centers:rects.map(r=>r.center),
      overlapping:rects.some((r,i)=>i>0 && r.left<rects[i-1].right-1),
      wrapped:links.some(r=>Math.abs(r.top+r.height/2-(links[0].top+links[0].height/2))>1),
      overflow:document.documentElement.scrollWidth>innerWidth+1,
      navWrap:getComputedStyle(nav).flexWrap,
    }
  })
  assert.ok(Math.max(...geometry.centers)-Math.min(...geometry.centers)<=1.5,'bandeau sur plusieurs lignes '+width)
  assert.ok(!geometry.overlapping&&!geometry.wrapped&&!geometry.overflow,'navigation débordante '+width)
  assert.equal(geometry.navWrap,'nowrap')
}

async function assertReadableButton(page: Page, button: Locator, label: string) {
  await expect(button).toBeVisible()
  const check=async(state:string)=>{
    const result=await button.evaluate(el=>{
      const css=getComputedStyle(el)
      return {color:css.color,background:css.backgroundColor,image:css.backgroundImage,
        focus:el.matches(':focus-visible'),outline:css.outlineStyle}
    })
    const luminance = (value:string) => {
      const rgb=value.match(/[\d.]+/g)?.slice(0,3).map(Number)
      if (!rgb || rgb.length!==3) throw Error('Couleur non RGB : '+value)
      const linear=rgb.map(v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4})
      return linear[0]*.2126+linear[1]*.7152+linear[2]*.0722
    }
    const fg=luminance(result.color)
    const stops=result.image.match(/rgba?\([^)]*\)/g)
    const backgrounds=stops?.length?stops:[result.background]
    const ratio=Math.min(...backgrounds.map(bg=>{const l=luminance(bg);return (Math.max(fg,l)+.05)/(Math.min(fg,l)+.05)}))
    assert.ok(ratio>=4.5,label+' '+state+' : '+JSON.stringify({...result,ratio}))
    if (state==='focus clavier') assert.ok(result.focus&&result.outline!=='none',label+' : focus clavier invisible')
  }
  await page.mouse.move(0,0)
  await button.evaluate(el=>(el as HTMLElement).blur())
  await check('normal')
  await button.hover()
  await check('survol')
  await page.mouse.move(0,0)
  await page.keyboard.press('Tab')
  await button.focus()
  await check('focus clavier')
  await button.evaluate(el=>(el as HTMLElement).blur())
}

async function loadImages(page: Page) {
  for (const asset of await page.locator('.portal-home img').all()) {
    await asset.scrollIntoViewIfNeeded()
    await expect.poll(() => asset.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
}

async function measurePortal(browser: Browser, url: string, width: number, label: string) {
  const runs = []
  for (let trial = 0; trial < 3; trial++) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
    try {
      const page = await context.newPage()
      await page.addInitScript(() => {
        new PerformanceObserver(entries => {
          document.documentElement.dataset.portalLcp = String(entries.getEntries().at(-1)?.startTime ?? '')
        }).observe({ type: 'largest-contentful-paint', buffered: true })
      })
      await page.goto(url)
      assert.equal(await page.locator('.portal-hero').evaluate(el => getComputedStyle(el).position), 'relative')
      await page.evaluate(() => document.fonts.ready)
      await expect.poll(() => page.evaluate(() => Number(document.documentElement.dataset.portalLcp))).toBeGreaterThan(0)
      const metrics = () => page.evaluate(() => ({
        lcp: Number(document.documentElement.dataset.portalLcp),
        images: (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
          .filter(entry => /\.(?:avif|png|svg|webp)$/.test(new URL(entry.name).pathname))
          .reduce((sum, entry) => sum + entry.transferSize, 0),
      }))
      await page.waitForLoadState('networkidle')
      const first = await metrics()
      await loadImages(page)
      const full = await metrics()
      runs.push({ lcp: Math.round(first.lcp), initialBytes: first.images, fullBytes: full.images })
      if (captures && trial === 0) {
        await mkdir(captures, { recursive: true })
        await page.evaluate(() => scrollTo(0, 0))
        const image = await page.screenshot({ fullPage: true, animations: 'disabled' })
        await sharp(image).resize({ width: Math.min(width, 1200) }).webp({ quality: 78 })
          .toFile(join(captures, label + '-' + width + '.webp'))
      }
    } finally { await context.close() }
  }
  console.log(label, width, JSON.stringify(runs))
}

const cluster=await startCluster(),dir=await mkdtemp(join(tmpdir(),'outreciel-portail-')),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,APP_URL:base,OUTREMONDES_LOCAL_DIR:dir,MAIL_MODE:'file'})
let app:ReturnType<typeof spawn>|undefined
let referenceApp:ReturnType<typeof spawn>|undefined
try {
  await migrate()
  const actor=await makeFixtureActor('varkhan','Personnage de démonstration'),raw=token()
  await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '20 minutes')",[digest(raw),actor.id])
  app = await startPortal(port)
  await new Promise<void>((resolve,reject)=>{
    const check=spawn(process.execPath,['--import','tsx','scripts/recette-publication.ts',base],{stdio:'inherit'})
    check.once('error',reject)
    check.once('exit',code=>code===0?resolve():reject(new Error('Échec de la recette publique du pilote')))
  })
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
  try {
    const member=await browser.newContext({viewport:{width:1440,height:950}})
    await member.addCookies([{name:'om_session',value:raw,url:base}])
    const game=await member.newPage()
    for (const path of ['/carte/manoeuvres?phase=bilan','/decouvrir/campagne-de-ronce']) {
      await game.goto(base+path)
      await expect(game).toHaveURL(base+'/carte')
      await expect(game.locator('.war-stage')).toBeVisible()
      await expect(game.locator('.formation-gallery, a[href*="campagne-de-ronce"], a[href*="/carte/manoeuvres"]')).toHaveCount(0)
    }
    if(process.argv.includes('--illustrations')){
      const folder='public/art/portail'
      await mkdir(folder,{recursive:true})
      await game.goto(base+'/carte')
      const map=game.locator('.war-stage')
      await map.locator('svg.strategic-svg').waitFor()
      await sharp(await map.screenshot()).resize(1000,680,{fit:'cover',position:'attention',withoutEnlargement:true}).webp({quality:82}).toFile(join(folder,'table-de-guerre.webp'))
      await game.goto(base+'/jeu')
      await expect(game.getByText('Personnage de démonstration',{exact:false}).first()).toBeVisible()
      await sharp(await game.screenshot()).resize(1000,680,{fit:'cover',position:'attention',withoutEnlargement:true}).webp({quality:82}).toFile(join(folder,'terminal.webp'))
      console.log('Illustrations créées sur un compte et une campagne de démonstration.')
    }else{
      const ctx=await browser.newContext()
      // Même point d'entrée que le binaire Android : aucun compte ni réseau de revue réel utilisé.
      const reviewPage=await ctx.newPage()
      try {
        await reviewPage.setViewportSize({width:390,height:844})
        await reviewPage.goto(base+'/jeu')
        assert.equal(new URL(reviewPage.url()).pathname,'/connexion')
        assert.equal(new URL(reviewPage.url()).searchParams.get('suite'),'/jeu')
        const reviewUrl='https://outreciel-revue--outreciel-revue-play.europe-west4.hosted.app/connexion?suite=%2Fjeu'
        const access=reviewPage.getByRole('link',{name:'Accès de revue Google Play',exact:true})
        await expect(access).toHaveCount(1)
        await expect(access).toBeVisible()
        await expect(access).toHaveAttribute('href',reviewUrl)
        await expect(access).toHaveAttribute('referrerpolicy','no-referrer')
        await expect(access).toHaveAttribute('rel','noreferrer')
        assert.equal(await access.getAttribute('target'),null)
        assert.equal(await access.evaluate(el=>el.closest('form')),null)
        await expect(reviewPage.locator('input[name=email]')).toBeVisible()
        await expect(reviewPage.locator('input[name=password]')).toBeVisible()
        await reviewPage.locator('input[name=email]').fill('joueur-fictif@example.test')
        await reviewPage.locator('input[name=password]').fill('mot-de-passe-fictif-de-recette')
        let requested=false
        // Interception locale : la recette ne visite pas le vrai environnement en ligne.
        await reviewPage.route(reviewUrl,async route=>{
          const req=route.request()
          assert.equal(req.method(),'GET')
          assert.equal(req.postData(),null)
          assert.equal(req.headers().referer,undefined)
          assert.equal(req.url(),reviewUrl)
          requested=true
          await route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<h1>Connexion démo — interception de recette</h1>'})
        })
        await access.click()
        await expect(reviewPage).toHaveURL(reviewUrl)
        await expect(reviewPage.getByRole('heading',{name:'Connexion démo — interception de recette'})).toBeVisible()
        assert.ok(requested,'navigation vers la revue non reçue')
        for(const path of ['/connexion','/connexion?suite=%2Fregie','/inscription']) {
          await reviewPage.goto(base+path)
          await expect(reviewPage.getByRole('link',{name:'Accès de revue Google Play',exact:true})).toHaveCount(0)
        }
      } finally { await reviewPage.close() }
      for(const width of [320,375,768,1024,1440,1920]){
        const page=await ctx.newPage()
        await page.setViewportSize({width,height:900})
        await page.goto(base+'/')
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Les Complaintes d’Outreciel')
        await expect(page.locator('.portal-home h2')).toHaveText([
          'Note d’intention du GN', 'Du banquet au Nexus', 'Le crépuscule de la Concorde',
          'Quelle sera votre destinée ?', 'Sous quelle bannière marcherez-vous ?', 'Vos premiers pas dans l’Imperium',
        ])
        await expect(page.getByText('Un empire. Mille destinées. Une histoire à écrire.', { exact: true })).toBeVisible()
        await expect(page.getByText('Votre histoire ne s’arrête pas à la fin d’une rencontre', { exact: true })).toHaveCount(0)
        const intent = page.locator('#note-intention')
        await expect(intent.getByRole('heading', { level: 2 })).toHaveText('Note d’intention du GN')
        await expect(intent.getByRole('heading', { level: 3 })).toHaveText([
          'Une autre manière de vivre le jeu de rôle grandeur nature',
          'Lorsque la rencontre s’achève, l’aventure continue',
        ])
        await expect(intent.getByRole('listitem')).toHaveCount(6)
        await expect(intent).toContainText('Notre ambition est de privilégier une multitude de rencontres immersives, à taille humaine')
        await expect(intent).toContainText('à la croisée de Fief et de Diplomacy')
        await expect(intent).toContainText('Le jeu en ligne nourrit les rencontres. Les rencontres donnent vie au jeu en ligne.')
        const more = intent.getByRole('link', { name: 'En savoir plus', exact: true })
        await expect(more).toHaveAttribute('href', '/lettre-intention')
        await expect(page.locator('.portal-home')).not.toContainText('Guillaume Kerckhofs')
        await expect(page.locator('.portal-home')).not.toContainText('Orga de GN')
        const hero = page.locator('.portal-hero')
        await expect(hero.getByRole('link', { name: 'Rejoindre l’aventure' })).toHaveAttribute('href', '/inscription')
        const discover = hero.getByRole('link', { name: 'Découvrir Outreciel', exact: true })
        await expect(discover).toBeVisible()
        await expect(discover).toHaveAttribute('href', '/premiers-pas')
        await expect(hero.locator('a[href="/premiers-pas"]')).toHaveCount(1)
        await expect(hero.getByText(/Inscription gratuite.*18 ans et plus/)).toBeVisible()
        await expect(page.getByText(/^La dimension stratégique se prépare/)).toHaveCount(0)
        await expect(page.locator('.portal-home a[href^="/carte"], .portal-home a[href^="/jeu"]')).toHaveCount(0)
        await page.keyboard.press('Tab')
        await expect(page.getByText('Aller au contenu')).toBeFocused()
        await page.evaluate(()=>document.fonts.ready)
        await assertSinglePublicHeader(page,width)
        await assertSignature(page.locator('.foot .foot-title'), '/')
        if (width===375 || width===1440) {
          await assertReadableButton(page,page.locator('.mast--public .portal-signup'),'inscription '+width)
          for (const button of await hero.locator('.button').all()) await assertReadableButton(page,button,'accueil '+width)
          for (const button of await page.locator('.portal-home .portal-dark .button,.portal-home .portal-start .button,.portal-intent-more .button').all()) await assertReadableButton(page,button,'accueil secondaire '+width)
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), String(width))
        await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /galerie-imperiale-1600\.webp$/)
        for (const link of await page.locator('.house-row .house-cell').all()) {
          const href = await link.getAttribute('href')
          await expect(link.locator('img')).toHaveAttribute('src', '/art/' + href?.split('/').at(-1) + '.png')
        }
        await expect(page.locator('.house-row .house-cell')).toHaveCount(6)
        await loadImages(page)
        const art = await page.locator('.portal-home img').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')))
        assert.equal(new Set(art).size, art.length, 'Une seule occurrence par illustration sur le portail')
        for (const section of await page.locator('.portal-home > section:not(#note-intention)').all()) {
          await expect(section).not.toContainText(/\b(?:HRP|RP|GN)\b|hors[- ]jeu|personnage de démonstration/i)
        }
        await expect(page.locator('.portal-home img[src$="/terminal.webp"]')).toHaveCount(0)
        if (width === 375) {
          const zoom = await ctx.newCDPSession(page)
          // Simulate 200% browser zoom on a 640-pixel window: 320 CSS pixels at 2×.
          await zoom.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 450, deviceScaleFactor: 2, mobile: false })
          assert.ok(await page.evaluate(() => devicePixelRatio === 2 && document.documentElement.scrollWidth <= innerWidth + 1), 'zoom 200 %')
          await expect(hero.getByRole('link', { name: 'Rejoindre l’aventure' })).toBeVisible()
          await zoom.detach()
          await page.setViewportSize({width,height:900})
        }
        await more.click()
        await expect(page).toHaveURL(base + '/lettre-intention')
        const letter = page.locator('.portal-letter')
        await expect(letter.getByRole('heading', { level: 1 })).toHaveText('D’Outreterre à Outreciel')
        await expect(letter.getByRole('heading', { level: 2 })).toHaveCount(5)
        await expect(letter).toContainText('C’était aussi cela, le sel d’Outreterre.')
        await expect(letter).toContainText('Un univers capable, un jour, de vivre sans moi.')
        await expect(letter.locator('.portal-letter-signature strong')).toHaveText('Guillaume Kerckhofs')
        await expect(letter.locator('.portal-letter-signature em')).toHaveText('Orga de GN')
        await expect(letter.locator('.portal-letter-signature')).not.toContainText('Créateur')
        const postscript = letter.locator('.portal-letter-signature + section.portal-letter-postscript')
        await expect(postscript).toHaveCount(1)
        await expect(postscript.getByRole('heading', { level: 2 })).toHaveText('P.-S. — Quelques mots sur l’intelligence artificielle')
        await expect(postscript).toContainText('Une aventure qui repose sur le bénévolat')
        await expect(postscript).toContainText('dans la création des illustrations')
        await expect(postscript.locator('.portal-letter-emphasis strong')).toHaveText('L’intelligence artificielle m’a aidé à bâtir le décor. À nous, humains, d’en écrire l’Histoire.')
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'lettre ' + width)
        await letter.getByRole('link', { name: 'Retour à l’accueil' }).click()
        await expect(page).toHaveURL(base + '/#note-intention')
        await discover.click()
        await expect(page).toHaveURL(base+'/premiers-pas')
        const guide=page.locator('main.first-steps')
        await expect(guide.getByRole('heading',{level:1})).toHaveText('Premiers pas dans Outreciel')
        await expect(guide.getByRole('link',{name:'Vivre une première scène dans l’Imperium'})).toHaveAttribute('href','/decouvrir')
        if (width===375 || width===1440) {
          for (const button of await guide.locator('.first-steps-hero .button,.first-steps-invitation .button').all()) await assertReadableButton(page,button,'premiers pas '+width)
          const header=page.locator('.mast--public')
          if (width<960) await header.locator('.mobile-menu summary').click()
          await expect(header.getByRole('navigation',{name:width<960?'Navigation mobile':'Navigation principale'}).getByRole('link',{name:'Premiers pas',exact:true})).toHaveAttribute('aria-current','page')
          if (width<960) await header.locator('.mobile-menu summary').click()
        }
        await expect(guide.locator('.first-steps-chapter')).toHaveCount(8)
        await expect(guide).toContainText('Le Nexus (l’application de jeu)')
        await expect(guide).toContainText('Baron / Baronne')
        await expect(guide).toContainText('Comte électeur / Comtesse électrice')
        await expect(guide).toContainText('Duc / Duchesse')
        await expect(guide).not.toContainText(/\b(?:Lord|Lady)\b/)
        await expect(guide.locator('.first-steps-aura')).toContainText('+5')
        await expect(guide).toContainText('Kit Orga')
        await expect(guide).toContainText('Le Wargame')
        await expect(guide.locator('a[href^="/carte"],a[href^="/jeu"],a[href^="/rencontres"]')).toHaveCount(0)
        await expect(guide.locator('.first-steps-invitation').getByRole('link',{name:'Rejoindre l’aventure'})).toHaveAttribute('href','/inscription')
        await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content','Premiers pas dans Outreciel')
        for (const asset of await guide.locator('img').all()) {
          await asset.scrollIntoViewIfNeeded()
          await expect.poll(()=>asset.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'premiers pas '+width)
        if (width === 320 || width === 1440) {
          const header = page.locator('.mast--public')
          if (width === 320) await header.locator('.mobile-menu summary').click()
          await header.getByRole('link',{name:'Atlas',exact:true}).click()
          await verifierCarteStellaire(page, false)
          await assertSignature(page.locator('main.observatory-shell #home'), '/')
          await page.locator('main.observatory-shell #classique').click()
          await expect(page).toHaveURL(base + '/atlas?vue=classique')
          await expect(page.locator('.atlas-map')).toBeVisible()
        }
        await page.close()
      }
      // Vérifier également les seuils de bascule sans recharger toutes les fresques.
      const edge=await ctx.newPage()
      for (const width of [480,590,959,960,1280]) {
        await edge.setViewportSize({width,height:900})
        await edge.goto(base+'/premiers-pas')
        await edge.evaluate(()=>document.fonts.ready)
        await assertSinglePublicHeader(edge,width)
      }
      await edge.close()
      const sansScript = await browser.newPage({ javaScriptEnabled: false })
      try {
        await sansScript.goto(base + '/atlas')
        await sansScript.locator('main.observatory-shell a[href="/atlas?vue=classique"]').click()
        await expect(sansScript).toHaveURL(base + '/atlas?vue=classique')
        await expect(sansScript.locator('.atlas-map')).toBeVisible()
      } finally {
        await sansScript.close()
      }
      for(const path of ['/regie','/jeu/oracle','/institutions','/carte?monde=ronce','/jeu/table-de-guerre','/rencontres','/gazette','/actualite','/bibliotheque?q=charte','/personnages/x','/maisons/varkhan/lignage','/decouvrir/campagne-de-ronce','/lettre-intention/prive']){
        const resp=await fetch(base+path,{redirect:'manual'})
        assert.ok([303,307,308].includes(resp.status),path)
        const dest=new URL(resp.headers.get('location')!,base)
        assert.equal(dest.pathname,'/connexion')
        assert.equal(dest.searchParams.get('suite'),path === '/lettre-intention/prive' ? '/accueil' : path)
      }
      // Anonymes : lecture publique, et refus des chemins privés, y compris les alias.
      for(const path of ['/premiers-pas','/regles','/regles/regles-i/p4','/regles/metiers','/regles/metiers/intendant','/regles/competences','/regles/lexique','/regles/numeros','/bibliotheque/mondes','/bibliotheque/mondes?q=Imperium','/bibliotheque/monde-1','/bibliotheque/monde-9/p13']){
        const resp=await fetch(base+path,{redirect:'manual'})
        assert.equal(resp.status,200,path)
      }
      for(const path of ['/bibliotheque/articles','/bibliotheque/articles/x','/bibliotheque/complaintes','/bibliotheque/lignages','/bibliotheque/wiki','/bibliotheque/contribuer','/bibliotheque/revelations','/bibliotheque/ecritures','/bibliotheque/monde-10','/regles/articles/x','/regles/complaintes','/bibliotheque/mondes/x']){
        const resp=await fetch(base+path,{redirect:'manual'})
        assert.ok([303,307,308].includes(resp.status),path)
        assert.equal(new URL(resp.headers.get('location')!,base).pathname,'/connexion',path)
      }
      const browse=await ctx.newPage()
      for(const width of [375,1440]){
        await browse.setViewportSize({width,height:900})
        await browse.goto(base+'/regles/metiers/intendant')
        const jobInvite=browse.locator('.public-reading-invitation')
        await expect(jobInvite.getByRole('heading')).toHaveText('Quel sera votre destin ?')
        await expect(jobInvite.getByRole('link',{name:'Créer mon personnage'})).toHaveAttribute('href','/inscription')
        await assertReadableButton(browse,jobInvite.getByRole('link',{name:'Créer mon personnage'}),'invitation métier '+width)
        await expect.poll(()=>jobInvite.locator('img').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
        assert.ok(await browse.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'métier '+width)
        await browse.goto(base+'/bibliotheque/monde-1')
        const worldInvite=browse.locator('.public-reading-invitation')
        await expect(worldInvite.getByRole('heading')).toHaveText('L’histoire reste à écrire.')
        await expect(worldInvite.getByRole('link',{name:'Rejoindre l’aventure'})).toHaveAttribute('href','/inscription')
        await assertReadableButton(browse,worldInvite.getByRole('link',{name:'Rejoindre l’aventure'}),'invitation livre '+width)
        assert.ok(await browse.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'livre '+width)
        await browse.goto(base+'/bibliotheque/monde-9/p13')
        await expect(browse.locator('.public-reading-invitation')).toHaveCount(0)
      }
      await browse.goto(base+'/bibliotheque/mondes')
      await expect(browse.locator('main a[href^="/bibliotheque/lignages"],main a[href^="/bibliotheque/complaintes"],main a[href^="/bibliotheque/articles"],main a[href^="/bibliotheque/monde-10"]')).toHaveCount(0)
      await game.goto(base+'/regles/metiers/intendant')
      await expect(game.locator('.public-reading-invitation')).toHaveCount(0)
      await game.goto(base+'/bibliotheque/monde-1')
      await expect(game.locator('.public-reading-invitation')).toHaveCount(0)

      await browse.goto(base)
      await browse.locator('.portal-hero').getByRole('link', { name: 'Rejoindre l’aventure' }).click()
      await expect(browse).toHaveURL(base + '/inscription')
      await browse.goto(base + '/decouvrir')
      await expect(browse.locator('.portal-discovery-fresco figcaption')).toContainText('Le Conseil se réunit autour de la carte des Portes.')
      await expect.poll(() => browse.locator('.portal-discovery-fresco img').evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      for (const path of ['/conditions', '/confidentialite', '/contact', '/atlas', '/connexion', '/maisons', '/lettre-intention']) {
        assert.equal((await fetch(base + path)).status, 200, path)
      }
      const account = randomUUID(), newcomer = token()
      await pool().query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,'Compte de démonstration','-','recette',true,'test')", [account, account + '@example.test'])
      await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '20 minutes')", [digest(newcomer), account])
      for (const [rawSession, destination] of [[raw, '/jeu'], [newcomer, '/accueil']]) {
        await member.addCookies([{ name: 'om_session', value: rawSession, url: base }])
        await game.goto(base)
        await expect(game.locator('.mast--public')).toHaveCount(0)
        await assertSignature(game.locator('.mast .brand'), '/')
        const link = game.locator('.portal-hero').getByRole('link', { name: 'Ouvrir mon espace' })
        await expect(link).toHaveAttribute('href', '/accueil')
        await link.click()
        await expect(game).toHaveURL(base + destination)
      }
      await member.addCookies([{ name: 'om_session', value: raw, url: base }])
      await browse.goto(base+'/atlas/ronce')
      await expect(browse.getByRole('heading',{name:'Ronce',exact:true})).toBeVisible()
      await expect(browse.locator('main a[href^="/carte"],main a[href^="/bibliotheque"]')).toHaveCount(0)
      await pool().query("INSERT INTO houses(id,name,state,mode,listed,description) VALUES('maison-demo','Les Compagnons de Recette','projet','Conservation',true,'Maison de recette'),('brouillon-demo','Brouillon de recette','projet','Conservation',false,'Privé')")
      await browse.goto(base+'/maisons')
      await expect(browse.getByText('Les Compagnons de Recette',{exact:true})).toBeVisible()
      await expect(browse.getByText('Brouillon de recette',{exact:true})).toHaveCount(0)
      await browse.goto(base+'/maisons/varkhan')
      await expect(browse.getByText('Lignage et membres')).toHaveCount(0)
      await expect(browse.locator('main .house-portrait img')).toHaveCount(1)
      await expect(browse.locator('main .emblem')).toHaveCount(1)
      await expect(browse.locator('main .salon-art')).toHaveCount(0)
      await expect(browse.locator('main a[href="/atlas/systemes/veyr"]')).toContainText('système de Veyr')
      const houseInvite=browse.locator('.public-reading-invitation')
      await expect(houseInvite.getByRole('heading')).toHaveText('Vous avez trouvé votre Maison ?')
      const oldOpen=(await pool().query("SELECT open FROM houses WHERE id='varkhan'")).rows[0].open
      await pool().query("UPDATE houses SET open=true WHERE id='varkhan'")
      await browse.reload()
      await expect(houseInvite.getByRole('link',{name:'Rejoindre cette Maison'})).toHaveAttribute('href','/inscription?suite=%2Fmaisons%2Fvarkhan')
      await pool().query("UPDATE houses SET open=false WHERE id='varkhan'")
      await browse.reload()
      await expect(houseInvite.getByRole('link',{name:'Rejoindre cette Maison'})).toHaveCount(0)
      await expect(houseInvite.getByRole('link',{name:'Rejoindre l’aventure'})).toHaveAttribute('href','/inscription')
      await pool().query("UPDATE houses SET open=$1 WHERE id='varkhan'",[oldOpen])
      await game.goto(base+'/maisons/varkhan')
      await expect(game.locator('.public-reading-invitation')).toHaveCount(0)
      await browse.goto(base+'/contact')
      for (const button of await browse.locator('main .button').all()) await assertReadableButton(browse,button,'contact')
      await browse.getByLabel('Nom ou pseudonyme').fill('Visiteur de recette')
      await browse.getByLabel('Adresse de réponse').fill('visiteur@demo.invalid')
      await browse.getByLabel('Objet').fill('Question de recette')
      await browse.getByLabel('Message',{exact:true}).fill('Message de recette locale.')
      await browse.getByRole('button',{name:'Envoyer mon message'}).click()
      await expect(browse.getByRole('status')).toContainText('accepté')
      const inbox=join(dir,'courrier')
      const mail=JSON.parse(await readFile(join(inbox,(await readdir(inbox))[0]),'utf8'))
      assert.equal(mail.to,'orga@outreciel.be')
      assert.equal(mail.replyTo,'visiteur@demo.invalid')
      const rejected=await fetch(base+'/action/contact',{method:'POST',headers:{origin:base,accept:'application/json'},body:new URLSearchParams({nom:'Test',email:'malformé',objet:'Échec',message:'Ne pas remettre',retour:'/contact'})})
      assert.equal((await rejected.json()).ok,false)
      assert.equal((await readdir(inbox)).length,1)
      await game.goto(base+'/jeu/ma-maison')
      await assertSignature(game.locator('.player-head .player-brand'), '/jeu')
      const palaceNav = game.getByRole('navigation',{name:'Dans ma Maison'})
      await expect(palaceNav.getByRole('link')).toHaveCount(7)
      await expect(palaceNav.getByRole('link',{name:'Archives'})).toHaveAttribute('href','/jeu/ma-maison?onglet=archives')
      await game.goto(base+'/bibliotheque/monde-9/p13')
      await expect(game.locator('figure.world-fresco img')).toBeVisible()
      console.log('Portail de 320 à 1440 px, accès directs, annuaire dynamique, Atlas, contact et espace membre vérifiés.')
      if (reference) {
        const referencePort = await freePort()
        referenceApp = await startPortal(referencePort, reference)
        for (const width of [375, 1440]) {
          await measurePortal(browser, 'http://127.0.0.1:' + referencePort, width, 'avant')
          await measurePortal(browser, base, width, 'apres')
        }
      }
      await pool().query("INSERT INTO war_sites(fief,source) SELECT id,'Recette locale' FROM fiefs LIMIT 1")
      await pool().query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
      await browse.goto(base)
      await expect(browse.getByText(/^La dimension stratégique se prépare/)).toHaveCount(0)
      await expect(browse.locator('.portal-home a[href^="/carte"]')).toHaveCount(0)
      console.log('Cycle stratégique ouvert : pas de mention de préparation ni d’accès public ajouté.')

      // V5.4 : scénario exclusivement local, à partir de deux comptes de recette.
      // Destinataire d’une autre Maison, fiche non publiée par défaut.
      const correspondent=await makeFixtureActor('ordan','Élise des Étoiles')
      await transaction(async db=>{
        await db.query("UPDATE houses SET listed=true WHERE id IN ('varkhan','ordan')")
        await db.query("UPDATE people SET published=true,sheet=sheet||'{\"portrait\":\"duc\"}'::jsonb WHERE id=$1",[actor.person])
        await db.query("UPDATE people SET published=false,sheet=sheet||'{\"portrait\":\"chevalier\"}'::jsonb WHERE id=$1",[correspondent.person])
        await db.query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(1,'possessions','{}') ON CONFLICT DO NOTHING")
        await db.query("INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
        await post(db,{id:'portail-missives/'+actor.person,cycle:1,kind:'dotation',label:'Recette des missives',detail:{person:actor.person}},
          [{asset:'C',units:20,from:'source:recette',to:personalAccount(actor.person)}])
        await awardAura(db,actor.person,8,'portail-missives/'+actor.person,'Recette des missives')
      })
      for(const width of [375,1440]){
        await game.setViewportSize({width,height:900})
        await game.goto(base+'/jeu/correspondances')
        await expect(game.locator('.section-navigation-banner')).toContainText('Correspondances')
        await expect(game.locator('.section-navigation-banner')).toHaveCount(1)
        await expect(game.locator('main .page-head')).toHaveCount(0)
        await expect(game.locator('main h1')).toHaveText('Correspondances')
        await expect(game.getByRole("link",{name:"Écrire une missive"})).toHaveCount(width<=900 ? 1 : 2)
        await expect(game.locator("link[rel=manifest]")).toHaveAttribute("href","/manifest.webmanifest")
        await game.locator(width<=900 ? '.section-navigation' : '.missive-new').getByRole('link',{name:'Écrire une missive'}).click()
        await expect(game).toHaveURL(base+'/jeu/correspondances?onglet=rediger')
        await expect(game.locator('.section-navigation-banner')).toHaveCount(1)
        await expect(game.locator('main .page-head')).toHaveCount(0)
        await game.waitForLoadState('networkidle')
        const composer=game.locator('.missive-composer')
        if(width<=900)await composer.getByRole('button',{name:'Joindre un don (facultatif)'}).click()
        await expect(composer.locator('.missive-balances')).toContainText('20 C')
        await expect(composer.locator('.missive-balances')).toContainText('8 pts')
        await composer.getByLabel('Rechercher un personnage').fill('elise etoiles')
        await composer.locator('.missive-contact-filters select').selectOption('ordan')
        const recipient = composer.getByRole('radio',{name:/Choisir Élise des Étoiles/})
        await expect(composer.locator('input[name="destinataire"]')).toHaveCount(1)
        await recipient.check()
        if(width<=900)await composer.getByRole('button',{name:'Modifier le destinataire'}).click()
        await expect(recipient).toBeChecked()
        await expect(composer.locator('.missive-contact.selected .missive-avatar svg')).toBeVisible()
        await expect(composer.locator('.missive-contact.selected a[href^="/personnages/"]')).toHaveCount(0)
        assert.ok(await game.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'missives '+width)
      }
      await game.setViewportSize({width:390,height:900})
      const composer=game.locator('.missive-composer')
      await composer.getByRole('button',{name:'Joindre un don (facultatif)'}).click()
      await composer.getByLabel('Objet',{exact:true}).fill('Invitation de recette')
      await composer.getByLabel('Texte de la missive').fill('Une invitation avec deux dons.')
      await composer.getByLabel('Crédits à offrir').fill('3')
      await composer.getByLabel('Aura à offrir (points)').fill('2')
      await expect(composer).toContainText('Restera disponible : 17 C')
      await expect(composer).toContainText('Restera disponible : 6 pts')
      await composer.getByRole('checkbox',{name:/Je confirme la réservation/}).check()
      await composer.getByRole('button',{name:'Envoyer la missive'}).click()
      await expect(game).toHaveURL(/\/jeu\/correspondances\?onglet=envoyees#missive-/)
      await expect(game.locator('.political-ledger')).toContainText('Invitation de recette')
      await expect(game.locator('.missive-identity')).toContainText('Élise des Étoiles')
      await expect(game.locator('.missive-identity .missive-avatar svg')).toBeVisible()
      await expect(game.locator('.missive-identity a[href^="/personnages/"]')).toHaveCount(0)
      await expect(game.locator('.political-ledger')).toContainText('Don de crédits · 3 C')
      await expect(game.locator('.political-ledger')).toContainText('Don d’Aura · 2 points')
      assert.equal(await available(pool(),personalAccount(actor.person),'C'),17)
      assert.equal((await auraBalance(pool(),actor,actor.person))?.available,6)
      const recipientSession=token()
      await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '20 minutes')",[digest(recipientSession),correspondent.id])
      await member.addCookies([{name:'om_session',value:recipientSession,url:base}])
      await game.goto(base+'/jeu/correspondances?onglet=recues')
      await game.locator('.missive-preview').click()
      const identity=game.locator('.missive-identity')
      const publicLink=identity.getByRole('link',{name:/Consulter la fiche publique de/})
      await expect(publicLink).toHaveAttribute('href','/personnages/'+actor.person)
      await expect(identity.locator('img')).toHaveAttribute('src','/art/duc.webp')
      await expect.poll(()=>identity.locator('img').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      await publicLink.click()
      await expect(game).toHaveURL(base+'/personnages/'+actor.person)
      await game.goto(base+'/jeu/correspondances?onglet=recues')
      await game.locator('.missive-preview').click()
      await game.getByRole('button',{name:'Accepter les crédits'}).click()
      await expect(game.locator('.political-ledger')).toContainText('Accepté')
      await game.getByRole('button',{name:'Accepter le don',exact:true}).click()
      await expect(game.locator('.political-ledger')).toContainText('Don d’Aura · 2 points · accepté')
      assert.equal(await available(pool(),personalAccount(correspondent.person),'C'),3)
      assert.equal((await auraBalance(pool(),correspondent,correspondent.person))?.available,2)
      await game.locator('.missive-identity').getByRole('link',{name:'Répondre'}).click()
      await expect(game).toHaveURL(base+'/jeu/correspondances?onglet=rediger&destinataire='+actor.id)
      await expect(game.locator('.missive-composer input[name="destinataire"]:checked')).toHaveValue(actor.id)
      await game.getByRole('button',{name:'Modifier le destinataire'}).click()
      await expect(game.locator('.missive-contact.selected a[href="/personnages/'+actor.person+'"]')).toBeVisible()
      console.log('Missives : annuaire inter-Maisons, miniatures, fiche publique, réponse présélectionnée et dons.')

    }
  } finally {await browser.close()}
} finally {
  await stopPortal(referenceApp)
  await stopPortal(app)
  await closeTestPool(pool());await cluster.stop();await rm(dir,{recursive:true,force:true})
}
