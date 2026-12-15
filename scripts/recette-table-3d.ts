/** Après npm run build, lancer node --import tsx scripts/recette-table-3d.ts.
 * La base, les comptes et les ordres sont créés pour cet essai puis supprimés. */
import { chromium, expect, type Browser, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { digest, token } from '../lib/auth'
import { readCampaignChapter } from '../lib/campaign-replay'
import { one, pool, transaction } from '../lib/db'
import { houseAccount, post } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { warHref, warRooms } from '../lib/palace-routes'
import { migrate } from '../lib/setup'
import { staffWar, warAction } from '../lib/war-command'
import { registerLegion } from '../lib/war-cycle'
import { launchSquadron, navalAction, porters } from '../lib/war-orbit'
import { seedAtlasReview } from '../lib/welcome-catalogue'
import { freeze, landFixture, makeFixtureActor, publishStep, warrant } from '../tests/campagne-terrestre'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'

const table = warHref()
const legion = 'garde-ronce-valdrenn-1', fleet = 'flottille-valdrenn-1'

async function exercise() {
  const { staff } = await landFixture()
  const lord = await makeFixtureActor('valdrenn', 'Isaline des Verrières')
  const rival = await makeFixtureActor('ordan', 'Elian de Ronce')
  const observer = await makeFixtureActor('valdrenn', 'Victoire des Verrières')
  await transaction(async db => {
    await seedAtlasReview(db)
    for (const module of ['cohortes', 'orbite']) await configureIndividualModule(db, staff, { module, actif:'oui' })
    for (const [house, actor, home, dock] of [['valdrenn', lord, 'ilyne', 'ilyne'], ['ordan', rival, 'ronce', 'solance']] as const) {
      await db.query("UPDATE houses SET mode='Expansion',listed=true WHERE id=$1", [house])
      const act = await one(db, "INSERT INTO acts(house,kind,actor,details) VALUES($1,'commandement de démonstration',$2,'{}') RETURNING id", [house, staff.id])
      await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)', [house, actor.person, act!.id])
      for (const fief of house === 'ordan' ? [home, dock, 'selas'] : [home]) {
        await db.query("UPDATE fiefs SET holder=$2,controller=$2,kind='attribué',ancestral=NULL WHERE id=$1", [fief, house])
        await staffWar(db, staff, { operation:'site', fief, source:'Exercice des Verrières' })
      }
      await post(db, { id:'dotation/table-3d/'+house, cycle:null, kind:'essai', label:'Réserve des Verrières', detail:{} }, [
        {asset:'C',units:40,from:'source:essai',to:houseAccount(house)},
        {asset:'V',units:12,from:'source:essai',to:houseAccount(house),fief:home},
        ...(house === 'ordan'
          ? [{asset:'V' as const,units:8,from:'source:essai',to:houseAccount(house),fief:dock}]
          : [{asset:'N' as const,units:1,from:'source:essai',to:porters,fief:home}]),
      ])
    }
  })
  await publishStep(staff, 1, 'ouvrir')
  await transaction(async db => {
    for (const [house, home, dock, count, name] of [
      ['valdrenn','ilyne','ilyne',3,'Légion des Verrières'], ['ordan','ronce','solance',2,'Veilleurs de Ronce'],
    ] as const) {
      for (let i=1; i<=count; i++) await registerLegion(db, 1, house, home, 'ronce-'+house+'-'+i)
      for (let i=1; i<count; i++) await launchSquadron(db, 1, house, dock, house+'-'+i)
      await db.query('UPDATE war_groups SET display_name=$2 WHERE place=$1', [home, name])
    }
  })
  await warrant(staff, 'valdrenn', 1, 25)
  await warrant(staff, 'ordan', 1, 25)
  return { lord, rival, staff, observer }
}

