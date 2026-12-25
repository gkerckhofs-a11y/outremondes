import {chromium, expect} from '@playwright/test'
import {startCluster, closeTestPool, freePort} from '../tests/cluster'
import {landFixture} from '../tests/campagne-terrestre'
import {pool, one} from '../lib/db'
import {migrate} from '../lib/setup'
import {digest, token} from '../lib/auth'
import {mkdtemp, rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(), port=await freePort(),base='http://127.0.0.1:'+port,local=await mkdtemp(join(tmpdir(),'suppression-compte-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local,OUTRECIEL_V51_LEGAL:'0'})
const db=pool(),subject='Suppression de mon compte et de mes données'
let server:ReturnType<typeof spawn>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined
try {
  await migrate()
  const f=await landFixture()
  const raw=token(),staffRaw=token()
  const publicAccount=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('suppression@example.test','Compte public fictif','-','test',true) RETURNING id")
  await db.query("INSERT INTO sessions(digest,account,expires,elevated) VALUES($1,$2,now()+interval '1 day',true)",[digest(staffRaw),f.staff.id])
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES($1,$2,now()+interval '1 day')",[digest(raw),f.member.id])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<80;n++){if(await fetch(base+'/aide').catch(()=>null))break;await wait(250)}
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined})
  const guest=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  await guest.goto(base+'/')
  await guest.getByRole('link',{name:'Suppression de compte',exact:true}).click()
  await expect(guest.getByRole('heading',{name:/Demander la suppression du compte Outreciel/})).toBeVisible()
  await guest.getByLabel('Adresse de réponse').fill('suppression@example.test')
  await guest.getByLabel('Objet').selectOption(subject)
  await guest.getByLabel('Votre demande privée').fill('Demande fictive publique, uniquement recette.')
  await guest.getByRole('button',{name:'Envoyer ma demande'}).click()
  await expect.poll(async()=>Boolean(await one(db,'SELECT 1 FROM public_support WHERE email=$1 AND subject=$2',['suppression@example.test',subject]))).toBe(true)
  await guest.close()
  const player=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  await player.context().addCookies([{name:'om_session',value:raw,url:base}])
  await player.goto(base+'/compte')
  await player.getByRole('link',{name:'Demander la suppression de mon compte et de mes données'}).click()
  await player.getByLabel('Objet').selectOption(subject)
  await player.getByLabel('Votre demande',{exact:true}).fill('Demande fictive authentifiée, uniquement recette.')
  await player.getByRole('button',{name:'Envoyer à la régie'}).click()
  await expect.poll(async()=>Boolean(await one(db,'SELECT 1 FROM support WHERE account=$1 AND subject=$2',[f.member.id,subject]))).toBe(true)
  expect(await one(db,'SELECT id FROM accounts WHERE id=$1',[f.member.id])).toBeTruthy()
  expect(await one(db,'SELECT id FROM people WHERE id=$1',[f.member.person])).toBeTruthy()
  const receipt=player.url()
  expect(receipt).toContain('suivi=')
  await player.close()
  const staffPage=await browser.newPage({viewport:{width:1100,height:850}})
  await staffPage.context().addCookies([{name:'om_session',value:staffRaw,url:base}])
  for(const [id,account] of [
    [(await one(db,"SELECT c.id FROM account_erasure_cases c JOIN public_support s ON s.id=c.public_ticket WHERE s.email='suppression@example.test'"))!.id,publicAccount!.id],
    [(await one(db,'SELECT id FROM account_erasure_cases WHERE account=$1',[f.member.id]))!.id,f.member.id]
  ]){
    await staffPage.goto(base+'/regie/effacement?dossier='+id)
    await staffPage.getByLabel(/L’identité et l’intention du demandeur/).check()
    await staffPage.getByRole('button',{name:'Valider la demande'}).click()
    await staffPage.getByLabel(/Fermer l’accès du demandeur/).check()
    await staffPage.getByRole('button',{name:'Fermer les accès'}).click()
    await staffPage.getByLabel(/J’ai contrôlé les références indirectes/).check()
    await staffPage.getByLabel(/Les prestataires, copies résiduelles/).check()
    await staffPage.getByLabel(/Je confirme l’effacement définitif/).check()
    await staffPage.getByRole('button',{name:'Exécuter l’effacement contrôlé'}).click()
    await expect(staffPage.getByText('Compte supprimé ; preuve minimale du traitement conservée sans liaison au compte.')).toBeVisible({timeout:15000})
    expect(await one(db,'SELECT id FROM accounts WHERE id=$1',[account])).toBeUndefined()
  }
  await staffPage.close()
  const follow=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  await follow.goto(receipt)
  await expect(follow.getByText('État : traitée.',{exact:true})).toBeVisible()
  expect(await one(db,'SELECT id FROM people WHERE id=$1',[f.lord.person])).toBeTruthy()
  await follow.close()
  console.log('Demandes publique et authentifiée, vérification, fermeture, effacement physique et suivi après suppression : validés sur compte fictif.')
} finally {
  await browser?.close()
  server?.kill()
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{force:true,recursive:true})
}
