import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {landFixture} from '../tests/campagne-terrestre'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {wikiSections} from '../lib/wiki'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,OUTRECIEL_V51_EDITORIAL:'1'})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
const principal=['/bibliotheque/mondes','/regles','/regles/metiers','/regles/competences','/bibliotheque/wiki','/bibliotheque/armorial','/bibliotheque/lignages','/regles/regles-i','/jeu/vie-imperiale']
try{
  await migrate()
  const {lord}=await landFixture(),raw=token()
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),lord.id])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){if(await fetch(base+'/connexion').catch(()=>null))break;await wait(250)}
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  for(const width of [320,390,768,1366]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<=768})
    try{
      await page.context().addCookies([{name:'om_session',value:raw,url:base}])
      const paths=[...principal,...([390,1366].includes(width)?wikiSections.map(s=>s.href):[])]
      let count=0
      for(const path of paths){
        const response=await page.goto(base+path,{waitUntil:'domcontentloaded'})
        expect(response?.status(),path).toBe(200)
        expect(new URL(page.url()).pathname,path).toBe(path)
        const image=page.locator('main > .editorial-cover img')
        await expect(image,path).toHaveCount(1)
        await image.scrollIntoViewIfNeeded()
        await expect.poll(()=>image.evaluate((i:HTMLImageElement)=>i.complete&&i.naturalWidth>0)).toBe(true)
        const s=await image.evaluate((i:HTMLImageElement)=>{const r=i.getBoundingClientRect();return {width:r.width,height:r.height,nw:i.naturalWidth,nh:i.naturalHeight,fit:getComputedStyle(i).objectFit,left:r.left,right:r.right}})
        expect(s.fit,path).toBe('contain')
        expect(Math.abs(s.width/s.height-s.nw/s.nh),path).toBeLessThan(.035)
        expect(s.left,path).toBeGreaterThanOrEqual(0)
        expect(s.right,path).toBeLessThanOrEqual(width+.5)
        expect(s.height,path).toBeLessThanOrEqual(width<=550?192:304)
        if(path==='/bibliotheque/mondes'){
          await expect(image).toHaveAttribute('src','/art/v53/bibliotheque/livres-du-monde.webp')
          console.log(width+' px — nouveau chapeau du Monde : '+Math.round(s.width)+' × '+Math.round(s.height))
        }
        count++
      }
      console.log(width+' px · '+count+' chapeaux contrôlés intégralement, aucun recadrage.')
    }finally{await page.close()}
  }
}finally{await browser?.close();server?.kill();await closeTestPool(db);await pg.stop()}
