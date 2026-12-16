import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { chromium, expect } from '@playwright/test'
import { pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { digest, token } from '../lib/auth'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { personalAccount, post } from '../lib/economy-ledger'
import { startCluster, closeTestPool, freePort } from '../tests/cluster'

const cluster=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,APP_URL:base,MAIL_MODE:'file',NEXT_TELEMETRY_DISABLED:'1'})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
async function member(name:string,staff=false){
  const id=randomUUID(),person=randomUUID(),raw=token()
  await transaction(async c=>{
    await c.query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,$2,$3,'essai','pilote',true)",[id,id+'@example.test',name])
    await c.query("INSERT INTO seats(account,house,state) VALUES($1,'valdrenn','actif')",[id])
    await c.query("INSERT INTO people(id,account,house,state,sheet) VALUES($1,$2,'valdrenn','actif',$3)",[person,id,{nom:name}])
    await c.query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,$3,now()+interval '10 minutes')",[digest(raw),id,staff])
    if(staff)await c.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[id])
    else await post(c,{id:'recette/'+id,cycle:1,kind:'dotation',label:'Recette de voyage',detail:{}},[{asset:'C',units:20,from:'source:recette',to:personalAccount(person)}])
  })
  return {id,person,raw,elevated:staff}
}
try{
  await migrate()
  const staff=await member('Régie des voyages',true)
  await transaction(async c=>{
    await c.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    await configureIndividualModule(c,staff,{module:'voyages',actif:'oui'})
    await snapshotIndividualModules(c,1)
  })
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit',env:process.env})
  await expect.poll(async()=>{try{return (await fetch(base+'/connexion')).ok}catch{return false}},{timeout:20000}).toBe(true)
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
  for(const width of [1440,390]){
    const p=await member('Voyageur '+width)
    const page=await browser.newPage({baseURL:base,viewport:{width,height:900},reducedMotion:width===390?'reduce':'no-preference'})
    await page.context().addCookies([{name:'om_session',value:p.raw,url:base}])
    await page.goto('/personnage?onglet=nexus')
    await expect(page.getByRole('region',{name:'Ma position'})).toContainText('Position à définir')
    await page.locator('.personal-tabs').getByRole('link',{name:'Ma légende'}).click()
    await expect(page.locator('.legend #lignage')).toBeVisible()
    await expect(page.locator('.legend #chroniques')).toBeVisible()
    await expect(page.locator('.legend #dignites')).toBeVisible()
    await page.goto('/jeu/voyages?depart=ilyne')
    await expect(page.locator('#travel-panel')).toContainText('Premier monde')
    await page.getByRole('link',{name:'Bureau des Passeurs',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Bureau des Passeurs',exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'Diffuser l’avis de traversée'})).toHaveCount(0)
    await page.getByRole('link',{name:'Mes voyages personnels',exact:true}).click()
    await expect(page.locator('#travel-panel')).toContainText('Premier monde')
    await page.goto('/jeu/voyages?depart=ilyne')
    await page.getByRole('button',{name:'Établir ma position'}).click()
    await expect(page.locator('#travel-panel')).toContainText('Ilyne')
    await page.goto('/jeu/voyages?destination=asterne')
    await expect(page.locator('#route-preview')).toContainText('Asterne')
    await page.getByRole('button',{name:'Préparer le devis'}).first().click()
    await expect(page.getByRole('dialog',{name:'Mes billets et voyages'})).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText('Devis à confirmer')
    await page.getByRole('button',{name:'Confirmer et partir'}).click()
    await expect(page.locator('#travel-panel')).toContainText('Voyage en cours')
    if(width===1440){
      await expect(page.getByRole('button',{name:'Passer l’animation'})).toBeVisible()
      await page.getByRole('button',{name:'Passer l’animation'}).click()
    }
    await expect(page.getByRole('progressbar',{name:'Progression temporelle du voyage'})).toBeVisible()
    await page.goto('/personnage?onglet=nexus')
    await expect(page.getByRole('region',{name:'Ma position'})).toContainText('En voyage vers Asterne')
    await db.query("UPDATE civil_journeys SET departed_at=now()-interval '2 hours',arrives_at=now()-interval '1 minute' WHERE person=$1 AND state='en cours'",[p.person])
    await page.reload()
    await expect(page.getByRole('region',{name:'Ma position'})).toContainText('Asterne')
    await expect(page.getByRole('link',{name:'Voyager',exact:true})).toBeVisible()
    await expect(page.locator('.nexus-world').getByRole('link',{name:'Découvrir'})).toHaveAttribute('href','/atlas/asterne')
    await page.getByRole('link',{name:'Voyager',exact:true}).click()
    await expect(page.locator('#route-preview')).toContainText('Vous êtes ici')
    await page.getByRole('button',{name:'Mes billets'}).click()
    await page.getByText('Historique (1)',{exact:true}).click()
    await expect(page.getByRole('dialog')).toContainText('Arrivée enregistrée')
    await page.getByRole('button',{name:'Fermer',exact:true}).click()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    console.log('Voyage complet '+width+' px : localisation, devis, confirmation, suivi, arrivée, historique et Nexus OK.')
    await page.close()
  }
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await cluster.stop()
}