async function resolveCycle({ lord, rival, staff }: Awaited<ReturnType<typeof exercise>>) {
  const order = { operation:'ordre', cycle:'1', version:'0', depot:'ilyne', ordre:'attaquer' }
  await transaction(async db => {
    await warAction(db, lord, { ...order, groupe:legion, cible:'ronce' })
    await warAction(db, rival, { ...order, groupe:'garde-ronce-ordan-1', ordre:'tenir', depot:'ronce', repli1:'selas' })
    await navalAction(db, staff, { operation:'passage',cycle:'1',groupe:fleet,destination:'solance',depot:'ilyne',actif:'oui' })
    await navalAction(db, lord, { ...order, groupe:fleet, cible:'solance' })
  })
  await freeze(staff, 1)
  await publishStep(staff, 1, 'publier')
  const chapter = await readCampaignChapter(pool(), 1)
  expect(chapter?.dispatches).toEqual(expect.arrayContaining([
    expect.objectContaining({ army:legion, origin:'ilyne', destination:'ronce', verdict:'victoire' }),
    expect.objectContaining({ army:'garde-ronce-ordan-1', destination:'selas', retreat:true }),
    expect.objectContaining({ army:fleet, origin:'orbite/meros', destination:'orbite/solance', verdict:'victoire' }),
  ]))
}

const captures = process.env.OUTRECIEL_CAPTURES
const check = expect.configure({ timeout: 15_000 })
async function snapshot(page: Page, file: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), file).toBe(true)
  if (captures) {
    await mkdir(captures, { recursive:true })
    await page.screenshot({path:join(captures,file+'.png'),animations:'disabled'})
  }
}

async function headquarters(page: Page) {
  for (const [id,label,query] of [[legion,'légion','&monde=ilyne'], [fleet,'flottille','&orbite=1&systeme=meros']]) {
    await page.goto(warHref('etat-major'))
    const link = page.locator('#'+id).getByRole('link', {name:'Voir cette '+label+' sur la Table de guerre'})
    await check(link).toHaveAttribute('href', table+query)
    await link.click()
    await check(page.locator('.war-globe.wg-ready')).toBeVisible()
    const detail = page.locator('.war-detail')
    await check(detail.locator('input[name="groupe"]')).toHaveValue(id)
    if (id===legion) await check(detail.locator('h2')).toHaveText('Ilyne')
    else await check(detail.getByRole('region', {name:'Ordre orbital'})).toContainText('Origine · Meros')
  }
  console.log('Retour depuis l’état-major vers la légion d’Ilyne et la flottille en orbite de Meros vérifié.')
}

async function checkRooms(page: Page) {
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:width===390?844:940})
    for (const [id,label,href] of warRooms) {
      await page.goto(href)
      const deck = page.locator('.war-deck')
      await check(deck.locator('.war-cycle-briefing h1')).toHaveText(label)
      await check(page.locator('.war-navigation')).toHaveCount(1)
      if (width===390) await deck.locator('.palace-mobile-nav summary').click()
      const menu = page.getByRole('navigation',{name:'Salle de guerre',exact:true})
      await check(menu.getByRole('link')).toHaveCount(warRooms.length)
      await check(menu.locator('[aria-current="location"]')).toHaveAttribute('href',href)
      if (width===390) await deck.locator('.palace-mobile-nav summary').click()
      await deck.scrollIntoViewIfNeeded()
      await snapshot(page,'onglet-'+width+'-'+id)
    }
  }
  await page.setViewportSize({width:1440,height:940})
  console.log('Sept onglets vérifiés sur ordinateur et mobile.')
}

