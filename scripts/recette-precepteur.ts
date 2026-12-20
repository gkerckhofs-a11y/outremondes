import {guideSteps} from '../lib/player-guide'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium,expect,type Browser} from '@playwright/test'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {makeFixtureActor} from '../tests/campagne-terrestre'
import {startCluster,freePort,closeTestPool} from '../tests/cluster'

const cluster=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{APP_URL:base,DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',MAIL_MODE:'file'})
let server:ReturnType<typeof spawn>|undefined,browser:Browser|undefined
try{
 await migrate()
 const a=await makeFixtureActor('varkhan','Éléonore de Veyr',['CHRONIQUE'])
 await pool().query("UPDATE people SET profession='CHRONIQUEUR' WHERE id=$1",[a.person])
 const raw=token()
 await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '10 minutes')",[digest(raw),a.id])
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],{stdio:'inherit'})
 await expect.poll(async()=>{try{return (await fetch(base+'/connexion')).ok}catch{return false}},{timeout:30000}).toBe(true)
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
 const ctx=await browser.newContext({baseURL:base,locale:'fr-BE'})
 await ctx.addCookies([{name:'om_session',value:raw,url:base}])
 const page=await ctx.newPage()
 const dir=process.env.PRECEPTEUR_CAPTURES

 for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900})
   await page.goto('/jeu')
   await expect(page.getByRole('heading',{name:'Cabinet du Chroniqueur'})).toBeVisible()
   await page.getByRole('button',{name:'Découvrir les onglets'}).click()
   const tour=page.getByRole('dialog',{name:'Le Précepteur impérial (tutoriel)',exact:true})
   await tour.locator('summary').filter({hasText:'Ma Maison'}).click()
   await expect(tour.getByText('Bibliothèque de votre Maison.',{exact:false})).toBeVisible()
   expect(await tour.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
   if(dir)await page.screenshot({path:dir+'/Onglets-'+width+'.png'})
   await page.keyboard.press('Escape')
   await expect(tour).toBeHidden()
   await expect(page.getByRole("heading",{name:"Le Précepteur impérial (tutoriel)",exact:true})).toBeVisible()
   if(dir)await page.screenshot({path:dir+'/Accueil-'+width+'.png',fullPage:true})
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
   await page.getByRole('link',{name:'Que puis-je faire ?',exact:true}).last().click()
   await expect(page.getByRole('heading',{name:'Que puis-je faire ?'})).toBeVisible()
   await expect(page.getByRole("link",{name:"Tutoriel du Précepteur"})).toBeVisible()
   await expect(page.getByRole("heading",{name:"Les étapes du tutoriel"})).toBeVisible()
   if(dir)await page.screenshot({path:dir+'/Guide-'+width+'.png'})
   const query=page.getByRole('searchbox')
   await query.fill('je veux ecrire une missive')
   await expect(page.getByRole('link',{name:'Écrire une missive',exact:true})).toBeVisible()
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
   await page.locator('summary[aria-label="Tutoriel pas à pas · Écrire une missive"]').click()
   const lesson=page.locator('.activity-lesson[open]')
   await expect(lesson.locator('li')).toHaveCount(3)
   await expect(lesson).toContainText('Envoyer la missive')
   await expect(lesson.getByRole('link')).toHaveAttribute('href','/jeu/correspondances?onglet=rediger')
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
   if(dir){await lesson.scrollIntoViewIfNeeded();await page.screenshot({path:dir+'/Lecon-'+width+'.png'})}
   await query.fill('Comment envoyer une lettre ?')
   await expect(page.getByRole('link',{name:'Écrire une missive',exact:true})).toBeVisible()
   await query.fill('inexistant-123')
   await expect(page.getByText('Aucune activité trouvée.',{exact:false})).toBeVisible()
   await page.getByRole('button',{name:'Effacer les filtres'}).click()
 }
 for(const [path,label] of [
   ['/personnage?onglet=chroniques','Ma légende'],
   ['/personnage?onglet=lignage','Ma légende'],
   ['/personnage?onglet=dignites','Ma légende'],
   ['/atlas/ronce','Les Mondes'],
   ['/jeu/correspondances','Reçues'],
   ['/jeu/vie-imperiale','Accueil'],
   ['/bibliotheque/lignages','Lignages'],
   ['/jeu/ma-maison?onglet=intendance','Intendance'],
 ]){
   await page.goto(path)
   await page.getByRole('button',{name:'Comprendre les onglets'}).click()
   const tour=page.getByRole('dialog',{name:'Le Précepteur impérial (tutoriel)',exact:true})
   await expect(tour.getByText(label+' · Vous êtes ici',{exact:true})).toBeVisible()
   await tour.getByRole('button',{name:'Fermer'}).click()
 }
 await page.goto('/jeu/ma-maison?onglet=archives')
 await page.getByRole('button',{name:'Comprendre les onglets'}).click()
 const help=page.getByRole('dialog',{name:'Le Précepteur impérial (tutoriel)',exact:true})
 await expect(help.getByText('Catalogue · Vous êtes ici')).toBeVisible()
 await expect(help.getByRole('link',{name:'Lignage',exact:true})).toHaveCount(1)
 await help.getByRole('link',{name:'Que puis-je faire ?',exact:true}).click()
 await expect(page.locator('.guide-context')).toContainText('Les Archives')
 await expect(page.getByRole('button',{name:'Maison',exact:true})).toHaveAttribute('aria-pressed','true')
 await page.getByRole('button',{name:'Étape comprise',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Découvrir ma Maison'})).toBeVisible()
 await page.goto('/jeu')
 await expect(page.getByRole('heading',{name:'Découvrir ma Maison'})).toBeVisible()
 await page.getByRole('button',{name:'Masquer sur mon accueil'}).click()
 await expect(page.locator('.today-guide,.nexus-mentor')).toHaveCount(0)
 await page.getByRole('link',{name:/Reprendre le tutoriel/}).click()
 await page.getByRole('button',{name:'Afficher sur mon accueil'}).click()
 await page.goto('/jeu')
 await expect(page.getByRole('heading',{name:'Découvrir ma Maison'})).toBeVisible()
 await expect(page.locator('.today-guide')).toBeVisible()
 for(const [mark] of guideSteps(true)){
   await pool().query('INSERT INTO player_guide_marks(account,person,mark) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[a.id,a.person,mark])
 }
 await page.reload()
 await expect(page.locator('.today-guide,.nexus-mentor')).toHaveCount(0)
 await page.getByRole('link',{name:'Revoir le tutoriel du Précepteur'}).click()
 await expect(page.getByRole('heading',{name:'Les étapes du tutoriel'})).toBeVisible()
 console.log('Guide et reprise vérifiés à 320, 390 et 1440 px.')
}finally{
 await browser?.close()
 if(server&&server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await closeTestPool(pool());await cluster.stop()
}
