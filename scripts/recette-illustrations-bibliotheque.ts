import {chromium,expect,type Page} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {landFixture} from '../tests/campagne-terrestre'
import {pool} from '../lib/db'
import {books} from '../lib/catalogue'
import {bookIllustrationPlan,illustrationAsset,illustrationAssetKey} from '../lib/book-illustration-plan'
import {bookInstitutions} from '../lib/book-institutions'
import originalLot4 from '../data/iconographie-originale-lot4.json'
import {volumeArt} from '../lib/editorial-art'
import {illustrationFor,illustrationForBookHeading} from '../lib/world-book-art'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,OUTRECIEL_V51_EDITORIAL:'1'})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
async function open(page:Page,path:string){
  const r=await page.goto(base+path,{waitUntil:'domcontentloaded'})
  expect(r?.status(),path).toBe(200)
  expect(new URL(page.url()).pathname,path).toBe(path)
}
try{
  await migrate()
  const {lord}=await landFixture(),raw=token()
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),lord.id])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){if(await fetch(base+'/connexion').catch(()=>null))break;await wait(250)}
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  const list=await books()
  for(const width of [390,1366]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390})
    try{
      await page.context().addCookies([{name:'om_session',value:raw,url:base}])
      let count=0,suppressedCovers=0,worldCount=0
      for(const book of list){
        const path=(book.category==='monde'?'/bibliotheque/':'/regles/')+book.slug
        await open(page,path)
        const plan=bookIllustrationPlan(book,0,book.body.length)
        const figures=page.locator('article.book figure.world-fresco > a')
        await expect(figures).toHaveCount(plan.size)
        const hrefs=await figures.evaluateAll(nodes=>nodes.map(el=>el.getAttribute('href')!))
        const expected=[...plan.values()].map(({scene})=>scene.planet?'/atlas/'+scene.planet:illustrationAsset(scene))
        expect(hrefs.map(illustrationAssetKey).sort(),path).toEqual(expected.sort())
        expect(new Set(hrefs.map(illustrationAssetKey)).size,path).toBe(hrefs.length)
        // A correct destination alone is not sufficient: the image actually
        // assigned to the link and its responsive candidates must be the same scene.
        const rendered=await figures.evaluateAll(nodes=>nodes.map(el=>{
          const image=el.querySelector('img')!
          return {href:el.getAttribute('href')!,src:image.getAttribute('src')!,srcset:image.getAttribute('srcset')??''}
        }))
        const byHref=new Map([...plan.values()].map(({scene})=>[scene.planet?'/atlas/'+scene.planet:illustrationAsset(scene),scene]))
        for(const item of rendered){
          const scene=byHref.get(item.href)!
          expect(scene,item.href).toBeTruthy()
          const root='/art/fresques/'+scene.file
          const source=scene.readingSrc??scene.src??root+(scene.width>960?'-lecture.webp':'.webp')
          expect(item.src,path+' · '+item.href).toBe(source)
          const variants=scene.src?'':[
            ...(scene.width>360?[root+'-vignette.webp 360w']:[]),
            ...(scene.width>960?[root+'-lecture.webp 800w']:[]),
            root+'.webp '+scene.width+'w',
          ].join(', ')
          expect(item.srcset,path+' · '+item.href).toBe(variants)
        }
        const cover=volumeArt[book.slug]
        const coverRepeated=Boolean(cover&&plan.has(illustrationAssetKey(cover.src)))
        await expect(page.locator('main > figure.editorial-cover')).toHaveCount(cover&&!coverRepeated?1:0)
        if(cover&&!coverRepeated)await expect(page.locator('main > figure.editorial-cover img')).toHaveAttribute('src',cover.src)
        if(coverRepeated)suppressedCovers++
        count+=hrefs.length
        if(book.category==='monde')worldCount+=hrefs.length
        const heraldry=bookInstitutions[book.slug as keyof typeof bookInstitutions]
        await expect(page.locator('article.book .book-institution-heading')).toHaveCount(heraldry?Object.keys(heraldry).length:0)
        // Sample actual image loading without downloading all the full-size frescos.
        if(hrefs.length){
          const image=figures.first().locator('img')
          await image.scrollIntoViewIfNeeded()
          await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
        }
      }
      // Test a chapter whose illustration was suppressed in the complete book,
      // and the original historical chapter which kept it.
      for(const name of ['II. Les siècles de l’Imperium','Le Congrès de Solance — An 0']){
        const book=list.find(b=>b.slug==='monde-1')!
        const index=book.body.findIndex(([k,t])=>k==='h'&&t===name)
        await open(page,'/bibliotheque/monde-1/p'+index)
        const scene=illustrationFor(book.slug+'/'+name)!
        const figure=page.locator('figure.world-fresco > a')
        await expect(figure).toHaveCount(1)
        await expect(figure).toHaveAttribute('href',illustrationAsset(scene))
        const image=figure.locator('img')
        await image.scrollIntoViewIfNeeded()
        await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
      }
      // Check the context-dependent portraits in isolated chapters, and the repaired Aube scene.
      for(const book of list.filter(b=>b.slug==='monde-2'||b.slug==='monde-4')){
        for(const [index,[kind,heading]] of book.body.entries()){
          if(kind!=='h'||!['Lignages et unions remarquables','V. L’Ordre de l’Aube','L’Aube éternelle','La Dernière Parole','L’Étoile des Profondeurs','L’Orée des mondes'].includes(heading))continue
          await open(page,'/bibliotheque/'+book.slug+'/p'+index)
          const scene=illustrationForBookHeading(book,index)!
          const figure=page.locator('figure.world-fresco > a')
          await expect(figure).toHaveCount(1)
          await expect(figure).toHaveAttribute('href',illustrationAsset(scene))
          const photo=figure.locator('img')
          await photo.scrollIntoViewIfNeeded()
          await expect.poll(()=>photo.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
        }
      }
      // Check every new painting in the isolated chapter and load its responsive source.
      for(const scene of originalLot4){
        const book=list.find(b=>b.slug===scene.book)!
        const index=book.body.findIndex(([k,t])=>k==='h'&&t===scene.heading)
        await open(page,'/bibliotheque/'+scene.book+'/p'+index)
        const figure=page.locator('figure.world-fresco > a')
        await expect(figure).toHaveCount(1)
        await expect(figure).toHaveAttribute('href','/art/fresques/'+scene.file+'.webp')
        const photo=figure.locator('img')
        await photo.scrollIntoViewIfNeeded()
        await expect.poll(()=>photo.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true)
        await expect(photo).toHaveAttribute('alt',scene.alt)
      }
      console.log(width+' px · '+list.length+' livres/guides, '+worldCount+' scènes du Monde, '+count+' scènes au total, '+suppressedCovers+' couvertures redondantes masquées ; aucun doublon.')
    }finally{await page.close()}
  }
}finally{await browser?.close();server?.kill();await closeTestPool(db);await pg.stop()}
