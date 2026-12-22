import {governmentHref} from '../lib/palace-routes'
import {houseActAction} from '../lib/house-acts'
import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,opal,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {migrate} from '../lib/setup'
import {mkdtemp,rm} from 'node:fs/promises'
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
  const {lord,other,member}=await landFixture()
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
 const enter=async(id:string,width:number)=>{
   const a=await one(db,'SELECT email FROM accounts WHERE id=$1',[id])
   const session=await transaction(t=>openSession(t,{id,email:a!.email,resume:'/accueil'},false,'/accueil'))
   const p=await browser!.newPage({viewport:{width,height:844}})
   p.setDefaultTimeout(7500)
   await p.context().addCookies([{name:'om_session',value:session.raw,url:base}])
   await p.goto(base+session.dest)
   return p
 }
 const app=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[other.id,amber])
 const mission=await one(db,"INSERT INTO house_board(house,author,kind,content,assigned) VALUES($1,$2,'mission','Préparer le banquet',$3) RETURNING id",[amber,lord.person,member.person])
 const treaty=randomUUID()
 await db.query('UPDATE houses SET listed=true WHERE id=$1',[opal])
 await db.query("UPDATE people SET skills=ARRAY['CONTRATS'] WHERE id=$1",[member.person])
 await transaction(db=>houseActAction(db,member,{id:treaty,operation:'créer',type:'alliance',maison:opal,titre:'Projet de coopération',texte:'Les parties envisagent un accord de coopération.',motif:'Préparation du prochain Conseil.'}))
 await transaction(db=>houseActAction(db,member,{id:treaty,operation:'transmettre',version:'1'}))
 const msg=randomUUID()
 await db.query("INSERT INTO political_messages(id,author,forum,title,body) VALUES($1,$2,$3,'Le prochain Conseil','Réunissons-nous')",[msg,member.id,amber])
 for(const width of [320,390,768,900,1440]){
   const page=await enter(lord.id,width)
   await page.goto(base+'/jeu/ma-maison')
   const menu=page.getByRole('navigation',{name:'Espaces de la Maison'})
   if(process.env.MOBILE_HOUSE_CAPTURES) await page.screenshot({path:process.env.MOBILE_HOUSE_CAPTURES+'/maison-'+width+'.png'})
   if(width<=900){
     await expect(menu.getByRole('link')).toHaveCount(9)
     await expect(page.locator('.mobile-house').getByRole('link',{name:'Candidature à examiner'})).toHaveAttribute('href','/recrutement#demande-'+app!.id)
     await expect(page.locator('.mobile-house').getByRole('link',{name:'Le prochain Conseil'})).toHaveAttribute('href','/jeu/politique?vue=conseil#message-'+msg)
     await expect(page.locator('.mobile-house')).not.toContainText('Préparer le banquet')
     await expect(page.locator('.mobile-house').getByRole('link',{name:/Traité à approuver · Projet de traité.*Projet de coopération/})).toHaveAttribute('href','/jeu/politique?vue=conseil&salon=diplomatie&registre=preparation#acte-'+treaty)
     await expect(page.locator('aside[aria-label=Recrutement]')).toBeHidden()
   }else await expect(menu).toBeHidden()
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
   if(width===390){
     for (const label of ['Conseil','Registre','Membres','Intendance','Salle de guerre','Diplomatie','Domaines','Archives','Vassalité']){
       await page.goto(base+'/jeu/ma-maison')
       const link=menu.getByRole('link',{name:label,exact:true})
       const href=await link.getAttribute('href')
       await link.click()
       await expect(page).toHaveURL(base+href)
       await expect(page.locator('main')).not.toContainText('Page introuvable')
       expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
     }
   }
   await page.close()
 }
 const ordinary=await enter(member.id,390)
 await ordinary.goto(base+'/jeu/ma-maison')
 await expect(ordinary.locator('.mobile-house')).not.toContainText('Candidature à examiner')
 await expect(ordinary.locator('.mobile-house')).not.toContainText('Traité à approuver')
 const task=ordinary.locator('.mobile-house').getByRole('link',{name:'Mission · Préparer le banquet'})
 await expect(task).toHaveAttribute('href','/jeu/ma-maison#registre-'+mission!.id)
 await task.click()
 await expect(ordinary.locator('#registre-'+mission!.id)).toBeInViewport()
 await ordinary.locator('#registre-'+mission!.id).getByRole('button',{name:'Mission accomplie'}).click()
 await expect(ordinary.locator('.mobile-house')).not.toContainText('Préparer le banquet')
 await ordinary.close()
 await db.query("DELETE FROM mandates WHERE account=$1 AND role='recruter' AND scope=$2",[lord.id,amber])
 const revoked=await enter(lord.id,390)
 await revoked.goto(base+'/jeu/ma-maison')
 await expect(revoked.locator('.mobile-house')).not.toContainText('Candidature à examiner')
 // La décision se prend dans Nominations depuis la centralisation des mandats.
 const card=revoked.getByRole('article',{name:'Héraut',exact:true})
 const desk=revoked.locator('.nomination-desk')
 for(const action of ['Nommer','Révoquer']){
   await revoked.goto(base+governmentHref)
   await card.getByRole('link',{name:action}).click()
   await desk.locator('select').selectOption({label:'Esmée'})
   await expect(desk.locator('[name=mandat-héraut]')).toBeChecked()
   await desk.getByRole('button',{name:/Confirmer/}).click()
   await revoked.waitForURL(/salon=mandats(?!.*fonction)/)
   await revoked.getByRole('link',{name:'Historique des nominations'}).click()
   const label=action==='Nommer'?'Mandat accordé':'Mandat direct retiré'
   await expect(revoked.locator('main')).toContainText(label+' · Héraut · Esmée')
   expect(await revoked.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
 }
 await revoked.close()
 console.log('Maison mobile : neuf espaces, candidatures, Conseil, mission et révocation vérifiés.')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
