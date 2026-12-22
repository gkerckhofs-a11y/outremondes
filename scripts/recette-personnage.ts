import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect, type BrowserContext } from '@playwright/test'
import sharp from 'sharp'
import { openSession } from '../lib/auth'
import { getPerson } from '../lib/characters'
import { one, pool, transaction } from '../lib/db'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from '../tests/campagne-terrestre'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'

const captures = process.env.OUTRECIEL_CAPTURES
const cluster = await startCluster()
const port = await freePort()
const base = 'http://127.0.0.1:' + port
Object.assign(process.env,{
  DATABASE_URL:cluster.url,APP_URL:base,CAMPAIGN_KIND:'test',
  OUTRECIEL_V51_LEGAL:'1',OUTRECIEL_V51_EDITORIAL:'1',OUTRECIEL_ORACLE_RECETTE:'1',
  OUTRECIEL_V51_SOUFFLE:'1',OUTRECIEL_GOUVERNEMENT_RECETTE:'1',
})
let server: ChildProcess | undefined
const db = pool()
try {
  await migrate()
  const actor = await makeFixtureActor('varkhan','Fidèle fictif',['ARCHIVES'])
  const friend = await makeFixtureActor('varkhan','Correspondant fictif')
  const accepted = async (fixture: typeof actor) => transaction(async c => {
    await acceptLegalTerms(c,fixture.id,{majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise')
    return openSession(c,{id:fixture.id,email:fixture.id+'@example.test',resume:'/personnage'},false)
  })
  const [{raw}, relative] = await Promise.all([accepted(actor),accepted(friend)])
  await db.query(
    `UPDATE people SET active_at=now(),published=true,sheet=sheet||$2::jsonb WHERE id=$1`,
    [actor.person,JSON.stringify({présentation:'Je veille sur les archives.', histoire:'Récit réservé au titulaire.',
      pronoms:'Pronom privé', diffusionIdentité:'privée', portrait:'chevalier'})],
  )
  await db.query("INSERT INTO aura_settings(enabled) VALUES(true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
  await db.query("INSERT INTO family(a,b,kind,proposed_by,state) VALUES($1,$2,'filiation',$3,'reconnu')",[friend.person,actor.person,actor.id])
  server = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],{stdio:'ignore'})
  for (let i=0; i<80; i++) {
    try { if ((await fetch(base)).ok) break } catch {}
    if (i===79) throw Error('Le serveur de recette ne répond pas.')
    await delay(250)
  }

  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,args:['--disable-dev-shm-usage']})
  try {
    async function signIn(context: BrowserContext, session: string) {
      await context.addCookies([{name:'om_session',value:session,url:base}])
    }
    const anon = await browser.newPage()
    await anon.goto(base+'/personnage?onglet=chroniques&vue=journal')
    assert.match(anon.url(),/\/connexion\?suite=/u)
    await anon.close()

    const context = await browser.newContext()
    await signIn(context,raw)
    const page = await context.newPage()
    const tabs = page.getByRole('navigation',{name:'Dans mon personnage'})
    const current = tabs.locator('[aria-current="page"]')
    const sections = [
      ['nexus','Mon Nexus','Mon Nexus complet'], ['dignites','Ma légende','Ma légende'],
      ['patrimoine','Patrimoine','Mes finances'],
      ['carriere','Carrière','Mon métier'], ['mail','Correspondances','Correspondances'],
    ] as const
    if (captures) await mkdir(captures,{recursive:true})
    async function capture(name: string) {
      if (!captures) return
      const bitmap = await page.screenshot({fullPage:true,animations:'disabled'})
      await sharp(bitmap).resize({width:1050,withoutEnlargement:true}).webp({quality:79}).toFile(join(captures,name+'.webp'))
    }
    for (const width of [360,390,768,1280,1440]) {
      await page.setViewportSize({width,height:900})
      await page.goto(base+'/personnage')
      const compact = width <= 900
      if (compact) {
        await expect(page.getByRole('navigation',{name:'Rubriques du personnage'})).toBeVisible()
      } else {
        await expect(current).toHaveAccessibleName('Mon Nexus')
        await expect(tabs.getByRole('link')).toHaveCount(sections.length)
      }
      for (const [key, name, shortcut] of sections) {
        if (compact) {
          if (key !== 'nexus') await page.goto(base+'/personnage')
          await page.locator('.character-menu').getByRole('link',{name:new RegExp('^'+shortcut)}).click()
        } else {
          await tabs.getByRole('link',{name,exact:true}).click()
        }
        if (key === 'mail') {
          await expect(page).toHaveURL(base+'/jeu/correspondances')
          await expect(page.getByRole('heading',{name,level:1})).toBeVisible()
          await expect(page.getByRole('navigation',{name:'Boîte de correspondance'})).toBeVisible()
        } else {
          await expect(page).toHaveURL(base+'/personnage?onglet='+key)
          await expect(page.locator('.personal-dossier')).toBeVisible()
          if (!compact) await expect(current).toHaveAccessibleName(name)
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1), width+' px, '+name)
        if (width===390 || width===1440) await capture(key+'-'+width)
      }
    }
    await page.reload()
    await expect(page.getByRole('heading',{name:'Correspondances',level:1})).toBeVisible()
    await page.goBack()
    await expect(current).toHaveAccessibleName('Carrière')

    await page.goto(base+'/personnage')
    await tabs.getByRole('link',{name:'Mon Nexus',exact:true}).focus()
    await page.keyboard.press('Tab')
    await expect(tabs.getByRole('link',{name:'Ma légende',exact:true})).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(current).toHaveAccessibleName('Ma légende')
    await expect(page.getByRole('region',{name:'Mon cercle familial'})).toContainText('Correspondant fictif')

    const historical = [
      ['/personnage?onglet=fiche','Mon Nexus'], ['/personnage?onglet=modifier','Mon Nexus'],
      ['/personnage?onglet=identite','Mon Nexus'], ['/personnage?onglet=competences','Carrière'],
      ['/personnage?onglet=titres','Ma légende'], ['/personnage?onglet=famille','Ma légende'],
      ['/personnage?onglet=lignage','Ma légende'], ['/personnage?onglet=chroniques','Ma légende'],
      ['/personnage?onglet=patrimoine','Patrimoine'], ['/jeu/metier','Carrière'],
      ['/jeu/patrimoine','Mon Nexus'], ['/jeu/professions?origine=personnage','Carrière'],
    ]
    for (const [path, name] of historical) {
      const response = await page.goto(base+path)
      assert.equal(response?.status(),200,path)
      await expect(current).toHaveAccessibleName(name)
    }

    await page.goto(base+'/personnage?onglet=identite&vue=modifier')
    await capture('modifier-1440')
    await page.setViewportSize({width:390,height:900})
    await capture('modifier-390')
    await page.getByLabel('Présentation publique').fill('Les archives rouvrent demain.')
    await page.getByRole('button',{name:'Enregistrer',exact:true}).click()
    await expect(page.getByRole('status')).toContainText('Modification enregistrée')
    await expect(page.locator('.personal-tabs [aria-current="page"]')).toContainText('Mon Nexus')
    await expect(page.getByLabel('Présentation publique')).toHaveValue('Les archives rouvrent demain.')
    const person = (await getPerson(db,actor.id))!
    const partial = await page.request.post(base+'/action/fiche',{headers:{origin:base,accept:'application/json'},
      form:{revision:String(person.revision),présentation:'Les archives sont ouvertes.'}})
    assert.equal((await partial.json()).ok,true)
    assert.equal((await getPerson(db,actor.id))?.published,true)

    await page.goto(base+'/personnage?onglet=chroniques&vue=journal')
    await page.getByLabel('Titre du souvenir').fill('Retour aux Verrières')
    await page.getByLabel('Texte du souvenir').fill('Un <b>souvenir</b> réservé.')
    await page.getByRole('button',{name:'Enregistrer le souvenir',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Retour aux Verrières',exact:true})).toBeVisible()
    await expect(page.locator('.personal-journal .personal-prose')).toHaveText('Un <b>souvenir</b> réservé.')
    await expect(page.locator('.personal-journal .personal-prose b')).toHaveCount(0)
    await capture('journal-390')
    await page.setViewportSize({width:1440,height:900})
    await capture('journal-1440')

    const other = await browser.newContext()
    await signIn(other,relative.raw)
    const otherPage = await other.newPage()
    const longName = 'Héritière fictive des Hautes-Verrières du Passage de l’Aube'
    await db.query("UPDATE people SET sheet=sheet||jsonb_build_object('nom',$2::text) WHERE id=$1",[friend.person,longName])
    await otherPage.setViewportSize({width:360,height:800})
    await otherPage.goto(base+'/personnage?onglet=chroniques&vue=journal')
    await expect(otherPage.getByRole('heading',{name:longName,level:1,exact:true})).toBeVisible()
    assert.ok(await otherPage.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1))
    await expect(otherPage.getByText('Retour aux Verrières',{exact:true})).toHaveCount(0)
    await db.query("UPDATE people SET sheet=sheet||jsonb_build_object('nom',$2::text) WHERE id=$1",[friend.person,'Correspondant fictif'])
    await otherPage.goto(base+'/personnages/'+actor.person)
    await expect(otherPage.getByText('Les archives sont ouvertes.',{exact:true})).toBeVisible()
    await expect(otherPage.getByText('Récit réservé au titulaire.',{exact:true})).toHaveCount(0)
    await expect(otherPage.getByText('Pronom privé',{exact:true})).toHaveCount(0)
    await expect(otherPage.getByText('Aura disponible',{exact:false})).toHaveCount(0)

    await page.getByText('Partager par missive',{exact:true}).click()
    await page.getByLabel('Destinataire').selectOption({label:'Correspondant fictif'})
    await page.getByLabel('Je confirme l’envoi de cette copie privée.').check()
    await page.getByRole('button',{name:'Envoyer le souvenir'}).click()
    await expect(page.getByRole('status')).toContainText('Souvenir envoyé')
    await otherPage.goto(base+'/jeu/correspondances')
    await otherPage.getByRole('link',{name:/Souvenir · Retour aux Verrières/}).click()
    await expect(otherPage.getByRole('heading',{name:'Souvenir · Retour aux Verrières'})).toBeVisible()
    await expect(otherPage.getByText('Un <b>souvenir</b> réservé.',{exact:true})).toBeVisible()

    await page.goto(base+'/personnage?onglet=identite&vue=cloture')
    await page.getByLabel('Je demande la reconnaissance du décès de mon personnage et comprends les conséquences sur son Aura.').check()
    await page.getByRole('button',{name:'Demander la reconnaissance'}).click()
    await expect(page.getByText(/en attente de décision/)).toBeVisible()
    await page.getByRole('button',{name:'Retirer ma demande'}).click()
    await expect(page.getByRole('status')).toContainText('Votre demande a été retirée')
    assert.equal((await one(db,'SELECT state FROM people WHERE id=$1',[actor.person]))?.state,'actif')

    await other.close()
    await context.close()
    console.log('Personnages fictifs · cinq largeurs, cinq entrées, navigation au clavier, routes historiques, formulaire, publication, journal, partage et retrait de la demande de décès.')
  } finally { await browser.close() }
} finally {
  if (server && server.exitCode===null && server.signalCode===null) {
    const stopped=once(server,'exit')
    server.kill()
    await stopped
  }
  await closeTestPool(db)
  await cluster.stop()
}
