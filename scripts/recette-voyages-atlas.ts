import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { chromium, expect } from '@playwright/test'
import { pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { digest, token } from '../lib/auth'
import { configureIndividualModule, snapshotIndividualModules } from '../lib/individual-modules'
import { comptoirAction } from '../lib/comptoirs'
import { available, personalAccount, post } from '../lib/economy-ledger'
import { startCluster, closeTestPool, freePort } from '../tests/cluster'

const cluster=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0',DATABASE_URL:cluster.url,APP_URL:base,MAIL_MODE:'file',NEXT_TELEMETRY_DISABLED:'1'})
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
    else await post(c,{id:'recette/'+id,cycle:1,kind:'dotation',label:'Recette de voyage',detail:{}},[{asset:'C',units:100000,from:'source:recette',to:personalAccount(person)}])
  })
  return {id,person,raw,elevated:staff}
}
try{
  await migrate()
  const staff=await member('Régie des voyages',true)
  await transaction(async c=>{
    await c.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    await configureIndividualModule(c,staff,{module:'voyages',actif:'oui'})
    await configureIndividualModule(c,staff,{module:'possessions',actif:'oui'})
    await snapshotIndividualModules(c,1)
  })
  const shop='/jeu/comptoirs-imperium?boutique=pierres-et-etoiles'
  for(const operation of ['importer','stock-fondateur','adresse'])await transaction(c=>comptoirAction(c,staff,{operation,confirmation:'oui',reference:randomUUID(),boutique:'pierres-et-etoiles',monde:'ronce',revision:'0'}))
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit',env:process.env})
  await expect.poll(async()=>{try{return (await fetch(base+'/connexion')).ok}catch{return false}},{timeout:20000}).toBe(true)
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
  for(const width of [1440,390]){
    const p=await member('Voyageur '+width)
    await db.query('UPDATE people SET published=true WHERE id=$1',[p.person])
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
    await page.goto('/jeu')
    await expect(page.locator('.today-heading')).toContainText('Je suis sur la planète Ilyne.')
    await expect(page.locator('.today-heading a[href="/jeu/ma-planete"]')).toHaveText('Ilyne')
    await expect(page.locator('.today-heading a[href="/jeu/voyages"]')).toContainText('Voyager ailleurs')
    await expect(page.getByText('Disponible sur Ilyne')).toHaveCount(0)
    await page.goto(shop)
    await expect(page.locator('body')).toContainText('Cette boutique se visite sur place')
    await expect(page.locator('.comptoir-buy')).toHaveCount(0)
    await page.goto('/jeu/voyages?destination=ronce')
    await expect(page.locator('#route-preview')).toContainText('Ronce')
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
    await page.goto('/jeu')
    await expect(page.locator('.today-heading')).toContainText('Je voyage vers Ronce.')
    await expect(page.locator('.today-heading')).toContainText('Arrivée prévue')
    await expect(page.getByRole('link',{name:'Suivre mon voyage',exact:true})).toHaveAttribute('href','/jeu/voyages')
    await page.goto('/personnage?onglet=nexus')
    await expect(page.getByRole('region',{name:'Ma position'})).toContainText('En voyage vers Ronce')
    await db.query("UPDATE civil_journeys SET departed_at=now()-interval '2 hours',arrives_at=now()-interval '1 minute' WHERE person=$1 AND state='en cours'",[p.person])
    await page.reload()
    await expect(page.getByRole('region',{name:'Ma position'})).toContainText('Ronce')
    await expect(page.getByRole('link',{name:'Voyager',exact:true})).toBeVisible()
    await expect(page.locator('.nexus-world').getByRole('link',{name:'Découvrir'})).toHaveAttribute('href','/atlas/ronce')
    await page.getByRole('link',{name:'Voyager',exact:true}).click()
    await expect(page.locator('#route-preview')).toContainText('Vous êtes ici')
    await page.getByRole('button',{name:'Mes billets'}).click()
    await page.getByText('Historique (1)',{exact:true}).click()
    await expect(page.getByRole('dialog')).toContainText('Arrivée enregistrée')
    await page.getByRole('button',{name:'Fermer',exact:true}).click()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    console.log('Voyage complet '+width+' px : localisation, devis, confirmation, suivi, arrivée, historique et Nexus OK.')
    await page.goto('/jeu/ma-planete')
    await expect(page.locator('body')).toContainText('Ronce')
    await page.getByRole('link',{name:'Boutiques locales'}).click()
    const link=page.locator('a[href="'+shop+'"]').first()
    await expect(link).toBeVisible()
    await link.click()
    const first=page.locator('.comptoir-product').filter({has:page.locator('button:enabled')}).first()
    const name=await first.locator('h3').innerText({timeout:8000})
    const amount=Number((await first.locator('strong').innerText()).replace(/[^0-9]/g,''))
    const balance=()=>available(db,personalAccount(p.person),'C')
    const before=await balance()
    await first.locator('.comptoir-buy').click()
    await page.getByRole('button',{name:'Acheter avec mes crédits'}).click({timeout:6000})
    await expect(page.locator('body')).toContainText('Achat enregistré')
    await page.reload()
    expect(Number(await balance())).toBe(Number(before)-amount)
    expect((await db.query('select * from comptoir_v60_receipts where buyer=$1',[p.person])).rowCount).toBe(1)
    await page.goto('/jeu/possessions')
    await expect(page.locator('body')).toContainText(name)
    console.log(width,'Achat vérifié',name,amount)
    await page.close()
  }
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await cluster.stop()
}
