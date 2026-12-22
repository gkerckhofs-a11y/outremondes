import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {landFixture,amber} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {saveSheet} from '../lib/characters'
import {catalogue} from '../lib/catalogue'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(), port=await freePort(),base='http://127.0.0.1:'+port,local=await mkdtemp(join(tmpdir(),'sans-maison-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
 await migrate();await landFixture()
 await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
 await db.query("UPDATE launch_v54 SET mode='public'")
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
 for(let n=0;n<40;n++){if(await fetch(base+'/inscription').catch(()=>null))break;await wait(250)}
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
 for(const width of [390,1366]){
  const account=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES($1,$2,'-','test',true) RETURNING id",['sans'+width+'@example.test','Sans '+width])
  const a={id:account!.id,elevated:false},job=catalogue.jobs[0],raw=token()
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),a.id])
  await transaction(t=>saveSheet(t,a,{nom:'Sélène '+width,origine:'Ronce',présentation:'Présentation visible',histoire:'Secret privé',ambition:'Découvrir',métier:job.id,complément:job.options[0],rumeur1:'A',rumeur2:'B',rumeur3:'C',cercle1:'Régie',cercle2:'Maison',cercle3:'Régie',revision:'1',choix:'autosave'}))
  const p=await browser.newPage({viewport:{width,height:844},hasTouch:width===390})
  await p.context().addCookies([{name:'om_session',value:raw,url:base}])
  try{
   await p.goto(base+'/accueil')
   await expect(p.getByText('Validez votre fiche pour commencer à jouer Sans Maison.')).toBeVisible()
   await p.goto(base+'/personnage?etape=4')
   await p.getByRole('button',{name:'Valider définitivement mon personnage'}).click()
   await expect(p).toHaveURL(/\/jeu(?:\?|$)/)
   await expect(p.getByRole('heading',{name:'Mon Nexus',exact:true})).toBeVisible()
   await expect(p.locator('#bienvenue')).toHaveJSProperty('open',true)
   await expect(p.locator('#bienvenue').getByRole('heading',{name:'Le Précepteur impérial, votre guide'})).toBeVisible()
   await p.getByRole('button',{name:'Commencer mon aventure'}).click()
   await expect(p.locator('#bienvenue')).toHaveJSProperty('open',false)
   await p.locator('.today-guide').click()
   await expect(p.getByRole('heading',{name:'Que puis-je faire ?'})).toBeVisible()
   await expect(p.getByRole('heading',{name:'Faire connaissance avec mon personnage'})).toBeVisible()
   await p.getByRole('button',{name:'Étape comprise',exact:true}).click()
   await expect(p.getByRole('heading',{name:'Trouver ma place'})).toBeVisible()
   await expect(p.locator('#precepteur')).not.toContainText('Découvrir ma Maison')
   await p.getByRole('link',{name:'Retour à Aujourd’hui',exact:true}).first().click()
   await expect(p.locator('#bienvenue')).toHaveJSProperty('open',false)
   await expect(p.locator('main').getByText('Sans Maison',{exact:false}).first()).toBeVisible()
   const dimensions=await p.evaluate(()=>({w:document.documentElement.scrollWidth,inner:window.innerWidth}))
   expect(dimensions.w).toBeLessThanOrEqual(dimensions.inner+1)
   await p.locator('main').getByRole('link',{name:'Salon des Sans Maison',exact:true}).first().click()
   await expect(p.getByRole('heading',{name:'Salon des Sans Maison'})).toBeVisible()
   await p.locator('input[name=titre]').fill('Question '+width)
   await p.locator('textarea[name=texte]').fill('Comment rejoindre une Maison ?')
   await p.getByRole('button',{name:'Ajouter au débat'}).click()
   await expect(p.getByText('Question '+width,{exact:true})).toBeVisible()
   for(const path of ['/jeu/correspondances?onglet=rediger','/jeu/notifications','/personnage','/personnage?onglet=carriere','/jeu/voyages?vue=liste','/jeu/professions?vue=annuaire','/jeu/possessions']){
    const response=await p.goto(base+path)
    expect(response?.status(),path).toBe(200)
    await expect(p.locator('main'),path).toBeVisible()
   }
   for(const [path,title] of [['/rencontres','Rencontres GN'],['/jeu/rencontres','Mon carnet de rencontre']]){
    const response=await p.goto(base+path)
    expect(response?.status(),path).toBe(200)
    await expect(p.getByRole('heading',{name:title,exact:true})).toBeVisible()
   }
   await p.goto(base+'/jeu')
   await expect(p.getByRole('heading',{name:'Mes rencontres',exact:true})).toBeVisible()
   expect((await one(db,'SELECT state,house FROM people WHERE account=$1',[a.id]))?.state).toBe('actif')
   console.log(width,'px : activation, bienvenue, tutoriel, accueil, salon, missives, notifications, Nexus, métier, voyages, possessions et rencontres GN OK')
  }finally{await p.close()}
 }
}finally{await browser?.close();server?.kill();await closeTestPool(db);await pg.stop();await rm(local,{force:true,recursive:true})}
