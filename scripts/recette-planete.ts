import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium,expect,type Browser} from '@playwright/test'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {makeFixtureActor} from '../tests/campagne-terrestre'
import {startCluster,freePort,closeTestPool} from '../tests/cluster'
const cluster=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{APP_URL:base,DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',MAIL_MODE:'file',
 OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_COMPTOIRS_AFFAIRES:'0',OUTRECIEL_ENSEIGNES:'1',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0'})
let server:ReturnType<typeof spawn>|undefined,browser:Browser|undefined
try{
 await migrate()
 const a=await makeFixtureActor('varkhan','Louise',['HOSPITALITE'])
 const guest=await makeFixtureActor('varkhan','Thomas',['RENSEIGNEMENTS'])
 await pool().query("UPDATE people SET published=true WHERE id=$1 OR id=$2",[a.person,guest.person])
 await pool().query("UPDATE people SET profession='ECLAIREUR_COURTIER' WHERE id=$1",[guest.person])
 await pool().query("INSERT INTO civil_locations(person,initial_world,world) VALUES($1,'ronce','ronce'),($2,'ronce','ronce')",[a.person,guest.person])
 await pool().query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],{stdio:'inherit'})
 await expect.poll(async()=>{try{return (await fetch(base+'/connexion')).ok}catch{return false}},{timeout:30000}).toBe(true)
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
 const visit=async(account:string,width:number)=>{
   const key=token()
   await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '10 minutes')",[digest(key),account])
   const ctx=await browser!.newContext({baseURL:base,locale:'fr-BE',viewport:{width,height:860}})
   await ctx.addCookies([{name:'om_session',value:key,url:base}])
   const page=await ctx.newPage()
   await page.goto('/personnage?onglet=nexus')
   await page.locator('.nexus-location a[href="/jeu/ma-planete"]').click({timeout:8000})
   await expect(page.locator('.escale')).toContainText('Louise')
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
   return page
 }
 const host=await visit(a.id,1280)
 await host.getByText('Ouvrir une auberge privée',{exact:true}).click()
 await host.locator('.escale input[name=nom]').fill('La Rose')
 await host.locator('.escale textarea[name=description]').fill('Sous les verrières')
 const code='léger comme la brume'
 await host.locator('.escale input[name=code]').fill(code)
 await host.getByRole('button',{name:'Ouvrir sur'}).click()
 await expect(host.locator('.escale h2').last()).toHaveText('La Rose')
 const page=await visit(guest.id,375)
 await page.locator('.escale summary').filter({hasText:'Voyager incognito'}).click()
 await page.locator('input[name=alias]').fill('La Brume')
 await page.getByRole('button',{name:'Prendre ce nom gratuitement'}).click()
 await expect(page.locator('.escale')).toContainText('Incognito · La Brume')
 await page.locator('.escale-door').filter({hasText:'La Rose'}).click()
 await expect(page.locator('.escale textarea[name=message]')).toHaveCount(0)
 await page.locator('.escale input[name=code]').fill(code)
 await page.getByRole('button',{name:'Entrer dans l’auberge'}).click()
 await page.locator('.escale textarea[name=message]').fill('Bonsoir aux invités')
 await page.getByRole('button',{name:'Publier dans cette salle'}).click()
 await expect(page.locator('.escale article')).toContainText('Bonsoir aux invités')
 await host.reload()
 await expect(host.locator('.escale article')).toContainText('La Brume')
 await expect(host.locator('.escale')).not.toContainText('Thomas')
 await host.locator('.escale-door').filter({hasText:'Auberge publique'}).click()
 await expect(host.locator('.escale')).not.toContainText('Bonsoir aux invités')
 console.log('Nexus, auberge privée et couverture vérifiés sur deux sessions.')
}finally{
 await browser?.close()
 if(server&&server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await closeTestPool(pool());await cluster.stop()
}
