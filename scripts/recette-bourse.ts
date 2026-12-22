import {boardPath} from "../lib/mission-board"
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
  const {artist,scholar,peer}=await professionFixture()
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
 const client=await enter(scholar.id,1440),provider=await enter(artist.id,360),other=await enter(peer.id,390)
 const title='La marche de Ronce'
 await client.goto(base+'/jeu/professions?vue=annuaire')
 await client.getByRole('link',{name:'Bourse impériale des missions'}).click()
 await client.getByText('Publier une mission rémunérée',{exact:true}).click()
 await client.getByLabel('Titre de la mission').fill(title)
 await client.getByLabel('Compétence requise').selectOption('ARTS')
 await client.getByLabel('Travail attendu et preuve à remettre').fill('Remettre une partition')
 await client.getByLabel('Rémunération en crédits').fill('1')
 await client.getByRole('button',{name:'Publier la mission'}).click()
 await expect(client.getByRole('heading',{name:title})).toBeVisible()
 await provider.goto(base+'/personnage?onglet=carriere')
 await provider.getByRole('link',{name:'Bourse impériale des missions'}).click()
 await provider.getByText('Postuler',{exact:true}).click()
 await provider.getByLabel('Disponibilités et proposition au commanditaire').fill('Candidature réservée à Lysandre')
 expect(await provider.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy()
 await provider.getByRole('button',{name:'Envoyer ma candidature'}).click()
 await expect(provider.getByText(/Votre candidature est transmise/)).toBeVisible()
 await other.goto(base+boardPath)
 await expect(other.getByRole('heading',{name:title})).toBeVisible()
 expect(await other.content()).not.toContain('Candidature réservée à Lysandre')
 await client.reload()
 await client.getByRole('button',{name:/Confier la mission à Ariane/}).click()
 await expect(client.getByText(/1 crédit · proposée/)).toBeVisible()
 await provider.reload()
 await provider.getByRole('link',{name:'Suivre la commande'}).click()
 await provider.getByRole('button',{name:'Signer la commande'}).click()
 await provider.getByLabel('Livrable ou preuve de remise').fill('Partition remise à Lysandre')
 await provider.getByRole('button',{name:'Remettre le travail'}).click()
 await expect(provider.getByText(/1 crédit · livrée/)).toBeVisible()
 await client.reload()
 await client.getByRole('button',{name:'Confirmer et régler'}).click()
 await expect(client.getByText(/1 crédit · réglée/)).toBeVisible()
 console.log('Bourse, confidentialité, commande, remise et paiement validés.')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
