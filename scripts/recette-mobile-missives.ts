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
 const enter=async(id:string,width:number)=>{
   const a=await one(db,'SELECT email FROM accounts WHERE id=$1',[id])
   const session=await transaction(t=>openSession(t,{id,email:a!.email,resume:'/accueil'},false,'/accueil'))
   const p=await browser!.newPage({viewport:{width,height:844}})
   p.setDefaultTimeout(7500)
   await p.context().addCookies([{name:'om_session',value:session.raw,url:base}])
   await p.goto(base+session.dest)
   return p
 }
 const first=randomUUID(),second=randomUUID()
 await db.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,'Invitation au Conseil','Voici le contenu de la première missive.'),($4,$2,$3,'Nouvelle du fief','Voici le contenu de la seconde missive.')",[first,other.id,lord.id,second])
 for(const width of [320,390,768,900,1440]){
   const page=await enter(lord.id,width)
   await page.goto(base+'/jeu/correspondances')
   const list=page.locator('.missive-ledger')
   const item=page.locator('#missive-'+first), otherItem=page.locator('#missive-'+second)
   await expect(page.getByRole('navigation',{name:'Filtrer les missives'}).getByRole('link',{name:'Non lues (2)'})).toBeVisible()
   if(width<=900){
     await expect(list.locator('.missive-reading').first()).toBeHidden()
     await expect(item.locator('.missive-preview')).toBeVisible()
     await item.locator('.missive-preview').click()
     await expect(page).toHaveURL(base+'/jeu/correspondances#missive-'+first)
     await expect(item.locator('.political-prose')).toBeVisible()
     await expect(otherItem).toBeHidden()
     await item.getByRole('link',{name:'Retour aux missives'}).click()
     await expect(otherItem.locator('.missive-preview')).toBeVisible()
     await expect(item.locator('.political-prose')).toBeHidden()
   }else{
     await expect(item.locator('.missive-preview')).toBeHidden()
     await expect(item.locator('.political-prose')).toBeVisible()
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
   if(process.env.MOBILE_MESSAGE_CAPTURES) await page.screenshot({path:process.env.MOBILE_MESSAGE_CAPTURES+'/missives-'+width+'.png'})
   await page.close()
 }
 const page=await enter(lord.id,390)
 await page.goto(base+'/jeu/notifications')
 await expect(page.getByRole('navigation',{name:'Filtrer les notifications'}).getByRole('link',{name:/Missives/}).locator('.inbox-filter-count')).toHaveText('2')
 if(process.env.MOBILE_MESSAGE_CAPTURES) await page.screenshot({path:process.env.MOBILE_MESSAGE_CAPTURES+'/notifications.png'})
 await page.getByRole('link',{name:'Invitation au Conseil',exact:true}).click()
 await expect(page.locator('#missive-'+first+' .political-prose')).toBeVisible()
 if(process.env.MOBILE_MESSAGE_CAPTURES) await page.screenshot({path:process.env.MOBILE_MESSAGE_CAPTURES+'/lecture.png'})
 await expect(page.locator('#missive-'+first+' .inbox-tools')).toBeVisible()
 await page.locator('#missive-'+first).getByRole('button',{name:'Marquer comme lu'}).click()
 await expect(page.locator('#missive-'+first+' .political-prose')).toBeVisible()
 await expect(page.getByRole('navigation',{name:'Filtrer les missives'}).getByRole('link',{name:'Non lues (1)'})).toBeVisible()
 await page.getByRole('navigation',{name:'Filtrer les missives'}).getByRole('link',{name:'Non lues (1)'}).click()
 await expect(page.locator('#missive-'+first)).toHaveCount(0)
 await page.locator('#missive-'+second+' .missive-preview').click()
 await page.locator('#missive-'+second).getByRole('link',{name:'Répondre'}).click()
 await expect(page.locator('.missive-selection')).toContainText('Lord Nadir')
 await expect(page.locator('.missive-recipient-options')).toBeHidden()
 await page.getByRole('button',{name:'Modifier le destinataire'}).click()
 await expect(page.locator('.missive-contact.selected')).toBeVisible()
 await page.getByRole('button',{name:'Fermer l’annuaire'}).click()
 await expect(page.locator('.missive-gifts')).toBeHidden()
 if(process.env.MOBILE_MESSAGE_CAPTURES) await page.screenshot({path:process.env.MOBILE_MESSAGE_CAPTURES+'/redaction.png'})
 await page.getByRole('button',{name:'Joindre un don (facultatif)'}).click()
 await expect(page.locator('.missive-balances')).toBeVisible()
 await page.getByRole('button',{name:'Fermer les dons facultatifs'}).click()
 await page.getByRole('textbox',{name:'Objet'}).fill('Réponse mobile')
 await page.getByRole('textbox',{name:'Texte de la missive'}).fill('Un message rédigé sur le téléphone.')
 await page.getByRole('button',{name:'Envoyer la missive'}).click()
 await expect(page).toHaveURL(/onglet=envoyees#missive-/)
 await expect(page.locator('.missive-ledger li:target .political-prose')).toHaveText('Un message rédigé sur le téléphone.')
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
 await page.close()
 console.log('Missives mobiles : liste, lecture directe, non-lues, réponse, dons facultatifs et envoi vérifiés.')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
