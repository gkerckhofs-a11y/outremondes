import {chromium,expect} from '@playwright/test'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {landFixture,amber} from '../tests/campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,one} from '../lib/db'
import {digest,token} from '../lib/auth'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port,local=await mkdtemp(join(tmpdir(),'nexus-actions-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local,OUTRECIEL_V51_LEGAL:'0'})
const db=pool()
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try{
 await migrate()
 const f=await landFixture(),raw=token(),external=token()
 await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day'),($3,$4,now()+interval '1 day')",[digest(raw),f.lord.id,digest(external),f.other.id])
 await db.query("UPDATE houses SET open=true WHERE id=$1",[amber])
 await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2)",[f.lord.id,amber])
 const applicant=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('recette@example.test','Recette','-','test',true) RETURNING id")
 const application=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[applicant!.id,amber])
 const msg=await one(db,"INSERT INTO political_messages(id,author,recipient,title,body) VALUES(gen_random_uuid(),$1,$2,'Missive de recette','Texte fictif') RETURNING id",[f.other.id,f.lord.id])
 await db.query("INSERT INTO notifications(account,body) VALUES($1,'Une nouvelle publication dans la Gazette')",[f.lord.id])
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
 for(let i=0;i<80;i++){if(await fetch(base+'/').catch(()=>null))break;await wait(250)}
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
 const player=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
 await player.context().addCookies([{name:'om_session',value:raw,url:base}])
 await player.goto(base+'/jeu')
 await expect(player.getByRole('link',{name:'Actions en attente · 2',exact:true})).toBeVisible()
 await expect(player.locator('#today-priorities')).toContainText('Missive de recette')
 await expect(player.locator('#today-priorities')).not.toContainText('Gazette')
 await player.getByRole('link',{name:'Actions en attente · 2',exact:true}).click()
 await expect(player.locator('#today-priorities').getByRole('link',{name:/Examiner une candidature/})).toHaveAttribute('href','/recrutement#demande-'+application!.id)
 await player.locator('#today-priorities').getByRole('link',{name:/Lire une missive/}).click()
 await player.locator('#missive-'+msg!.id).getByRole('button',{name:'Marquer comme lu'}).click()
 await expect(player.getByRole('link',{name:'Actions en attente · 1',exact:true})).toBeVisible()
 const api=await player.request.get(base+'/api/nexus/actions')
 expect(api.status()).toBe(200)
 expect(await api.json()).toEqual({total:1,mail:0,house:1,person:0,court:0})
 expect(api.headers()['cache-control']).toContain('no-store')
 // The global "tout lu" cannot clear the pending application.
 await player.goto(base+'/jeu/notifications?filtre=tout')
 await player.getByRole('button',{name:'Tout marquer comme lu'}).click()
 await expect(player.getByRole('link',{name:'Actions en attente · 1',exact:true})).toBeVisible()
 await player.goto(base+'/recrutement#demande-'+application!.id)
 await player.locator('#demande-'+application!.id).getByRole('button',{name:'Refuser'}).click()
 await expect(player.getByRole('link',{name:'Actions en attente · 0',exact:true})).toBeVisible()
 expect(await player.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
 const outsider=await browser.newPage()
 await outsider.context().addCookies([{name:'om_session',value:external,url:base}])
 expect((await (await outsider.request.get(base+'/api/nexus/actions')).json()).total).toBe(0)
 const visitor=await browser.newPage()
 const unauthorized=await visitor.request.get(base+'/api/nexus/actions')
 expect(unauthorized.status()).toBe(401)
 expect((await unauthorized.json()).total).toBe(0)
 console.log('Nexus mobile : actions distinctes des nouvelles, compteurs, lecture, traitement et API privée vérifiés.')
}finally{
 await browser?.close();server?.kill();await closeTestPool(db);await pg.stop();await rm(local,{recursive:true,force:true})
}
