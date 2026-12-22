import {inspectOffice,checkOfficeLinks} from './office-review'
import {configureIndividualModule} from '../lib/individual-modules'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {careerTargets,professionHref} from '../lib/career-actions'
import {catalogue} from '../lib/catalogue'
import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture,publishStep} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {migrate} from '../lib/setup'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const complete=process.argv.includes('--complet'),mandated=process.argv.includes('--mandats')
if(mandated)Object.assign(process.env,{OUTRECIEL_LIGNAGES_RECETTE:'1',OUTRECIEL_V51_SOUFFLE:'1'})
const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'guides-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const fixture=await landFixture()
  const {member}=fixture
  await db.query(`INSERT INTO house_board(house,author,kind,content,assigned)
    SELECT $1,$2,'mission','Reconnaissance du secteur '||n,$3 FROM generate_series(1,4) n`,[amber,fixture.lord.person,member.person])
  await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='fondateurs'")
  await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','oui-oui')")
  if(mandated){
    for(const module of ['exploration','voyages','santé','renseignement','ateliers','lettres','distribution'])
      await transaction(t=>configureIndividualModule(t,fixture.staff,{module,actif:'oui'}))
    await publishStep(fixture.staff,1,'ouvrir')
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2),($1,'conseiller',$2)",[member.id,amber])
  }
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
 const pictures=new Map<string,string>()
 let minContrast=Infinity,views=0,links=0
 const inspect=async(job:string,independent=false)=>{
   const menu=page.getByRole('navigation',{name:'Dans cette rubrique du personnage'})
   await expect(menu.locator('a')).toHaveCount(independent?3:5)
   await expect(menu.locator('a[href*="vue=parcours"],a[href*="vue=guildes"]')).toHaveCount(independent?0:2)
   const index=page.locator('.office-index a')
   await expect(index).toHaveCount(independent?0:4)
   const agenda=page.locator('.office-agenda')
   await expect(agenda).toBeVisible()
   await expect(agenda.locator('a[href*="#registre-"]')).toHaveCount(independent?0:4)
   await expect(agenda.locator(':scope > ul > li')).toHaveCount(independent?0:3)
   const art=page.locator('.office-art img')
   await expect(art).toHaveCount(1)
   await art.evaluate(img=>(img as HTMLImageElement).decode())
   await expect(art).toHaveAttribute('alt',/./)
   const link=page.locator('.office-start')
   await expect(link).toHaveCount(1)
   const destination=await link.getAttribute('href')
   expect(destination).toBeTruthy()
   if(independent)await expect(link).toHaveAttribute('href',/vue=annuaire/)
   else await expect(page.locator('#bureau-metier .career-action a[href="'+destination+'"]')).toHaveCount(0)
   const direct=page.locator('.office-start,.office-links a')
   const targets=await direct.evaluateAll(links=>links.map(a=>a.getAttribute('href')))
   expect(targets.length).toBeGreaterThanOrEqual(3)
   expect(targets.length).toBeLessThanOrEqual(4)
   expect(new Set(targets).size).toBe(targets.length)
   for(const href of targets){
     expect(href).toMatch(/^\//)
     await expect(page.locator('.career-action a[href="'+href+'"]')).toHaveCount(0)
   }
   const source=(await art.getAttribute('src'))!
   const digest=createHash('sha256').update(await readFile('public'+source)).digest('hex')
   if(independent)expect(digest).toBe(pictures.get(job))
   else{
     expect([...pictures.values()]).not.toContain(digest)
     pictures.set(job,digest)
   }
   if(complete)links+=await checkOfficeLinks(page,base,mandated)
   for(const width of complete?[320,360,768,1024,1440]:[360,1440]){
     await page.setViewportSize({width,height:844})
     await page.evaluate(async()=>{window.scrollTo(0,0);await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
     minContrast=Math.min(minContrast,await inspectOffice(page))
     views++
     const bounds=await page.locator('.office-start').evaluate(el=>{
       const b=el.getBoundingClientRect()
       return {top:b.top,bottom:b.bottom,height:b.height,visible:el.contains(document.elementFromPoint(b.left+b.width/2,b.bottom-3)),overflow:document.documentElement.scrollWidth-innerWidth}
     })
     console.log(job,independent?'libre':'maison',width,Math.round(bounds.top),Math.round(bounds.bottom),bounds.visible)
     expect(bounds.overflow).toBeLessThanOrEqual(1)
     expect(bounds.height).toBeGreaterThanOrEqual(44)
     expect(bounds.top).toBeGreaterThan(0)
     expect(bounds.visible).toBeTruthy()
     for(const a of await direct.all()){
       expect(await a.evaluate(el=>{
         const r=el.getBoundingClientRect()
         return r.height>=44&&el.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-2))
       }),job+' · '+width+' · '+await a.innerText()).toBeTruthy()
     }
     expect(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy()
     if(process.env.OFFICE_SCREEN)await page.screenshot({path:join(process.env.OFFICE_SCREEN,job+(independent?'-libre':'')+width+'.png')})
     if(process.env.OFFICE_SCREEN&&job==='INTENDANT'&&!independent)await agenda.screenshot({path:join(process.env.OFFICE_SCREEN,'suivi'+width+'.png')})
     for(const jump of await index.all()){
       const id=(await jump.getAttribute('href'))!
       const section=page.locator(id)
       await expect(section).toHaveCount(1)
       expect(await jump.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
       if(job==='INTENDANT'){
         await jump.focus()
         await page.keyboard.press('Enter')
         await expect(section).toBeFocused()
         await section.locator('.office-section-title a').click()
         await expect(page.locator('#bureau-metier')).toBeFocused()
       }
     }
   }
   if(!independent){
     await agenda.locator('summary').click()
     await expect(agenda.locator('a[href*="#registre-"]:visible')).toHaveCount(4)
   }
 }
 for(const [index,job] of catalogue.jobs.entries()){
   await db.query("UPDATE people SET active_at=now(),profession=$1,skills=$2 WHERE id=$3",[job.id,job.initial,member.person])

   await page.goto(url)

   await expect(summary).toBeVisible()
   await expect(guide.locator('ol > li')).toHaveCount(3)
   await expect(guide).toHaveJSProperty('open',true)
   await inspect(job.id)
   for(const href of await guide.locator('a').evaluateAll(links=>links.map(a=>a.getAttribute('href')!))){
     if(href.startsWith('#'))await expect(page.locator(href)).toHaveCount(1)
     else if(!href.startsWith('/regles/'))await expect(page.locator('#bureau-metier :is(.career-action,.office-links) a[href="'+href+'"]')).toHaveCount(1)
   }
   if(index===0){
     const mission=page.locator('.office-agenda a[href*="#registre-"]').last()
     const target=new URL((await mission.getAttribute('href'))!,base)
     await mission.click()
     await expect(page.locator(target.hash)).toBeVisible()
     await page.goto(url)
     await summary.focus()
     await page.keyboard.press('Enter')
     await expect(guide).toHaveJSProperty('open',false)
     await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('outreciel:guide:')&&localStorage.getItem(k)==='closed'))
     await page.reload()
     await expect(guide).toHaveJSProperty('open',false)
   }
   const offer=page.locator('#bureau-metier a[href*="proposer=1"]')
   if(await offer.count()){
     const skill=new URL((await offer.getAttribute('href'))!,base).searchParams.get('competence')!
     await page.setViewportSize({width:360,height:844})
     await offer.click()
     const proposal=page.locator('#mes-services details[open] form.work-form')
     await expect(proposal.locator('select[name="competence"]')).toHaveValue(skill)
     await expect(proposal.getByRole('button',{name:'Publier mon offre'})).toBeVisible()
     console.log(job.id,'offre',skill)
   }
   console.log(job.id,'OK')
 }
 const checkTools=async(hrefs:string[])=>{
   for(const href of hrefs){
     await page.goto(base+href)
     const hash=new URL(href,base).hash
     if(hash){
       const target=page.locator(hash)
       await expect(target).toBeVisible()
       await expect(target).toBeInViewport()
     }
     const back=page.getByRole('link',{name:/^(← )?Mon bureau$/})
     await expect(back).toHaveCount(1)
     await back.click()
     await expect(page.locator('#bureau-metier')).toBeVisible()
   }
 }
 await page.setViewportSize({width:360,height:844})
 await checkTools([...Object.values(careerTargets),professionHref('expeditions'),professionHref('arts')])
 if(!mandated){
   await db.query('DELETE FROM seats WHERE account=$1',[member.id])
   await db.query('UPDATE people SET house=NULL WHERE id=$1',[member.person])
   await page.setViewportSize({width:360,height:844})
   for(const job of catalogue.jobs){
     await db.query('UPDATE people SET profession=$1,skills=$2 WHERE id=$3',[job.id,job.initial,member.person])
     await page.goto(url)
     await expect(guide.getByText('Vos premiers pas sans Maison')).toBeVisible()
     await inspect(job.id,true)
     await expect(guide.locator('a[href*="vue=parcours"]')).toHaveCount(0)
     await expect(guide.locator('ol > li')).toHaveCount(3)
   }
   await checkTools([careerTargets.services,careerTargets.orders])
   console.log('Sans Maison OK')
 }
 console.log({views,links,minContrast,mandated})
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
