import {catalogue} from '../lib/catalogue'
import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {migrate} from '../lib/setup'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'guides-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const {member}=await landFixture()
  await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='fondateurs'")
  await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','oui-oui')")
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){
    if(await fetch(base+'/inscription').catch(()=>null))break
    await wait(250)
  }
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
 const enter=async(id:string,width:number)=>{
   const a=await one(db,'SELECT email FROM accounts WHERE id=$1',[id])
   const session=await transaction(t=>openSession(t,{id,email:a!.email,resume:'/accueil'},false,'/accueil'))
   const p=await browser!.newPage({viewport:{width,height:844}})
   p.setDefaultTimeout(7500)
   await p.context().addCookies([{name:'om_session',value:session.raw,url:base}])
   await p.goto(base+session.dest)
   return p
 }
 const page=await enter(member.id,390)
 const url=base+'/personnage?onglet=carriere'
 const summary=page.getByText('Le Guide de votre métier',{exact:true})
 const guide=summary.locator('..')
 for(const [index,job] of catalogue.jobs.entries()){
   await db.query("UPDATE people SET active_at=now(),profession=$1,skills=$2 WHERE id=$3",[job.id,job.initial,member.person])

   await page.goto(url)

   await expect(summary).toBeVisible()
   await expect(guide.locator('ol > li')).toHaveCount(3)
   await expect(guide).toHaveJSProperty('open',true)
   for(const width of [360,1440]){
     await page.setViewportSize({width,height:844})
     expect(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy()
   }
   for(const href of await guide.locator('a').evaluateAll(links=>links.map(a=>a.getAttribute('href')!))){
     if(href.startsWith('#'))await expect(page.locator(href)).toHaveCount(1)
     else if(!href.startsWith('/regles/'))await expect(page.locator('#bureau-metier a[href="'+href+'"]')).toHaveCount(1)
   }
   if(index===0){
     await summary.focus()
     await page.keyboard.press('Enter')
     await expect(guide).toHaveJSProperty('open',false)
     await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('outreciel:guide:')&&localStorage.getItem(k)==='closed'))
     await page.reload()
     await expect(guide).toHaveJSProperty('open',false)
   }
   console.log(job.id,'OK')
 }
 await db.query('DELETE FROM seats WHERE account=$1',[member.id])
 await db.query('UPDATE people SET house=NULL WHERE id=$1',[member.person])
 await page.setViewportSize({width:360,height:844})
 for(const job of catalogue.jobs){
   await db.query('UPDATE people SET profession=$1,skills=$2 WHERE id=$3',[job.id,job.initial,member.person])
   await page.goto(url)
   await expect(guide.getByText('Vos premiers pas sans Maison')).toBeVisible()
   await expect(guide.locator('a[href*="vue=parcours"]')).toHaveCount(0)
   await expect(guide.locator('ol > li')).toHaveCount(3)
 }
 console.log('Sans Maison OK')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
