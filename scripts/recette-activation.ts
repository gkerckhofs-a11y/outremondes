import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,opal,a0,landFixture} from '../tests/campagne-terrestre'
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
    const click=async(action:string)=>{await p.locator('form[action="/action/'+action+'"] button[type=submit]').first().click();await p.waitForLoadState()}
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
        await p.getByRole('link',{name:'Créer mon personnage',exact:true}).first().click()
        await field('nom').fill('Brouillon avant invitation')
        await p.getByRole('button',{name:'Enregistrer le brouillon'}).click()
        await expect(field('nom')).toHaveValue('Brouillon avant invitation')
        await p.goto(base+'/personnage?etape=4')
        await expect(p.getByText('Votre aventure commencera véritablement au sein d’une Maison.')).toBeVisible()
        await expect(p.getByRole('button',{name:'Valider définitivement mon personnage'})).toHaveCount(0)
        expect(await one(db,'SELECT FROM people WHERE account=$1',[a!.id])).toBeUndefined()
        const raw=await transaction(t=>invite(t,lord,{email,maison:amber,metier:'MEDECIN'}))
        await p.goto(base+'/invitation/'+raw)
        await click('rejoindre')
        await p.getByText('Terminer la création de mon personnage',{exact:true}).first().click()
      }
      await expect(p).toHaveURL(/personnage.*etape=1/)
      if(width===390)await expect(field('nom')).toHaveValue('Brouillon avant invitation')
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
      const person=(await one(db,'SELECT id FROM people WHERE account=$1',[a!.id]))!.id
      const meeting=randomUUID(),lab=randomUUID(),model=randomUUID(),project=randomUUID()
      await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert') ON CONFLICT DO NOTHING")
      await db.query(`INSERT INTO pro_facilities(id,cycle,fief,house,master,skill,owner,name,kind)
        VALUES($1,1,$2,$3,$4,'RECHERCHE','essai','Atelier','laboratoire')`,[lab,a0,amber,lord.person])
      await db.query(`INSERT INTO pro_science_models(id,title,kind,brief,finding,source,registrar)
        VALUES($1,'Fragments','relevé de vestige','Notice','Secret','Essai',$2)`,[model,lord.id])
      await db.query(`INSERT INTO pro_research(id,model,facility,researcher,patron,cycle)
        VALUES($1,$2,$3,$4,$5,1)`,[project,model,lab,lord.person,person])
      await db.query(`INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,fingerprint)
        VALUES(gen_random_uuid(),'alliance',$1,$2,'Texte diplomatique',$3,$4,'débat',repeat('a',64))`,[lord.id,'Pacte '+width,amber,opal])
      await db.query(`INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at)
        VALUES($1,$2,'Bal',$3,'Invitation',now()+interval '1 day')`,[meeting,lord.id,'Bal '+width])
      await db.query(`INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope)
        VALUES($1,'publié','maison','directe',now()+interval '2 days',$2)`,[meeting,amber])
      await db.query("INSERT INTO events(action,target) VALUES('rencontre.publier',$1)",[meeting])
      const visit=async(reload=false)=>{
        const response=p.waitForResponse(r=>r.url()===base+'/action/visite-nexus'&&r.request().method()==='POST')
        if(reload)await p.reload()
        else await p.goto(base+'/jeu')
        expect((await response).ok()).toBe(true)
      }
      await visit(true)
      await expect(p.getByRole('heading',{name:'Depuis votre dernière visite'})).toBeVisible()
      await expect(p.getByRole('link',{name:/^\d+ notifications?$/}).first()).toBeVisible()
      for(const [label,expected] of [['Rencontre de Maison · Bal '+width,'Bal '+width],['Alliance · Pacte '+width,'Pacte '+width],['Examiner la proposition · Fragments','Fragments']]){
        await p.getByRole('link',{name:label}).click()
        await expect(p.locator('main')).toContainText(expected)
        if(expected==='Fragments')await expect(p.locator('#recherche-'+project)).toBeVisible()
        else await visit()
      }
      const reception=randomUUID()
      await db.query(`INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at,practical)
        VALUES($1,$2,'Mariage','Noces secrètes','Invitation','2040-05-31T22:30:00Z','Salon confidentiel')`,[reception,lord.id])
      await p.goto(base+'/jeu/politique?vue=saison')
      const calendar=p.locator('#calendrier-imperial')
      await expect(calendar).toBeVisible()
      await expect(p.locator('main')).not.toContainText('Noces secrètes')
      await db.query("INSERT INTO social_guests(reception,guest) VALUES($1,$2)",[reception,a!.id])
      await p.reload()
      await calendar.locator('select').selectOption({label:'Invitations'})
      await calendar.getByRole('button',{name:'Prochain rendez-vous'}).click()
      await expect(calendar.locator('h3')).toContainText('juin 2040')
      await expect(calendar.locator('time')).toHaveText('00:30')
      await expect(calendar.getByText('Réponse attendue',{exact:false})).toHaveCount(1)
      await calendar.getByRole('button',{name:'Mois précédent'}).click()
      await expect(calendar).not.toContainText('Noces secrètes')
      await calendar.getByRole('button',{name:'Mois suivant'}).click()
      await calendar.getByRole('button',{name:/1 juin 2040/}).first().click()
      await expect(calendar.getByRole('link',{name:/Noces secrètes/})).toHaveCount(1)
      await expect(p.locator('main')).not.toContainText('Salon confidentiel')
      expect(await calendar.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true)
      await calendar.getByRole('link',{name:/Noces secrètes/}).click()
      await expect(p).toHaveURL(new RegExp('#reception-'+reception))
      console.log(width,'calendrier, invitation privée et heure de Bruxelles OK')
      console.log(width,'activation, visite, rencontre, alliance et recherche OK')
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
