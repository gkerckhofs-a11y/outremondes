import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {pool} from '../lib/db'
import {migrate,seed} from '../lib/setup'
import {mkdtemp,rm} from 'node:fs/promises'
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
  await migrate();await seed()
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){
    if(await fetch(base+'/inscription').catch(()=>null))break
    await wait(250)
  }
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE})
  for(const width of [320,390,1440]){
    const page=await browser.newPage({viewport:{width,height:850}})
    for(const path of ['/connexion','/inscription','/nouveau-mot-de-passe?jeton=essai']){
      await page.goto(base+path)
      const input=page.locator('input[name=password]')
      const sample=randomUUID()
      await expect(input).toHaveAttribute('type','password')
      await input.fill(sample)
      const button=(action:string)=>page.getByRole('button',{name:action+' le mot de passe'})
      await button('Afficher').click()
      await expect(input).toHaveAttribute('type','text')
      await expect(input).toHaveValue(sample)
      await expect(input).toHaveAttribute('autocomplete',path==='/connexion'?'current-password':'new-password')
      await button('Masquer').press('Enter')
      await expect(input).toHaveAttribute('type','password')
      await expect(input).toHaveValue(sample)
      await expect(page).toHaveURL(base+path)
      const box=await button('Afficher').boundingBox()
      expect(box!.x+box!.width).toBeLessThanOrEqual(width)
      console.log(width,path,'OK')
    }
    await page.close()
  }
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
