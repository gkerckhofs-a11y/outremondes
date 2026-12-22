import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {professionFixture} from "../tests/campagne-professions"
import {pool,transaction,one} from '../lib/db'
import {migrate} from '../lib/setup'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'missions-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const {member,lord}=await professionFixture()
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
 await db.query("UPDATE people SET active_at=now(),profession='LEGIONNAIRE',skills=$1 WHERE id=$2",[['COMBAT_CONVENTIONNEL','PROTECTION','PROTOCOLE'],member.person])
 const page=await enter(member.id,360),chief=await enter(lord.id,1280)
 const url=base+'/personnage?onglet=carriere'
 await page.goto(url)
 await page.getByText('Demander une affectation',{exact:true}).click()
 const book=page.locator('#militaire')
 await book.locator('select[name=armee]').selectOption({index:1})
 await book.locator('select[name=service]').selectOption({label:'Patrouille'})
 await book.getByText('Proposer mes services à la légion').click()
 await expect(book.getByText('En attente de confirmation')).toBeVisible()
 await chief.goto(url)
 await chief.getByText(/Affectations à examiner/).click()
 await chief.getByText('Confirmer l’affectation').click()
 await expect(chief.getByText(/Affectations à examiner \(0\)/)).toBeVisible()
 await page.goto(url)
 await book.getByLabel('Compte rendu et preuve vérifiable').fill('Patrouille terminée. Témoignage du chef de poste.')
 await book.getByText('Soumettre mon rapport à un témoin').click()
 await expect(book.locator('textarea')).toHaveCount(0)
 expect((await one(db,'SELECT evidence FROM military_duties WHERE person=$1',[member.person]))?.evidence).toBeTruthy()
 console.log('Livret mobile, affectation, confirmation et rapport validés.')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