async function command(page: Page) {
  await page.goto(table)
  const navigation = page.locator('.war-deck').getByRole('navigation', { name:'Salle de guerre', exact:true })
  for (const [, label, href] of warRooms) {
    await check(navigation.getByRole('link', {name:label, exact:true})).toHaveAttribute('href', href)
    expect((await page.request.get(href, {maxRedirects:0})).status(), label).toBe(200)
  }
  const globe = page.locator('.war-globe.wg-ready')
  const canvas = globe.locator('canvas')
  await check(canvas).toBeVisible()
  await canvas.scrollIntoViewIfNeeded()
  await check(globe.locator('[data-system]')).toHaveCount(9)
  await check(globe.locator('[data-system="Meros"]').locator('..')).toHaveAttribute('style', /translate3d/)
  await snapshot(page, 'table-imperium')
  const meros = globe.locator('[data-system="Meros"]')
  await meros.click()
  await check(page.getByLabel('Système', {exact:true})).toHaveValue('Meros')
  const ronce = globe.locator('[data-world="ronce"]')
  await ronce.click()
  await check(page.locator('.war-detail h2')).toHaveText('Ronce')
  await check(page.locator('.war-detail')).toContainText('Effectif non communiqué')
  await check(page.locator('.war-detail .order-dossier')).toHaveCount(0)
  await check(page.locator('.war-detail .world-atlas-link')).toHaveAttribute('href','/atlas/ronce')
  await snapshot(page, 'table-ronce')
  await page.getByRole('button', {name:'Filtres', exact:true}).click()
  const own = page.getByRole('checkbox', {name:'Mes formations'})
  await own.check()
  await check(ronce).toBeHidden()
  await check(globe.locator('[data-world="ilyne"]')).toBeVisible()
  await own.uncheck()
  await ronce.click()
  await page.getByRole('button', {name:'Carte classique', exact:true}).click()
  await check(canvas).toBeHidden()
  await check(page.locator('.war-detail h2')).toHaveText('Ronce')
  await page.getByRole('button', {name:'Carte 3D', exact:true}).click()
  await check(ronce).toBeVisible()
  await check(page.locator('.war-detail h2')).toHaveText('Ronce')
  console.log('Carte 3D initiale, sélection de Meros et Ronce, fiche adverse, bascule 2D et retour 3D vérifiés.')
  const roster = page.getByRole('region', {name:'Forces de ma Maison'})
  await page.getByRole('button', {name:'Mes forces',exact:true}).click()
  await check(roster).toBeInViewport()
  await roster.getByRole('button').filter({hasText:'Légion des Verrières'}).click()
  await check(page.locator('.war-detail')).toContainText('3 cohortes')
  await page.getByText('Préparer et sceller un ordre').click()
  await page.getByLabel('Ordre du groupe').selectOption('attaquer')
  await page.getByRole('button', {name:'Choisir sur la carte', exact:true}).click()
  await ronce.click()
  await check(page.getByLabel('Fief visé')).toHaveValue('ronce')
  await check(page.locator('.war-detail h2')).toHaveText('Ilyne')
  await check(globe.locator('.order-land-trace')).toBeVisible()
  await roster.getByRole('button').filter({hasText:'Orbite de Meros'}).click()
  const orbit = page.getByRole('region', {name:'Ordre orbital'})
  await orbit.getByLabel('Ordre de la flottille').selectOption('attaquer')
  await orbit.getByRole('button', {name:'Destination sur la carte'}).click()
  await globe.locator('[data-orbit="meros"]').click()
  await check(page.getByRole('status').filter({hasText:'Cible indisponible'})).toBeVisible()
  const solance = globe.locator('[data-orbit="solance"]')
  await solance.focus()
  await page.keyboard.press('Enter')
  await check(orbit.getByLabel('Destination')).toHaveValue('solance')
  await check(page.locator('.order-orbit-trace')).toBeVisible()
  await canvas.scrollIntoViewIfNeeded()
  await snapshot(page, 'table-route')
  expect(await one(pool(),'SELECT 1 FROM war_orders')).toBeUndefined()
  expect(await one(pool(),'SELECT 1 FROM war_order_drafts')).toBeUndefined()
  console.log('Choix terrestre sur la carte et destination orbitale au clavier sans modification de campagne.')
}

