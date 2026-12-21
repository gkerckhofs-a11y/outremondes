import {chromium,expect,type Page} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {landFixture} from '../tests/campagne-terrestre'
import {pool} from '../lib/db'
import {books} from '../lib/catalogue'
import {bookInstitutions} from '../lib/book-institutions'
import {shieldFile,armorialGroups} from '../ui/institution-arms'
import {armsRegister} from '../lib/figures'
import {institutionPath} from '../lib/institution-life'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
async function verify(page:Page,path:string,id:string,anchor:string,title:string){
  const response=await page.goto(base+path,{waitUntil:'domcontentloaded'})
  expect(response?.status(),path).toBe(200)
  expect(new URL(page.url()).pathname,path).toBe(path.split('#')[0])
  const header=page.locator('.book-institution-heading[data-institution="'+id+'"]')
  await expect(header).toHaveCount(1)
  await expect(header.getByRole('heading',{name:title,exact:true})).toHaveAttribute('id',anchor)
  const crest=header.locator('img.institution-crest')
  await expect(crest).toHaveAttribute('src',shieldFile(id,true))
  await crest.scrollIntoViewIfNeeded()
  await expect.poll(()=>crest.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth===180)).toBe(true)
  await expect(header.locator('a[href="'+shieldFile(id)+'"]')).toHaveCount(1)
  await expect(header.locator('a[href="'+institutionPath(id)+'"]')).toHaveCount(1)
  await expect(header.locator('a[href="'+armsRegister+'#ecu-'+id+'"]')).toHaveCount(1)
  expect(await header.evaluate(el=>el.scrollWidth<=el.clientWidth+1),path).toBe(true)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),path).toBe(true)
}
try{
  await migrate()
  const {lord}=await landFixture()
  const raw=token()
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),lord.id])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){if(await fetch(base+'/connexion').catch(()=>null))break;await wait(250)}
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  const list=await books()
  for(const width of [390,1366]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390})
    try{
      let count=0
      for(const [slug,headings] of Object.entries(bookInstitutions)){
        const book=list.find(b=>b.slug===slug)!
        const prefix=(book.category==='guide'?'/regles/':'/bibliotheque/')+slug
        for(const [heading,id] of Object.entries(headings)){
          const index=book.body.findIndex(([kind,text])=>kind==='h'&&text===heading)
          await verify(page,prefix+'/p'+index,id,'p'+index,heading)
          count++
        }
        await page.goto(base+prefix)
        await expect(page.locator('.book-institution-heading')).toHaveCount(Object.keys(headings).length)
      }
      await verify(page,'/bibliotheque/medecine','medecine','serment','Le serment du Collège')
      count++
      // Login-gated institutional pages keep their existing access policy.
      const anonymous=await page.request.get(base+armsRegister,{maxRedirects:0})
      expect(anonymous.headers().location).toContain('/connexion')
      await page.context().addCookies([{name:'om_session',value:raw,url:base}])
      await page.goto(base+armsRegister)
      await expect(page.locator('#institutions .institution-crest')).toHaveCount(22)
      for(const id of armorialGroups.flatMap(([,ids])=>[...ids])){
        await expect(page.locator('#ecu-'+id+' img')).toHaveAttribute('src',shieldFile(id,true))
        const r=await page.request.get(base+institutionPath(id),{maxRedirects:0})
        expect(r.status(),institutionPath(id)).toBe(200)
      }
      await verify(page,'/bibliotheque/monde-7/p38','commerce','p38','III. La Guilde du Commerce')
      await expect(page.locator('.book-institution-login')).toHaveCount(0)
      console.log(width+' px · '+count+' emplacements, 22 fiches et Armorial validés.')
    }finally{await page.close()}
  }
}finally{await browser?.close();server?.kill();await closeTestPool(db);await pg.stop()}
