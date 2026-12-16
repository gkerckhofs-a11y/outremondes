import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {chromium,expect,type Browser} from '@playwright/test'
import {pool,transaction} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {makeFixtureActor} from '../tests/campagne-terrestre'
import {startCluster,freePort,closeTestPool} from '../tests/cluster'
import {comptoirOfficePath,comptoirPath,foundingStock,imperialShopFor} from '../lib/comptoirs-rules'
import {comptoirAction} from '../lib/comptoirs'
import {businessAction} from '../lib/comptoirs-business'
import {post,personalAccount} from '../lib/economy-ledger'
import {configureIndividualModule,snapshotIndividualModules} from '../lib/individual-modules'

const cluster=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{APP_URL:base,DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',MAIL_MODE:'file',
 OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_COMPTOIRS_AFFAIRES:'0',OUTRECIEL_ENSEIGNES:'1',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0'})
let server:ReturnType<typeof spawn>|undefined,browser:Browser|undefined
try{
 await migrate()
 const a=await makeFixtureActor('varkhan','Visiteur du marché')
 const owner=await makeFixtureActor('varkhan','Émilie de Veyr',['NEGOCE'])
 const staff=await makeFixtureActor('varkhan','Régie du marché')
 staff.elevated=true
 const item=foundingStock[0],shop=imperialShopFor(item.number)!
 await transaction(async db=>{
   await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
   await db.query("UPDATE people SET published=true,profession='NEGOCIANT' WHERE id=$1",[owner.person])
   await db.query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 hour',now()+interval '14 days')")
   await configureIndividualModule(db,staff,{module:'possessions',actif:'oui'})
   await snapshotIndividualModules(db,1)
   await post(db,{id:'annuaire/'+owner.person,cycle:1,kind:'dotation',label:'Dotation de recette',detail:{}},[{asset:'C',units:100,from:'source:recette',to:personalAccount(owner.person)}])
   for(const operation of ['importer','stock-fondateur','adresse'])await comptoirAction(db,staff,{operation,reference:randomUUID(),confirmation:'oui',boutique:shop.id,monde:'ronce',revision:'0'})
   await db.query("INSERT INTO civil_locations(person,initial_world,world) VALUES($1,'ronce','ronce')",[owner.person])
 })
 const open=(monde:string)=>transaction(db=>businessAction(db,owner,{operation:'enseigne-creer',confirmation:'oui',reference:randomUUID(),monde,nom:'Les Quatre Vents',specialite:'Étoffes',description:'Draps et soieries de voyage.'}))
 await expect(open('meros')).rejects.toMatchObject({code:'affaires-monde'})
 await open('ronce')
 await expect(transaction(db=>businessAction(db,owner,{operation:'compagnie-creer',confirmation:'oui',reference:randomUUID()}))).rejects.toMatchObject({code:'affaires-ferme'})
 const raw=token()
 await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,false,now()+interval '10 minutes')",[digest(raw),a.id])
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],{stdio:'inherit'})
 await expect.poll(async()=>{try{return (await fetch(base+'/connexion')).ok}catch{return false}},{timeout:30000}).toBe(true)
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
 const admin=await browser.newContext({baseURL:base,locale:'fr-BE'})
 const key=token()
 await pool().query("INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,true,now()+interval '10 minutes')",[digest(key),staff.id])
 await admin.addCookies([{name:'om_session',value:key,url:base}])
 const office=await admin.newPage()
 await office.goto(comptoirOfficePath)
 const plan=office.locator('#adresses')
 await expect(plan).toContainText('1 sur 6')
 const assigned=plan.locator('details').filter({hasText:shop.name})
 await expect(assigned.locator('select')).toHaveValue('ronce')
 const proposed=plan.locator('details').filter({hasText:'Le Grand Grimoire'})
 await proposed.locator('summary').click()
 await expect(proposed.locator('select')).toHaveValue('sepale')
 await expect(proposed).toContainText('Solance → Astréa')
 await expect(proposed.locator('input[name=confirmation]')).not.toBeChecked()
 for(const width of [320,1440]){
   await office.setViewportSize({width,height:900})
   expect(await plan.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
 }
 expect((await pool().query('SELECT * FROM comptoir_addresses')).rowCount).toBe(1)
 await admin.close()
 const ctx=await browser.newContext({baseURL:base,locale:'fr-BE'})
 await ctx.addCookies([{name:'om_session',value:raw,url:base}])
 const page=await ctx.newPage()
 for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900})
   await page.goto(comptoirPath+'?monde=ronce')
   await expect(page.getByRole('heading',{name:'Annuaire commercial'})).toBeVisible()
   await expect(page.locator('.directory-card')).toHaveCount(2)
   await expect(page.locator('.directory-card a[href="/jeu/voyages?monde=ronce"]')).toHaveCount(2)
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
   if(process.env.ANNUAIRE_CAPTURES)await page.screenshot({path:process.env.ANNUAIRE_CAPTURES+'/annuaire-'+width+'.png',fullPage:true})
   await page.locator('.shop-filters summary').click()
   await page.locator('input[name="q"]').fill('emilie')
   await page.locator('.shop-search button').click()
   await expect(page.locator('.directory-card')).toHaveCount(1)
   await expect(page.locator('.directory-card')).toContainText('Les Quatre Vents')
 }
 await page.goto(comptoirPath+'?boutique='+shop.id)
 await expect(page.locator('main')).toContainText('Cette boutique se visite sur place')
 await page.goto(comptoirPath+'?numero='+item.number)
 await expect(page.locator('main')).not.toContainText(item.name)
 await pool().query("INSERT INTO civil_locations(person,initial_world,world) VALUES($1,'ronce','ronce')",[a.person])
 await page.goto('/atlas/ronce')
 await page.getByRole('link',{name:'Commerces de ce monde'}).click()
 await expect(page.locator('.directory-card')).toHaveCount(2)
 await page.locator('.directory-card').filter({hasText:shop.name}).getByRole('link',{name:'Entrer dans la boutique'}).click()
 await expect(page.locator('main')).toContainText(item.name)
 await page.goto(comptoirPath+'?monde=ronce')
 await page.locator('.directory-card').filter({hasText:'Les Quatre Vents'}).getByRole('link',{name:'Entrer dans la boutique'}).click()
 await expect(page.locator('#vitrine')).toContainText('Les Quatre Vents')
 console.log('Annuaire, filtres, vitrine, trajet et accès local vérifiés.')
}finally{
 await browser?.close()
 if(server&&server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 await closeTestPool(pool());await cluster.stop()
}
