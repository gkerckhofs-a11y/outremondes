// Exporte des écrans réels de l'application web mobile, jamais des données
// de production. Les captures Android natives restent à effectuer après signature.
import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,landFixture} from '../tests/campagne-terrestre'
import {pool} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest,token} from '../lib/auth'
import {mkdtemp,rm,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'play-store-')),out=join(process.cwd(),'android/store-assets')
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
  await mkdir(out,{recursive:true})
  await migrate()
  const f=await landFixture(),raw=token()
  await db.query("UPDATE houses SET open=true,listed=true")
  await db.query("UPDATE launch_v54 SET mode='fondateurs'")
  await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','oui-oui')")
  await db.query("UPDATE people SET published=true WHERE id=$1",[f.lord.person])
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),f.lord.id])
  await db.query("INSERT INTO political_messages(id,author,forum,title,body) VALUES($1,$2,$3,'Une expédition vers les Verrières','Préparons ensemble la prochaine mission de notre Maison.')",[randomUUID(),f.member.id,amber])
  await db.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,'Invitation au bal des étoiles','La Maison d’Opale serait honorée de vous accueillir à sa prochaine réception.')",[randomUUID(),f.other.id,f.lord.id])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<80;n++){if(await fetch(base+'/').catch(()=>null))break;await wait(250)}
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})
  await page.context().addCookies([{name:'om_session',value:raw,url:base}])
  for(const [path,name,anchor] of [
    ['/jeu','01-nexus','.mobile-greeting'],
    ['/jeu/politique?vue=conseil','02-conseil','main'],
    ['/jeu/correspondances?onglet=recues','03-missives','.missive-preview'],
  ]){
    const res=await page.goto(base+path)
    expect(res?.ok()).toBe(true)
    expect(new URL(page.url()).pathname).toBe(path.split('?')[0])
    await expect(page.locator(anchor).first()).toBeVisible()
    await page.evaluate(async()=>{
      // Responsive layouts can contain hidden lazy-loaded images which never
      // start downloading. Only wait for actually visible images, with a bound.
      await Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,3000))])
      const visible=[...document.images].filter(i=>{
        const r=i.getBoundingClientRect()
        return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight
      })
      await Promise.race([Promise.all(visible.map(i=>i.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,4000))])
    })
    await page.screenshot({path:join(out,name+'.png'),animations:'disabled',timeout:15000})
    console.log('Capture réelle de la recette : '+name)
  }
}finally{
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{force:true,recursive:true})
}
