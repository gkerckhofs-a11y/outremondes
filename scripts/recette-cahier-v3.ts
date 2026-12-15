import { chromium,expect,type BrowserContext } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import sharp from 'sharp'
import { TOTP,Secret } from 'otpauth'
import { passwordHash } from '../lib/auth'
import { one,pool,transaction } from '../lib/db'
import { post,houseAccount } from '../lib/economy-ledger'
import { configureIndividualModule } from '../lib/individual-modules'
import { staffWar,warAction } from '../lib/war-command'
import { registerLegion } from '../lib/war-cycle'
import { seedAtlasReview } from '../lib/welcome-catalogue'
import { migrate } from '../lib/setup'
import { closeTestPool,freePort,startCluster } from '../tests/cluster'
import { freeze,landFixture,makeFixtureActor,publishStep,warrant,type FixtureActor } from '../tests/campagne-terrestre'

const cluster=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{OUTRECIEL_LOCAL_EXERCISES:'1',CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,APP_URL:base,MAIL_MODE:'file',NEXT_TELEMETRY_DISABLED:'1'})
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try {
  await migrate()
  const f=await landFixture(),lord=await makeFixtureActor('valdrenn','Lady Isaline des Verrières'),other=await makeFixtureActor('ordan','Lord Elian de Ronce')
  const observers=await makeFixtureActor('ordan','Chroniqueuse du Conseil')
  await transaction(async db=>{
    await seedAtlasReview(db)
    for(const module of ['cohortes','orbite','gloire','fiscalité','ateliers','santé','corsaires','voyages','assistance'])
      await configureIndividualModule(db,f.staff,{module,actif:'oui'})
    for(const [house,member,home] of [['valdrenn',lord,'ilyne'],['ordan',other,'ronce']] as const){
      await db.query("UPDATE houses SET mode='Expansion' WHERE id=$1",[house])
      const act=await one(db,"INSERT INTO acts(house,kind,actor,details) VALUES($1,'commandement de démonstration',$2,'{}') RETURNING id",[house,f.staff.id])
      await db.query("INSERT INTO titles(house,person,act) VALUES($1,$2,$3)",[house,member.person,act!.id])
      await db.query("UPDATE fiefs SET holder=$2,controller=$2,kind='attribué',ancestral=NULL WHERE id=$1",[home,house])
      await staffWar(db,f.staff,{operation:'site',fief:home,source:'Campagne fictive de Ronce'})
      await post(db,{id:'démo-v3/'+house,cycle:null,kind:'dotation de recette',label:'Réserve du scénario de Ronce',detail:{}},[
        {asset:'C',units:20,from:'source:recette',to:houseAccount(house)},{asset:'V',units:12,from:'source:recette',to:houseAccount(house),fief:home}])
    }
  })
  await publishStep(f.staff,1,'ouvrir')
  await transaction(async db=>{
    for(const [house,home,number,name] of [['valdrenn','ilyne',3,'Légion des Verrières'],['ordan','ronce',1,'Veilleurs de Ronce']] as const){
      for(let i=1;i<=number;i++)await registerLegion(db,1,house,home,'ronce-'+house+'-'+i)
      await db.query('UPDATE war_groups SET display_name=$2 WHERE place=$1',[home,name])
    }
  })
  await warrant(f.staff,'valdrenn',1);await warrant(f.staff,'ordan',1)
  await transaction(db=>warAction(db,lord,{operation:'ordre',cycle:'1',version:'0',groupe:'garde-ronce-valdrenn-1',ordre:'attaquer',cible:'ronce',depot:'ilyne'}))
  await freeze(f.staff,1);await publishStep(f.staff,1,'publier')
  await publishStep(f.staff,2,'ouvrir');await warrant(f.staff,'valdrenn',2)
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'ignore',env:process.env})
  await expect.poll(async()=>{try{return (await fetch(base)).status}catch{return 0}},{timeout:30000}).toBe(200)
  async function identity(a:FixtureActor){
    const pw=randomBytes(20).toString('base64url'),secret=a.elevated?new Secret().base32:null
    await pool().query('UPDATE accounts SET hash=$1,otp_secret=$2 WHERE id=$3',[await passwordHash(pw),secret,a.id])
    return {email:a.id+'@example.test',password:pw,code:secret?new TOTP({secret}).generate():''}
  }
  if(process.argv.includes('--visite')){
    const account=await identity(lord)
    console.log('Campagne fictive de Ronce · '+base+'/jeu/table-de-guerre\nCourriel de démonstration · '+account.email+'\nMot de passe temporaire · '+account.password)
    console.log('Connectez-vous puis ouvrez le cycle 1 sur la Table de guerre. Ctrl+C ferme la base temporaire.')
    await Promise.race([once(process,'SIGINT'),once(process,'SIGTERM')])
  }else if(process.argv.includes('--http')){
    const session=await fetch(base+'/action/connexion',{method:'POST',headers:{origin:base,accept:'application/json'},body:new URLSearchParams(await identity(lord))})
    expect((await session.json()).ok).toBe(true)
    const cookie=session.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')
    for(const url of ['/jeu/table-de-guerre','/jeu/table-de-guerre?vue=projection','/jeu/flottilles','/jeu/fiscalite','/jeu/sante','/jeu/ateliers','/jeu/corsaires','/jeu/alliances-militaires','/jeu/guide-pilote-v3','/planche/p/ronce','/art/valdrenn.png']){
      const response=await fetch(base+url,{headers:{cookie},redirect:'manual'});expect(response.status).toBe(200)
      if(url.includes('table-de-guerre')){
        const html=await response.text();expect(html).toContain('Légion des Verrières');expect(html).not.toContain('acc-prevaine')
        if(url.includes('projection'))expect(html).not.toContain('Préparer et sceller un ordre')
      }
    }
    console.log('Le pilote authentifié rend les écrans et sert la planète et le blason.')
  }else{
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']})
    const dest=process.env.OUTRECIEL_CAPTURES
    if(dest)await mkdir(dest,{recursive:true})
    async function visit(a:FixtureActor,width:number):Promise<BrowserContext>{
      const login=await identity(a),ctx=await browser!.newContext({baseURL:base,viewport:{width,height:width===390?844:920},locale:'fr-BE'})
      const response=await ctx.request.post('/action/connexion',{headers:{origin:base,accept:'application/json'},form:login})
      expect((await response.json()).ok).toBe(true);return ctx
    }
    const desktop=await visit(lord,1440),phone=await visit(observers,390),registry=await visit(f.staff,1280)
    const page=await desktop.newPage(),mobile=await phone.newPage(),greffe=await registry.newPage()
    const errors:string[]=[]
    for (const screen of [page,mobile,greffe]) screen.on('pageerror',e=>errors.push(e.message))
    await page.goto('/personnage?onglet=nexus')
    await page.getByRole('link',{name:'Rejoindre la Salle de guerre'}).click()
    await expect(page).toHaveURL(base+'/jeu/ma-maison?onglet=guerre')
    await expect(page.getByText('Ordres ouverts',{exact:true})).toBeVisible()
    await page.goto('/jeu/table-de-guerre')
    console.log('Table · '+new URL(page.url()).pathname+' · '+(await page.locator('h1').allTextContents()).join(' / ')+' · '+await page.locator('.war-tools select').count()+' sélecteurs')
    await expect(page.locator('.war-table')).toBeVisible()
    await page.getByLabel('Système',{exact:true}).selectOption('Meros')
    await page.getByRole('button',{name:'Ronce',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Légion des Verrières'})).toBeVisible()
    await expect(page.locator('.war-planet')).toBeVisible()
    await expect.poll(()=>page.locator('.war-planet').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect.poll(()=>page.locator('.war-crest').first().evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    if(dest)await sharp(await page.locator('.war-table').screenshot()).resize({width:1200,withoutEnlargement:true}).webp({quality:79}).toFile(join(dest,'table-de-ronce.webp'))
    await page.getByText('Préparer et sceller un ordre').click()
    await page.getByLabel('Ordre du groupe').selectOption('défendre')
    await page.getByRole('button',{name:'Sceller mon ordre'}).click()
    await expect(page).toHaveURL(/\/jeu\/table-de-guerre/)
    expect((await one(pool(),"SELECT instructions->>'action' op FROM war_orders WHERE cycle=2 AND army='garde-ronce-valdrenn-1'"))?.op).toBe('défendre')
    await page.setViewportSize({width:390,height:844})
    await page.getByLabel('Système',{exact:true}).selectOption('Meros')
    await page.getByRole('button',{name:'Ronce',exact:true}).click()
    await page.getByText('Préparer et sceller un ordre').click()
    await page.getByLabel('Ordre du groupe').selectOption('tenir')
    await page.getByRole('button',{name:'Remplacer l’ordre scellé'}).click()
    await expect(page).toHaveURL(/\/jeu\/table-de-guerre/)
    expect((await one(pool(),"SELECT revision,instructions->>'action' op FROM war_orders WHERE cycle=2 AND army='garde-ronce-valdrenn-1'"))).toEqual({revision:2,op:'tenir'})
    // The real palace is the command workspace. Read the dossier without
    // issuing another order; exercise the map-selection round trip.
    await page.goto('/jeu/ma-maison?onglet=guerre')
    await expect(page.getByRole('heading',{name:'Mes forces'})).toBeVisible()
    await page.locator('.war-roster-card').filter({hasText:'Légion des Verrières'}).click()
    await expect(page.getByRole('heading',{name:'Légion des Verrières'})).toBeVisible()
    await page.getByText('Préparer et sceller un ordre').click()
    await expect(page.locator('.order-dossier-section')).toHaveCount(4)
    await expect(page.locator('.order-dossier-header')).toContainText('Légion des Verrières')
    await page.getByLabel('Ordre du groupe').selectOption('défendre')
    await expect(page.locator('.order-dossier-summary')).toContainText('Défendre')
    await page.getByLabel('Ordre du groupe').selectOption('marcher')
    if(await page.getByRole('button',{name:'Choisir sur la carte',exact:true}).isVisible()){
      await page.getByRole('button',{name:'Choisir sur la carte',exact:true}).click()
      await expect(page.getByText('Choisissez une cible sur la carte ou dans la liste.')).toBeVisible()
      await page.getByRole('button',{name:'Annuler le choix sur carte'}).click()
      await expect(page.getByLabel('Ordre du groupe')).toHaveValue('marcher')
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    if(dest)await page.locator('.order-dossier').screenshot({path:join(dest,'ordre-martial-mobile.png')})
    await page.setViewportSize({width:1440,height:920})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await mobile.goto('/jeu/table-de-guerre?vue=projection')
    await mobile.getByLabel('Archives de campagne').selectOption('1')
    await mobile.getByRole('button',{name:'Relire le cycle'}).click()
    await expect(mobile).toHaveURL(/vue=projection.*cycle=1/)
    await mobile.getByLabel('Suivre une formation').selectOption('garde-ronce-valdrenn-1')
    await mobile.getByRole('button',{name:'Bilan',exact:true}).click()
    await expect(mobile.getByRole('heading',{name:'Victoire',exact:true})).toBeVisible()
    await expect(mobile.locator('.campaign-place')).toContainText('Valdrenn')
    await expect(mobile.locator('.campaign-place')).toContainText('Ordan')
    await expect.poll(()=>mobile.locator('.campaign-fresco').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    expect(await mobile.getByText('Préparer et sceller un ordre').count()).toBe(0)
    expect(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    if(dest)await sharp(await mobile.locator('.campaign-replay').screenshot()).webp({quality:78}).toFile(join(dest,'bataille-ronce-mobile.webp'))
    const spectator=await visit(observers,1440)
    const guest=await spectator.newPage()
    guest.on('pageerror',e=>errors.push(e.message))
    await guest.goto('/carte')
    await expect(guest.getByRole('heading',{name:'Carte stratégique de l’Imperium'})).toBeVisible()
    await expect(guest.getByRole('button',{name:'Tous 145',exact:true})).toBeVisible()
    await expect(guest.getByRole('button',{name:'Non révélées 24',exact:true})).toBeVisible()
    await expect(guest.locator('.sector-button')).toHaveCount(9)
    await expect(guest.locator('.chart-gate')).toHaveCount(12)
    if(dest)await guest.locator('.official-chart').screenshot({path:join(dest,'carte-officielle.png')})
    await guest.getByRole('button',{name:'Voir le système de Meros',exact:true}).click()
    await expect(guest.locator('.territory-button')).toHaveCount(24)
    await guest.getByRole('button',{name:'Ronce',exact:true}).click()
    await expect(guest.locator('.war-detail h2')).toHaveText('Ronce')
    await expect(guest).toHaveURL(/systeme=meros&monde=ronce/)
    await expect(guest.locator('.war-detail')).toContainText('Légion des Verrières')
    await expect(guest.getByText('Préparer et sceller un ordre')).toHaveCount(0)
    await guest.getByRole('button',{name:'Vue générale',exact:true}).click()
    await guest.getByRole('searchbox',{name:'Rechercher un monde'}).fill('aulneve')
    await expect(guest.getByRole('list',{name:'Planètes de la carte'}).locator('li')).toHaveCount(1)
    await guest.getByRole('list',{name:'Planètes de la carte'}).getByRole('button').click()
    await expect(guest.locator('.war-detail h2')).toHaveText('Aulnève')
    await guest.setViewportSize({width:390,height:844})
    await guest.goto('/jeu/table-de-guerre?systeme=meros&monde=ronce&vue=projection')
    await expect(guest).toHaveURL(/\/jeu\/table-de-guerre\?systeme=meros&monde=ronce/)
    await expect(guest.locator('.war-detail h2')).toHaveText('Ronce')
    await expect(guest.locator('.strategic-svg')).toHaveAttribute('viewBox','0 0 400 550')
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    if(dest)await guest.locator('.war-stage').screenshot({path:join(dest,'systeme-mobile.png')})
    await guest.getByRole('button',{name:'Signal 1',exact:true}).click()
    await expect(guest.locator('.war-detail')).toContainText('Son nom n’a pas encore été rendu public')
    await expect(guest.locator('.war-detail h2')).toBeInViewport()
    await guest.setViewportSize({width:1440,height:920})
    await guest.goto('/carte')
    await guest.getByRole('navigation',{name:'Manœuvres',exact:true}).getByRole('link',{name:/Voir les flottes et les légions en exercice/}).click()
    await expect(guest.getByRole('heading',{name:'Manœuvres des trois Maisons'})).toBeVisible()
    await expect(guest.locator('.fleet-counter:has(.fleet-base)')).toHaveCount(3)
    await expect(guest.locator('.empire-legion')).toHaveCount(3)
    await expect.poll(()=>guest.locator('.drill-illustration > img').evaluateAll(imgs=>imgs.every(el=>(el as HTMLImageElement).naturalWidth>0))).toBe(true)
    if(dest)await guest.locator('.official-chart').screenshot({path:join(dest,'manoeuvres-deploiement.png')})
    const camps=guest.getByRole('group',{name:'Choisir une Maison'})
    if(dest){
      const albumContext=await visit(observers,390)
      const album=await albumContext.newPage()
      await album.goto('/carte/manoeuvres')
      const maisons=album.getByRole('group',{name:'Choisir une Maison'})
      for(const [id,name] of [['valdrenn','Valdrenn'],['ordan','Ordan'],['sereim','Sereïm']]){
        await maisons.getByRole('button',{name,exact:true}).click()
        await expect(maisons.getByRole('button',{name,exact:true})).toHaveAttribute('aria-pressed','true')
        await album.locator('.drill-cards').screenshot({path:join(dest,'formations-'+id+'.png')})
      }
      await album.close()
    }
    await camps.getByRole('button',{name:'Ordan',exact:true}).click()
    await guest.getByRole('button',{name:'Localiser Veilleurs de Ronce'}).click()
    await expect(guest.locator('.war-detail h2')).toHaveText('Ronce')
    await expect(guest.locator('.world-garrison')).toContainText('2 cohortes')
    await guest.getByRole('link',{name:'Après la manœuvre',exact:true}).click()
    await expect(guest.locator('.war-detail h2')).toHaveText('Sélas')
    await expect(guest.locator('.world-garrison')).toContainText('1 cohorte')
    await expect(guest.locator('.formation-trail')).toHaveCount(2)
    await guest.getByRole('button',{name:'Ronce',exact:true}).click()
    await expect(guest.locator('.world-garrison')).toContainText('Légion des Verrières')
    await expect(guest.locator('.world-status')).toContainText('Disputée')
    await guest.setViewportSize({width:390,height:844})
    await camps.getByRole('button',{name:'Sereïm',exact:true}).click()
    await guest.getByRole('button',{name:'Localiser Flottille des Deux Clefs'}).click()
    await expect(guest.locator('.war-detail h2')).toHaveText('Solance')
    await expect(guest.locator('.war-detail')).toContainText('2 escadres')
    await expect(guest).toHaveURL(/formation=flotte-sereim/)
    await guest.reload()
    await expect(guest.locator('.war-detail h2')).toHaveText('Solance')
    await guest.getByRole('link',{name:'Déploiement',exact:true}).click()
    await expect(guest.locator('.war-detail h2')).toHaveText('Halys')
    await expect(guest.locator('.war-detail')).toContainText('Flottille des Deux Clefs')
    await expect(guest.locator('.drill-cards')).toContainText('Névane')
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    if(dest)await guest.locator('.formation-gallery').screenshot({path:join(dest,'manoeuvres-mobile.png')})
    await expect(guest.getByText('Préparer et sceller un ordre')).toHaveCount(0)
    await guest.getByRole('link',{name:'Carte officielle de l’Imperium'}).click()
    await expect(guest.locator('.formation-gallery')).toHaveCount(0)
    await expect(guest.getByText('Flottille des Deux Clefs')).toHaveCount(0)
    await guest.setViewportSize({width:1440,height:920})
    await guest.goto('/decouvrir')
    expect(new URL(guest.url()).pathname).toBe('/decouvrir')
    await guest.goto('/decouvrir/campagne-de-ronce')
    for(const [index,verdict] of ['Victoire','Statu quo','Défaite'].entries()){
      await guest.getByRole('button',{name:'Cycle '+(index+1),exact:true}).click()
      await guest.getByRole('button',{name:'Engagement',exact:true}).click()
      await guest.getByRole('button',{name:'Bilan',exact:true}).click()
      await expect(guest.getByRole('heading',{name:verdict,exact:true})).toBeVisible()
    }
    await expect(guest.getByRole('list',{name:'Conséquences publiées'})).toContainText('Repli vers Ilyne')
    const livery=guest.locator('.campaign-piece.legion img[src="/art/livrees/valdrenn.svg"]')
    await expect(livery).toBeVisible()
    await expect.poll(()=>livery.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    if(dest)await sharp(await guest.locator('.campaign-replay').screenshot()).resize({width:1200,withoutEnlargement:true}).webp({quality:80}).toFile(join(dest,'ronce-repli.webp'))
    await guest.close()
    await greffe.goto('/regie/table-de-guerre');await greffe.getByLabel('Étudier les routes proposées').check()
    await expect(greffe.getByRole('status')).toContainText('4 correspondances proposées')
    for(const url of ['/jeu/flottilles','/jeu/ateliers','/jeu/sante','/jeu/corsaires','/jeu/fiscalite','/jeu/guide-pilote-v3','/jeu/alliances-militaires']){
      const response=await page.goto(url);expect(response?.status()).toBe(200)
    }
    await page.goto('/jeu/fiscalite')
    const forecast=page.getByRole('heading',{name:'Prévision du cycle 3',exact:true})
    await expect(forecast).toBeVisible()
    await expect(page.getByText('Impôt féodal à recevoir',{exact:true})).toBeVisible()
    await page.getByRole('link',{name:'Bureau de l’Argentier',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Bureau de l’Argentier',exact:true})).toBeVisible()
    await expect(forecast).toBeVisible()
    await mobile.goto('/jeu/fiscalite')
    await expect(mobile.getByText(/La consultation des actes fiscaux demande un mandat au sein de votre Maison/)).toBeVisible()
    await expect(mobile.getByText('Impôt féodal à recevoir',{exact:true})).toHaveCount(0)
    expect(errors).toEqual([])
    console.log('Ronce · ordres scellés depuis la carte, images chargées, projection à 390 px, étude du greffe et parcours du pilote vérifiés.')
  }
} finally {
  await browser?.close()
  if(server&&server.exitCode===null){const exited=once(server,'exit');server.kill('SIGTERM');await Promise.race([exited,wait(3000)])}
  await closeTestPool(pool());await cluster.stop()
}
