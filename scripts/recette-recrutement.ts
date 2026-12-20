import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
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
  const {lord}=await landFixture()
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
 const admin=await enter(lord.id,1366)
 for(const direct of [true,false]){
   const id=(await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES($1,'Recrue','-','test',true) RETURNING id",[randomUUID()+'@example.test']))!.id
   const p=await enter(id,390)
   const field=(name:string)=>p.locator('main [name="'+name+'"]').first()
   const next=()=>p.getByRole('button',{name:'Enregistrer et continuer'}).click()
   await p.getByRole('link',{name:'Créer mon personnage',exact:true}).first().click()
   await field('nom').fill('Lucile de Ronce')
   await field('origine').fill('Ronce')
   await field('présentation').fill('Présentation du voyage')
   await next()
   await field('histoire').fill('Secret du voyage')
   await field('ambition').fill('Découvrir')
   await next()
   await field('métier').selectOption('MEDECIN')
   await field('complément').selectOption({index:1})
   for(let i=1;i<=3;i++)await field('rumeur'+i).fill('Rumeur '+i)
   await next()
   await p.getByRole('button',{name:'Je recherche une Maison'}).click()
   await expect(p.getByRole('button',{name:'Retirer mon profil du recrutement'})).toBeVisible()
   if(direct){
     await p.goto(base+'/maisons/'+amber)
     await p.getByRole('button',{name:'Déposer ma candidature'}).click()
     await expect.poll(count).toBe(1)
   }
   if(direct){
     await admin.goto(base+'/jeu/notifications')
     await admin.getByRole('link',{name:/Nouvelle candidature à traiter/}).first().click()
     await expect(admin).toHaveURL(/\/recrutement#demande-[a-f0-9-]+$/)
     await expect(admin.locator('div[id^="demande-"]:target')).toContainText('Lucile de Ronce')
   }else await admin.goto(base+'/recrutement')
   await expect(admin.locator('main')).toContainText('Lucile de Ronce')
   await expect(admin.locator('main')).not.toContainText('Secret du voyage')
   if(direct){
     await admin.getByRole('button',{name:'Accepter et intégrer à la Maison'}).click()
     await expect.poll(count).toBe(2)
   }else{
     await admin.locator('details').filter({hasText:'Lucile de Ronce'}).locator('summary').first().click()
     await admin.getByRole('button',{name:/Proposer de rejoindre/}).click()
     await expect.poll(count).toBe(3)
     await p.goto(base+'/accueil')
     await p.getByRole('button',{name:'Confirmer ma place'}).click()
     await expect.poll(count).toBe(4)
   }
   await p.goto(base+'/personnage')
   await p.getByRole('button',{name:'Valider définitivement mon personnage'}).click()
   await expect.poll(async()=> (await one(db,'SELECT state FROM people WHERE account=$1',[id]))?.state).toBe('actif')
   console.log(direct?'Candidature et courriels OK':'Offre et courriels OK')
   await p.close()
 }
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
