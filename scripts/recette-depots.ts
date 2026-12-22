import { chromium,expect } from '@playwright/test'
import { startCluster,closeTestPool,freePort } from '../tests/cluster'
import { landFixture,amber,a0,publishStep } from '../tests/campagne-terrestre'
import { pool } from '../lib/db'
import { houseAccount,personalAccount,post } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { digest,token } from '../lib/auth'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file'})
const db=pool(),home='/jeu/ma-maison?onglet=intendance'
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await migrate()
  const {lord,staff,member,officer}=await landFixture()
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'conseiller',$2)",[officer.id,amber])
  await publishStep(staff,1,'ouvrir')
  await post(db,{id:'recette/depot',cycle:1,kind:'essai',label:'Approvisionnement',detail:{}},[
    {asset:'A',from:'source:essai',to:houseAccount(amber),fief:a0,units:10},
    {asset:'A',from:'source:essai',to:personalAccount(member.person),fief:a0,units:2},
  ])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){if(await fetch(base+'/connexion').catch(()=>null))break;await wait(250)}
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  for(const person of [lord,officer,member]){
    const raw=token()
    await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),person.id])
    const page=await browser.newPage()
    await page.context().addCookies([{name:'om_session',value:raw,url:base}])
    for(const width of person===lord?[320,390,768,1440]:[390]){
      await page.setViewportSize({width,height:900})
      for(const path of [home,'/jeu/intendance',home+'&salon=tresorerie','/jeu/convois',home+'&salon=journal']){
        const r=await page.goto(base+path)
        expect(r?.status(),path).toBe(200)
        expect(new URL(page.url()).pathname).toBe(path.split('?')[0])
        await page.evaluate(()=>document.fonts.ready)
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),path+' '+width).toBeLessThanOrEqual(1)
        if(person===member){
          await expect(page.locator('.im-board,.im-totals,.im-gauges')).toHaveCount(0)
          continue
        }
        if(path===home){
          await expect(page.locator('.im-board dt')).toHaveCount(4)
          await expect(page.locator('.im-alerts')).toContainText('2 unités menacées')
          await expect.poll(()=>page.locator('.im-totals img').evaluateAll(nodes=>nodes.every(el=>(el as HTMLImageElement).naturalWidth>0))).toBe(true)
          if(process.env.OUTRECIEL_CAPTURES)await page.locator('.im-board').screenshot({path:process.env.OUTRECIEL_CAPTURES+'/tableau-'+width+'.png'})
        }
        if(path==='/jeu/intendance'){
          const card=page.locator('#depot-'+a0)
          await expect(card.getByRole('meter')).toHaveCount(3)
          await expect(card.getByRole('meter',{name:/Alliages/})).toHaveAttribute('aria-valuenow','18')
          await expect(card).toContainText('2 autres stocks')
          if(person===officer)await expect(card.locator('form')).toHaveCount(0)
          if(process.env.OUTRECIEL_CAPTURES)await card.screenshot({path:process.env.OUTRECIEL_CAPTURES+'/depot-'+width+'.png'})
        }
      }
      console.log(width,person===lord?'lord':person===officer?'conseiller':'membre','OK')
    }
    await page.close()
  }
}finally{await browser?.close();server?.kill();await closeTestPool(db);await pg.stop()}
