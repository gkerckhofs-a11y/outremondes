import {post,houseAccount,personalAccount} from '../lib/economy-ledger'
import {openSession} from '../lib/auth'
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {migrate} from '../lib/setup'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'galaxie-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const {member,lord,other}=await landFixture()
  await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
  await db.query("UPDATE launch_v54 SET mode='fondateurs'")
  await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','oui-oui')")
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
 await db.query("UPDATE people SET active_at=now(),skills=ARRAY['NEGOCE'] WHERE id=$1",[lord.person])
 await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'publié'),(2,'ouvert')")
 await db.query("INSERT INTO eco_offers(id,cycle,fief,seller,actor,resource,quantity,price,state) VALUES(gen_random_uuid(),1,'ronce',$1,$2,'A',4,4,'vendue')",[houseAccount(amber),lord.id])
 await transaction(t=>post(t,{id:'fixture/bourse',cycle:2,kind:'essai',label:'Essai isolé',detail:{}},[
    {from:'source:test',to:houseAccount(amber),asset:'A',units:4,fief:'ronce'},
    {from:'source:test',to:personalAccount(member.person),asset:'C',units:6}
 ]))
 const seller=await enter(lord.id,1300),buyer=await enter(member.id,360),manager=await enter(other.id,390)
 const url=base+'/jeu/comptoirs'
 await seller.goto(url)
 await seller.getByText('Ronce · Alliages · 4 disponibles',{exact:true}).click()
 const form=seller.locator('#vendre details[open] form')
 await form.getByLabel('Unités dans le lot').fill('2')
 await form.getByLabel('Prix du lot en crédits').fill('5')
 await expect(form.locator('output')).toContainText('2,5 C/u')
 await form.getByText('Publier l’offre ferme').click()
 await expect(seller.getByText('Retirer cette offre')).toBeVisible()
 await manager.goto(url)
 await manager.getByLabel('Compte payeur').selectOption('maison')
 await expect(manager.getByText(/Aucun départ local possible/)).toBeVisible()
 await buyer.goto(url)
 await expect(buyer.getByText('Stock personnel sur place.',{exact:false})).toBeVisible()
 await buyer.getByRole('combobox',{name:'Matière',exact:true}).selectOption('V')
 await buyer.getByText('Réinitialiser les filtres').click()
 await expect(buyer.getByText('Solde après achat · 1 C')).toBeVisible()
 for(const page of [seller,buyer,manager]){
   const overflow=await page.locator('.gx').evaluate(e=>e.scrollWidth-e.clientWidth)
   expect(overflow).toBeLessThanOrEqual(1)
 }
 if(process.env.GX_SCREEN)for(const page of [buyer,seller])await page.locator('.gx').screenshot({path:process.env.GX_SCREEN+page.viewportSize()!.width+'.png'})
 await buyer.getByText('Acheter ce lot pour 5 C').click()
 await expect(buyer.getByText('Aucune offre ferme en cours.')).toBeVisible()
 await expect(buyer.getByText(/150 % depuis le cycle 1/)).toBeVisible()
 await buyer.getByText('Historique des ventes').click()
 await expect(buyer.locator('.gx-bar')).toHaveCount(2)
 await buyer.getByText('Ronce · Alliages · 2 disponibles',{exact:true}).click()
 const resale=buyer.locator('#vendre details[open] form')
 await resale.getByLabel('Unités dans le lot').fill('1')
 await resale.getByLabel('Prix du lot en crédits').fill('4')
 await resale.getByText('Publier l’offre ferme').click()
 await buyer.getByText('Retirer cette offre').click()
 await expect(buyer.getByText('Aucune offre ferme en cours.')).toBeVisible()
 await seller.goto(url)
 const offer=async(quantity:string,price:string)=>{
   await seller.locator('#vendre summary').filter({hasText:'Ronce · Alliages'}).click()
   await form.getByLabel('Unités dans le lot').fill(quantity)
   await form.getByLabel('Prix du lot en crédits').fill(price)
   await form.getByText('Publier l’offre ferme').click()
   await expect(seller.getByText('Retirer cette offre').first()).toBeVisible()
 }
 await offer('2','6')
 await buyer.goto(url)
 await buyer.getByText('Ronce · Alliages · 2 disponibles',{exact:true}).click()
 await resale.getByLabel('Unités dans le lot').fill('1')
 await resale.getByLabel('Prix du lot en crédits').fill('4')
 await resale.getByText('Publier l’offre ferme').click()
 await expect(buyer.getByText('Retirer cette offre')).toBeVisible()
 await manager.goto(url)
 const first=manager.locator('.gx-lot').first()
 await expect(first).toContainText('6 C le lot')
 await manager.getByLabel('Afficher par').selectOption('total')
 await expect(first).toContainText('4 C le lot')
 await first.getByLabel('Compte payeur').selectOption('personnage')
 await expect(first.getByRole('button')).toBeDisabled()
 await manager.getByLabel('Afficher par').selectOption('moi')
 await expect(manager.locator('.gx-lot')).toHaveCount(0)
 console.log('Vente, tri, dépôt, solde, achat, cours, revente et retrait validés.')
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