async function consultation(page: Page) {
  await page.goto(table+'&systeme=meros&monde=ilyne')
  const globe = page.locator('.war-globe.wg-ready')
  await check(globe.locator('canvas')).toBeVisible()
  await check(page.locator('.war-detail h2')).toHaveText('Ilyne')
  await check(page.locator('.war-detail')).toContainText('Effectif non communiqué')
  await check(page.locator('.order-dossier')).toHaveCount(0)
  await globe.scrollIntoViewIfNeeded()
  const pin = globe.locator('[data-world="ilyne"]').locator('..')
  await check(pin).toHaveAttribute('style', /translate3d/)
  await check(pin.locator('button')).toBeInViewport()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await snapshot(page, 'table-mobile')
  await page.getByRole('button',{name:'Plein écran',exact:true}).tap()
  await check(globe).toBeInViewport({ratio:.90})
  await check(globe.locator('[data-world="ronce"] .wg-name')).toBeVisible()
  await page.getByRole('button',{name:'Commandes de la Salle'}).tap()
  const toggle = page.locator('.war-deck .palace-navigation-3 summary')
  await toggle.tap()
  const links = page.getByRole('navigation', {name:'Salle de guerre',exact:true}).getByRole('link')
  await check(links).toHaveCount(warRooms.length)
  await toggle.tap()
  await page.getByRole('button',{name:'Masquer les commandes'}).tap()
  await page.getByRole('button',{name:'Quitter le plein écran',exact:true}).tap()
  await globe.locator('[data-world="ronce"]').tap()
  await check(page.locator('.war-detail h2')).toHaveText('Ronce')
  await page.goto(table+'&systeme=meros&orbite=1')
  await check(page.locator('.war-detail')).toContainText('Effectif non communiqué')
  await check(page.locator('.order-dossier')).toHaveCount(0)
  await page.goto('/carte')
  await check(page.locator('.war-table')).toBeVisible()
  await check(page.locator('.war-globe')).toHaveCount(0)
  await check(page.locator('.order-dossier')).toHaveCount(0)
  console.log('Sur téléphone, accès direct et tactile sans mandat, effectifs confidentiels et projection officielle vérifiés.')
}

async function training(page: Page) {
  await page.getByRole('button', {name:'Exercice de Ronce', exact:true}).click()
  const scene = page.locator('.war-ronce')
  await check(scene).toHaveAttribute('data-mode', 'ready')
  await check(scene.locator('canvas')).toBeVisible()
  await scene.scrollIntoViewIfNeeded()
  await snapshot(page,'table-exercice')
  const results = ['Valdrenn prend Ronce', 'Statu quo sur Ronce', 'Ordan tient bon']
  for (const [i, title] of results.entries()) {
    await scene.getByRole('button', {name:'Scénarios'}).click()
    await scene.locator('.ronce-option').nth(i).click()
    await scene.locator('.ronce-steps button').last().click()
    await check(scene.locator('.ronce-title')).toHaveText(title)
  }
  expect(await one(pool(),'SELECT 1 FROM war_orders')).toBeUndefined()
  expect(await one(pool(),'SELECT 1 FROM war_order_drafts')).toBeUndefined()
  await page.getByRole('button', {name:'Retour à la campagne'}).click()
  await check(page.getByRole('region',{name:'Ordre orbital'}).getByLabel('Destination')).toHaveValue('solance')
  console.log('Trois variantes de l’exercice de Ronce vérifiées hors campagne, destination en préparation conservée.')
}

