import {chromium,expect,type Page} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {landFixture} from '../tests/campagne-terrestre'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,OUTRECIEL_V51_EDITORIAL:'1'})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
const snapshots=process.env.OUTRECIEL_VISUAL_SNAPSHOTS
if(snapshots)await mkdir(snapshots,{recursive:true})
async function open(page:Page,path:string){
  const response=await page.goto(base+path,{waitUntil:'domcontentloaded'})
  expect(response?.status(),path).toBe(200)
  expect(new URL(page.url()).pathname,path).toBe(path)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth),path).toBeLessThanOrEqual(await page.evaluate(()=>document.documentElement.clientWidth))
}
const mediaPages=[
  {name:'portrait',path:'/bibliotheque/monde-4/p114',selector:'.book-media-portrait',action:'Agrandir'},
  {name:'paysage',path:'/bibliotheque/monde-5/p59',selector:'.book-media-landscape',action:'Voir dans l’Atlas'},
  {name:'fresque',path:'/bibliotheque/monde-9/p96',selector:'.book-media-fresco',action:'Agrandir'},
  {name:'famille',path:'/bibliotheque/monde-2/p31',selector:'.book-media-fresco',action:'Agrandir'},
  {name:'planche',path:'/bibliotheque/monde-2/p24',selector:'.book-media-plate',action:'Voir dans l’Armorial'},
  {name:'codex',path:'/bibliotheque/medecine',selector:'.book-media-fresco',action:'Agrandir'},
  {name:'corsaire',path:'/bibliotheque/confins/main',selector:'.book-media-portrait',action:'Agrandir'},
  {name:'vaisseau',path:'/bibliotheque/confins/main',selector:'.book-media-fresco',action:'Agrandir'},
]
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
      for(const sample of mediaPages){
        await open(page,sample.path)
        const figure=page.locator(sample.selector).first()
        await expect(figure).toBeVisible()
        const image=figure.locator('.book-media-link img')
        await image.scrollIntoViewIfNeeded()
        await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
        const size=await image.evaluate((img:HTMLImageElement)=>{
          const r=img.getBoundingClientRect()
          return {width:r.width,height:r.height,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,viewport:document.documentElement.clientWidth}
        })
        expect(size.width,sample.name).toBeLessThanOrEqual(size.viewport)
        // The entire composition remains visible, including the extreme portrait ratio.
        expect(Math.abs(size.width/size.height-size.naturalWidth/size.naturalHeight),sample.name).toBeLessThan(.025)
        if(sample.name==='portrait'||sample.name==='corsaire')expect(size.width).toBeLessThanOrEqual(width<=550?224:304)
        const link=figure.locator('a.book-media-link')
        await expect(link).toHaveAttribute('href',sample.name==='paysage'?'/atlas/meros':sample.name==='planche'?/armorial.*#maisons-ducales/:/\.webp$/)
        await expect(link.locator('.book-media-action')).toContainText(sample.action)
        await link.focus()
        await expect(link).toBeFocused()
        if(snapshots&&width===390){
          await figure.evaluate(el=>el.scrollIntoView({block:'center'}))
          await figure.screenshot({path:join(snapshots,sample.name+'.png')})
        }
        console.log(width,sample.name,Math.round(size.width)+' × '+Math.round(size.height))
      }
      for(const path of ['/bibliotheque/monde-4/p77','/bibliotheque/monde-6/p162','/bibliotheque/medecine']){
        await open(page,path)
        const heading=page.locator('.book-institution-heading').first()
        await expect(heading).toBeVisible()
        const links=heading.locator('.book-institution-links a')
        await expect(links).toHaveCount(2)
        for(const link of await links.all()){
          const box=await link.boundingBox()
          expect(box!.height).toBeGreaterThanOrEqual(44)
          expect(box!.x).toBeGreaterThanOrEqual(0)
          expect(box!.x+box!.width).toBeLessThanOrEqual(width+.5)
        }
        const crest=heading.locator('.book-institution-crest img')
        await crest.scrollIntoViewIfNeeded()
        await expect.poll(()=>crest.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
        if(snapshots&&width===390)await heading.screenshot({path:join(snapshots,path.endsWith('77')?'aube.png':path.endsWith('162')?'droit.png':'medecine.png')})
      }
      await open(page,'/bibliotheque/monde-2/p26')
      const house=page.locator('.book-banner')
      await expect(house).toBeVisible()
      const houseImage=house.locator('img')
      await houseImage.scrollIntoViewIfNeeded()
      await expect.poll(()=>houseImage.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
      expect((await houseImage.boundingBox())!.width).toBeLessThanOrEqual(75)
      await open(page,'/bibliotheque/mondes')
      await expect(page.locator('.world-volumes .volume-thumbnail').first()).toBeVisible()
      expect(await page.locator('.world-volumes .volume-title').first().evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
      await open(page,'/regles/regles-i')
      const cover=page.locator('main > .editorial-cover img')
      await cover.scrollIntoViewIfNeeded()
      await expect.poll(()=>cover.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
      const ratios=await cover.evaluate((img:HTMLImageElement)=>{const r=img.getBoundingClientRect();return [r.width/r.height,img.naturalWidth/img.naturalHeight]})
      expect(Math.abs(ratios[0]-ratios[1])).toBeLessThan(.025)
      // Public access: the emblem is visible, the membership note remains, and
      // the actual illustration continues to open without authentication.
      await page.context().clearCookies()
      await open(page,'/bibliotheque/monde-4/p77')
      await expect(page.locator('.book-institution-login')).toHaveText('Connexion requise pour ces liens')
      await open(page,'/bibliotheque/monde-9/p96')
      await page.locator('.book-media-link').first().click()
      expect(new URL(page.url()).pathname).toBe('/art/fresques/lot4-ballet-des-lames.webp')
      console.log(width+' px · contrôle des formats, cibles tactiles, catalogue, couvre-livre et lecture publique OK')
    }finally{await page.close()}
  }
}finally{await browser?.close();server?.kill();await closeTestPool(db);await pg.stop()}
