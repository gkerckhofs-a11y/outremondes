import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one,notify} from '../lib/db'
import {migrate} from '../lib/setup'
import {mkdtemp,rm,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'recrutement-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const {lord,other}=await landFixture()
  await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='fondateurs'")
  await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','oui-oui')")
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[lord.id,amber])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){
    if(await fetch(base+'/inscription').catch(()=>null))break
    await wait(250)
  }
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
 const dir=join(local,'courrier')
 const count=async()=> (await readdir(dir).catch(()=>[])).length
 const enter=async(id:string,width:number)=>{
   const a=await one(db,'SELECT email FROM accounts WHERE id=$1',[id])
   const session=await transaction(t=>openSession(t,{id,email:a!.email,resume:'/accueil'},false,'/accueil'))
   const p=await browser!.newPage({viewport:{width,height:844}})
   p.setDefaultTimeout(7500)
   await p.context().addCookies([{name:'om_session',value:session.raw,url:base}])
   await p.goto(base+session.dest)
   return p
 }
 for(const width of [390,1440]){
   const page=await enter(lord.id,width)
   const start='/jeu'
   await db.query("UPDATE events SET created_at=now()-interval '2 days' WHERE action='nexus.visite' AND actor=$1",[lord.id])
   await db.query(`INSERT INTO events(action,target,actor,created_at) VALUES('nexus.visite',$2,$1,now()-interval '2 days'),('nexus.visite',$2,$1,now()-interval '1 hour')`,[lord.id,lord.person])
   const letter=randomUUID()
   await db.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,$4,'Texte de la missive')",[letter,other.id,lord.id,'Missive '+width])
   await db.query("INSERT INTO notifications(account,body) VALUES($1,'Invitation de test')",[lord.id])
   const reception=randomUUID(),carton='Un carton vous attend dans la Saison mondaine.'
   await db.query("INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at) VALUES($1,$2,'Bal','Bal des étoiles','Invitation',now()+interval '2 days')",[reception,other.id])
   await db.query("INSERT INTO social_guests(reception,guest) VALUES($1,$2)",[reception,lord.id])
   await notify(db,lord.id,carton,{reception})
   await page.goto(base+start)
   if(width===390){
     const bar=page.locator('.player-bottom')
     await expect(bar.getByRole('link',{name:'Accueil'})).toHaveAttribute('aria-current','location')
     await bar.getByRole('button',{name:'Explorer'}).click()
     const explore=page.getByRole('dialog',{name:'Explorer'})
     await expect(explore.getByRole('link',{name:'Voyager'})).toHaveAttribute('href','/jeu/voyages?vue=liste')
     await page.keyboard.press('Escape')
     await bar.getByRole('button',{name:'Menu'}).click()
     await page.getByRole('button',{name:'Afficher l’interface complète'}).click()
     await page.reload()
     await expect(page.locator('.mobile-greeting')).toBeHidden()
     await bar.getByRole('button',{name:'Menu'}).click()
     await page.getByRole('button',{name:'Afficher l’interface simplifiée'}).click()
     await expect(page.locator('.mobile-greeting')).toBeVisible()
     await expect(page.locator('main > .page-head')).toHaveCSS('position','absolute')
     await expect(page.locator('.mobile-greeting')).toBeInViewport()
     await expect(page.locator('.mobile-quick a').first()).toHaveAttribute('href','/jeu/correspondances?onglet=rediger')
   }else await expect(page.locator('.mobile-greeting')).toBeHidden()
   await page.getByRole('link',{name:carton,exact:true}).click()
   await expect(page.locator('#reception-'+reception)).toBeInViewport()
   await page.goto(base+start)
   await expect(page.locator('.nexus-mentor')).toHaveCount(0)
   await expect(page.locator('.today-guide')).toHaveAttribute('href','/jeu?vue=guide')
   await expect(page.getByRole('heading',{name:'Depuis votre dernière visite'})).toBeVisible()
   await page.reload()
   await page.getByRole('link',{name:'Missive '+width}).click()
   await expect(page.locator('#missive-'+letter)).toContainText('Texte de la missive')
   await page.locator('#missive-'+letter).getByRole('button',{name:'Marquer comme lu'}).click()
   await page.goto(base+'/jeu/politique?vue=agora')
   const follow=page.getByRole('button',{name:'Suivre cette discussion'})
   if(width===390)await follow.click()
   await expect(page.getByRole('button',{name:'Mettre en sourdine'})).toBeVisible()
   const post=randomUUID()
   await db.query("INSERT INTO political_messages(id,author,forum,title,body) VALUES($1,$2,'agora',$3,'Message du forum')",[post,other.id,'Débat '+width])
   await page.goto(base+start)
   await page.getByRole('link',{name:'Premier non lu · Débat '+width}).click()
   await expect(page.locator('#message-'+post)).toBeInViewport()
   await page.goto(base+'/jeu/notifications')
   await expect(page.locator('main')).toContainText('Invitation de test')
   await expect(page.getByRole('link',{name:/Un carton vous attend/})).toHaveAttribute('href','/jeu/politique?vue=saison#reception-'+reception)
   await db.query('DELETE FROM social_guests WHERE reception=$1',[reception])
   await page.reload()
   await expect(page.getByRole('link',{name:/Un carton vous attend/})).toHaveAttribute('href','/jeu/politique?vue=saison')
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
   await page.getByRole('button',{name:'Tout marquer comme lu'}).click()
   await expect(page.locator('main')).toContainText('Aucun élément')
   await page.getByRole('link',{name:'Historique',exact:true}).click()
   await expect(page.locator('main')).toContainText('Missive '+width)
   await page.close()
   console.log(width,'retour, lecture, forum, historique OK')
 }
 const profile=await enter(lord.id,390)
 const directory=profile.getByRole('navigation',{name:'Rubriques du personnage'})
 const destinations=['Ma fiche','Mon métier','Mes possessions','Mes finances','Ma santé','Ma légende','Mes activités']
 for(const width of [320,390,768,900,901,1440]){
   await profile.setViewportSize({width,height:844})
   await profile.goto(base+'/personnage')
   await profile.evaluate(()=>document.fonts.ready)
   if(width<=900){
     await expect(directory.getByRole('link')).toHaveCount(7)
     await expect(profile.locator('.nexus-dashboard')).toBeHidden()
   }else{
     await expect(directory).toBeHidden()
     await expect(profile.locator('.nexus-dashboard')).toBeVisible()
   }
   expect(await profile.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
 }
 await profile.setViewportSize({width:390,height:844})
 for(const label of [...destinations,'Mode Rencontre GN','Mon Nexus complet','Correspondances','PV']){
   await profile.goto(base+'/personnage')
   const action=profile.locator('.character-menu').getByRole('link',{name:new RegExp(label)})
   const path=await action.getAttribute('href')
   await action.click()
   await expect(profile).toHaveURL(base+path)
   await expect(profile.locator('main')).not.toContainText('Page introuvable')
   await expect(profile.locator('main')).toBeVisible()
   await expect(directory).toBeHidden()
   expect(await profile.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
   if(label==='Ma fiche'){
     await profile.locator('.character-back').click()
     await expect(directory).toBeVisible()
   }
   if(label==='Mode Rencontre GN')await expect(profile.locator('.nexus-field-mode')).toBeVisible()
   if(label==='PV')await expect(profile.locator('#detail-vitalite')).toBeVisible()
 }
 await profile.goto(base+'/personnage#equipement')
 await expect(profile.locator('.nexus-dashboard')).toBeVisible()
 await profile.goto(base+'/jeu')
 await db.query('UPDATE nexus_vitals SET hp=0 WHERE person=$1',[lord.person])
 await profile.goto(base+'/personnage')
 await expect(directory).toBeHidden()
 await expect(profile.locator('#detail-vitalite')).toContainText('Hors combat')
 await profile.close()
 console.log('Personnage, 7 rubriques, mode GN, liens directs et hors combat OK')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