async function archive(page: Page) {
  await page.goto(table)
  await check(page.locator('.war-globe.wg-ready')).toBeVisible()
  await check(page.getByRole('link', {name:'Revivre le cycle 1'})).toHaveAttribute('href',table+'&cycle=1')
  await page.getByRole('button', {name:'Registres',exact:true}).click()
  await check(page.getByLabel('Archives de campagne')).toBeInViewport()
  await page.getByLabel('Archives de campagne').selectOption('1')
  await page.getByRole('button', {name:'Relire le cycle'}).click()
  const scene = page.locator('.war-replay-3d')
  await check(scene.locator('canvas')).toBeVisible()
  for (const [formation, place] of [[legion, 'Ronce'], [fleet, 'Solance']]) {
    await scene.getByLabel('Suivre une formation').selectOption(formation)
    await scene.getByRole('button', {name:'Engagement',exact:true}).click()
    await scene.locator('canvas').scrollIntoViewIfNeeded()
    await snapshot(page, 'table-archive-'+formation)
    await scene.getByRole('button', {name:'Bilan',exact:true}).click()
    await check(scene.getByRole('heading', {name:'Victoire',exact:true})).toBeVisible()
    await check(scene.locator('.war-replay-register')).toContainText(place)
    if (formation === legion) await check(scene.locator('.war-replay-register')).toContainText('Sélas')
  }
  await page.locator('.war-replay-modes').getByRole('button',{name:'Vue classique'}).click()
  await check(page.locator('.campaign-replay')).toBeVisible()
  await check(page.getByLabel('Suivre une formation')).toHaveValue(fleet)
  await page.goto(warHref('rapports'))
  const orbital = page.locator('#rapports details').filter({ hasText:'Opération orbitale' })
  await orbital.locator('summary').click()
  const replay = orbital.getByRole('link', {name:'Revivre le cycle 1 sur la Table de guerre'})
  await check(replay).toHaveAttribute('href',table+'&cycle=1&formation='+fleet)
  await replay.click()
  await check(scene.getByLabel('Suivre une formation')).toHaveValue(fleet)
  await check(scene.locator('canvas')).toBeVisible()
  console.log('Archives du cycle publié, victoires terrestre et orbitale, repli et vue classique vérifiés.')
}

const cluster = await startCluster()
const port = await freePort(), base = 'http://127.0.0.1:'+port
Object.assign(process.env, { DATABASE_URL:cluster.url, OUTRECIEL_LOCAL_EXERCISES:'1',CAMPAIGN_KIND:'test', APP_URL:base, MAIL_MODE:'file', NEXT_TELEMETRY_DISABLED:'1' })
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined
const errors:string[] = []
let server: ReturnType<typeof spawn> | undefined, browser: Browser | undefined
async function open(account: string, phone = false) {
  const page = await browser!.newPage({
    baseURL:base, locale:'fr-BE', viewport:phone ? {width:390,height:844} : {width:1440,height:940},
    reducedMotion:phone ? 'reduce' : 'no-preference', hasTouch:phone,
  })
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname) })
  const raw = token()
  await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '10 minutes')", [digest(raw), account])
  await page.context().addCookies([{name:'om_session',value:raw,url:base}])
  page.setDefaultTimeout(15_000)
  return page
}

try {
  await migrate()
  const actors = await exercise()
  server = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'ignore',env:process.env})
  await expect.poll(async () => { try { return (await fetch(base+'/connexion')).ok } catch { return false } }, {timeout:30000}).toBe(true)
  browser = await chromium.launch({executablePath,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const page = await open(actors.lord.id)
  await checkRooms(page)
  await headquarters(page)
  await command(page)
  await training(page)
  const mobile = await open(actors.observer.id, true)
  await consultation(mobile)
  await mobile.close()
  await resolveCycle(actors)
  await archive(page)
  await browser.close()
  browser = await chromium.launch({executablePath,args:['--disable-dev-shm-usage','--disable-webgl']})
  const fallback = await open(actors.observer.id, true)
  await fallback.goto(table)
  await check(fallback.locator('.war-stage .sector-button').first()).toBeVisible()
  await check(fallback.locator('.war-globe canvas')).toBeHidden()
  await check(fallback.locator('.order-dossier')).toHaveCount(0)
  await fallback.getByRole('button', {name:'Exercice de Ronce', exact:true}).click()
  await check(fallback.locator('.war-ronce')).toHaveAttribute('data-mode', 'classic')
  await fallback.goto(table+'&cycle=1')
  await check(fallback.locator('.campaign-replay')).toBeVisible()
  expect(errors).toEqual([])
  console.log('Carte classique vérifiée sans WebGL. Aucun incident navigateur ni erreur HTTP.')
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const stopped = new Promise(resolve => server!.once('exit', resolve))
    server.kill()
    await stopped
  }
  await closeTestPool(pool())
  await cluster.stop()
}
