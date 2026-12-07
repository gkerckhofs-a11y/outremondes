import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import sharp from 'sharp'
import { pool } from '../lib/db'
import { digest, token } from '../lib/auth'
import { migrate } from '../lib/setup'
import { closeTestPool, freePort, startCluster } from '../tests/cluster'
import { makeFixtureActor } from '../tests/campagne-terrestre'

const cluster=await startCluster(),dir=await mkdtemp(join(tmpdir(),'outreciel-portail-')),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,APP_URL:base,OUTREMONDES_LOCAL_DIR:dir,MAIL_MODE:'file'})
let app:ReturnType<typeof spawn>|undefined
try {
  await migrate()
  const actor=await makeFixtureActor('varkhan','Personnage de démonstration'),raw=token()
  await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '20 minutes')",[digest(raw),actor.id])
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],{env:process.env,stdio:'ignore'})
  for(let i=0;i<80;i++){
    try { if((await fetch(base+'/connexion')).ok)break }catch{}
    if(i===79)throw Error('Le portail de recette ne répond pas.')
    await delay(250)
  }
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
  try {
    const member=await browser.newContext({viewport:{width:1440,height:950}})
    await member.addCookies([{name:'om_session',value:raw,url:base}])
    const game=await member.newPage()
    if(process.argv.includes('--illustrations')){
      const folder='public/art/portail'
      await mkdir(folder,{recursive:true})
      await game.goto(base+'/carte/manoeuvres')
      const map=game.locator('.war-stage')
      await map.locator('svg.strategic-svg').waitFor()
      await sharp(await map.screenshot()).resize(1000,680,{fit:'cover',position:'attention',withoutEnlargement:true}).webp({quality:82}).toFile(join(folder,'table-de-guerre.webp'))
      await game.goto(base+'/jeu')
      await expect(game.getByText('Personnage de démonstration',{exact:false}).first()).toBeVisible()
      await sharp(await game.screenshot()).resize(1000,680,{fit:'cover',position:'attention',withoutEnlargement:true}).webp({quality:82}).toFile(join(folder,'terminal.webp'))
      console.log('Illustrations créées sur un compte et une campagne de démonstration.')
    }else{
      const ctx=await browser.newContext()
      for(const width of [390,1440]){
        const page=await ctx.newPage()
        await page.setViewportSize({width,height:900})
        await page.goto(base+'/')
        for(const title of ['Un empire au crépuscule de sa grandeur','Une autre manière de vivre le jeu de rôle grandeur nature','Lorsque la rencontre s’achève, l’aventure continue','Trouvez votre place dans l’Imperium'])
          await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible()
        const nav=page.getByRole('navigation',{name:width===390?'Navigation mobile':'Navigation principale'})
        if(width===390)await page.locator('.mobile-menu summary').click()
        await expect(nav.getByRole('link')).toHaveCount(5)
        await expect(nav.getByRole('link',{name:'Accueil',exact:true})).toHaveAttribute('aria-current','page')
        await expect(page.locator('.mast a[href="/connexion"]')).toBeVisible()
        await expect(page.locator('.mast a[href="/inscription"]')).toBeVisible()
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
        for(const asset of await page.locator('.portal-home picture img,.portal-pictures img').all()){
          await asset.scrollIntoViewIfNeeded()
          await expect.poll(()=>asset.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
        }
        await page.close()
      }
      for(const path of ['/institutions','/carte?monde=ronce','/jeu/table-de-guerre','/rencontres','/regles','/gazette','/actualite','/bibliotheque?q=charte','/personnages/x','/maisons/varkhan/lignage','/decouvrir/campagne-de-ronce']){
        const resp=await fetch(base+path,{redirect:'manual'})
        assert.ok([303,307,308].includes(resp.status),path)
        const dest=new URL(resp.headers.get('location')!,base)
        assert.equal(dest.pathname,'/connexion')
        assert.equal(dest.searchParams.get('suite'),path)
      }
      const browse=await ctx.newPage()
      await browse.goto(base+'/atlas/ronce')
      await expect(browse.getByRole('heading',{name:'Ronce',exact:true})).toBeVisible()
      await expect(browse.locator('a[href^="/carte"],a[href^="/bibliotheque"]')).toHaveCount(0)
      await pool().query("INSERT INTO houses(id,name,state,mode,listed,description) VALUES('maison-demo','Les Compagnons de Recette','projet','Conservation',true,'Maison de recette'),('brouillon-demo','Brouillon de recette','projet','Conservation',false,'Privé')")
      await browse.goto(base+'/maisons')
      await expect(browse.getByText('Les Compagnons de Recette',{exact:true})).toBeVisible()
      await expect(browse.getByText('Brouillon de recette',{exact:true})).toHaveCount(0)
      await browse.goto(base+'/maisons/varkhan')
      await expect(browse.getByText('Lignage et membres')).toHaveCount(0)
      await browse.goto(base+'/contact')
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
      await expect(game.getByRole('navigation',{name:'Dans ma Maison'}).getByRole('link')).toHaveCount(7)
      await game.goto(base+'/bibliotheque/monde-9/p13')
      await expect(game.locator('figure.world-fresco img')).toBeVisible()
      console.log('Portail 390 et 1440 px, accès directs, annuaire dynamique, Atlas, contact et espace membre vérifiés.')
    }
  } finally {await browser.close()}
} finally {
  if(app && app.exitCode===null){const exited=new Promise(r=>app!.once('exit',r));app.kill();await exited}
  await closeTestPool(pool());await cluster.stop();await rm(dir,{recursive:true,force:true})
}
