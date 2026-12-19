import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {invite,application} from '../lib/recruit'
import {migrate} from '../lib/setup'
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'activation-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const {lord}=await landFixture()
  await db.query("UPDATE houses SET open=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='fondateurs'")
  await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','oui-oui')")
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[lord.id,amber])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){
    if(await fetch(base+'/inscription').catch(()=>null))break
    await wait(250)
  }
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  for(const width of [390,1366]){
    const p=await browser.newPage({viewport:{width,height:844},hasTouch:width===390})
    p.setDefaultTimeout(7500)
    const email='alice'+width+'@example.test',password=randomUUID()
    const field=(name:string)=>p.locator('main [name="'+name+'"]').first()
    const click=async(action:string)=>{await p.locator('form[action="/action/'+action+'"] button').first().click();await p.waitForLoadState()}
    try{
      await p.goto(base+'/inscription')
      await field('pseudonyme').fill('Alice'+width)
      await field('email').fill(email)
      await field('password').fill(password)
      for(const check of await p.locator('form[action="/action/inscrire"] input[type=checkbox]').all())await check.check()
      await click('inscrire')
      await expect(p).toHaveURL(/confirmer-compte/)
      const inbox=join(local,'courrier')
      const mails=await Promise.all((await readdir(inbox)).map(async file=>JSON.parse(await readFile(join(inbox,file),'utf8'))))
      const link=mails.find(m=>m.to===email).body.split('\n')[1]
      expect(new URL(link).origin).toBe(base)
      await p.goto(link)
      await click('confirmer')
      const a=await one(db,'SELECT id FROM accounts WHERE email=$1 AND verified',[email])
      expect(a).toBeTruthy()
      console.log(width,'adresse confirmée')
      if(width!==390){
        const app=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[a!.id,amber])
        await transaction(t=>application(t,lord,{id:app!.id,choix:'accepter'}))
      }
      await p.goto(base+'/connexion')
      await field('email').fill(email)
      await field('password').fill(password)
      await click('connexion')
      if(width===390){
        const raw=await transaction(t=>invite(t,lord,{email,maison:amber,metier:'MEDECIN'}))
        await p.goto(base+'/invitation/'+raw)
        await click('rejoindre')
        await p.getByText('Terminer la création de mon personnage',{exact:true}).first().click()
      }
      await expect(p).toHaveURL(/personnage.*etape=1/)
      console.log(width,'admission')
      await p.waitForTimeout(600)
      await field('nom').fill('Alice de Meros')
      await field('origine').fill('Meros')
      await field('présentation').fill('Médecin de bord')
      await expect(p.getByText(/Brouillon enregistré à/)).toBeVisible({timeout:10000})
      await p.goto(base+'/personnage')
      await expect(field('histoire')).toBeVisible()
      await field('histoire').fill('Sur le dernier convoi')
      await field('ambition').fill('Rouvrir le dispensaire')
      await expect(p.getByText(/Brouillon enregistré à/)).toBeVisible()
      await p.reload()
      await expect(field('métier')).toBeVisible()
      if(width===390)await expect(field('métier')).toHaveValue('MEDECIN')
      await field('métier').selectOption('MEDECIN')
      await field('complément').selectOption({index:1})
      for(let i=1;i<=3;i++)await field('rumeur'+i).fill('Rumeur '+i)
      await p.getByRole('button',{name:'Enregistrer et continuer'}).click()
      await p.getByRole('button',{name:'Valider définitivement mon personnage'}).click()
      await expect.poll(async()=> (await one(db,'SELECT state FROM people WHERE account=$1',[a!.id]))?.state).toBe('actif')
      await p.goto(base+'/jeu?vue=guide')
      await expect(p.locator('main')).toContainText('Précepteur')
      await p.goto(base+'/jeu')
      await expect(p.getByRole('heading',{name:'Mes affaires en cours'})).toBeVisible()
      await expect.poll(async()=>!!await one(db,"SELECT 1 FROM events WHERE action='nexus.visite' AND actor=$1",[a!.id])).toBe(true)
      await db.query("UPDATE events SET created_at=now()-interval '2 hours' WHERE action='nexus.visite' AND actor=$1",[a!.id])
      await db.query("INSERT INTO notifications(account,body) VALUES($1,'Retour au Nexus')",[a!.id])
      await p.reload()
      await expect(p.getByRole('heading',{name:'Depuis votre dernière visite'})).toBeVisible()
      await expect(p.getByRole('link',{name:/^\d+ notifications?$/}).first()).toBeVisible()
      console.log(width,'sauvegarde, reprise, activation, tutoriel OK')
    }catch(error){console.log(new URL(p.url()).pathname.split('/')[1],(await p.locator('body').innerText()).slice(0,600));throw error}
    finally{await p.close()}
  }
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
