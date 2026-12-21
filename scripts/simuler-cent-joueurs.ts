import {migrate} from '../lib/setup'
import assert from 'node:assert/strict'
import {getPerson,saveSheet} from '../lib/characters'
import {openSession} from '../lib/auth'
import {catalogue} from '../lib/catalogue'
import {startCluster,closeTestPool,freePort} from '../tests/cluster'
import {amber,opal,landFixture} from '../tests/campagne-terrestre'
import {pool,transaction,one} from '../lib/db'
import {application} from '../lib/recruit'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const pg=await startCluster(),port=await freePort(),base='http://127.0.0.1:'+port
const local=await mkdtemp(join(tmpdir(),'cent-'))
Object.assign(process.env,{CAMPAIGN_KIND:'test',APP_URL:base,DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:local})
const db=pool()
let server:ReturnType<typeof spawn>|undefined
try{
  await migrate()
  const {lord,other}=await landFixture()
  await db.query("UPDATE houses SET open=true WHERE id IN ($1,$2)",[amber,opal])
  await db.query("UPDATE launch_v54 SET mode='public'")
  await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2),($3,'recruter',$4)",[lord.id,amber,other.id,opal])
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'})
  for(let n=0;n<40;n++){
    if(await fetch(base+'/inscription').catch(()=>null))break
    await wait(250)
  }
  const players=Array.from({length:100},(_,i)=>i)
  const sessions:string[]=[]
  const guests:string[]=[]
  const reception=await one(db,`INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at,practical)
    VALUES(gen_random_uuid(),$1,'Mariage','Noces secrètes','Invitation',now()+interval '1 day','Salon confidentiel') RETURNING id`,[lord.id])
  async function wave(label:string,task:(i:number)=>Promise<void>){
    const times:number[]=[]
    const start=performance.now()
    const results=await Promise.allSettled(players.map(async i=>{
      const t=performance.now()
      await task(i)
      times.push(Math.round(performance.now()-t))
    }))
    times.sort((a,b)=>a-b)
    console.log(label,{ok:times.length,totalMs:Math.round(performance.now()-start),p50:times[49],p95:times[94]})
    const failure=results.find(r=>r.status==='rejected')
    if(failure) throw failure.reason
  }
  await wave('Activation',async i=>{
    const house=i%2?amber:opal
    const nom='Voyageur '+i
    const account=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES($1,$2,'-','test',true) RETURNING id,email",['joueur'+i+'@example.test',nom])
    const a={id:account!.id,elevated:false}
    const app=await one(db,"INSERT INTO applications(account,house) VALUES($1,$2) RETURNING id",[a.id,house])
    await transaction(t=>application(t,i%2?lord:other,{id:app!.id,choix:'accepter'}))
    const session=await transaction(t=>openSession(t,{...a,email:account!.email,resume:'/accueil'},false,'/atlas'))
    assert.equal(session.dest,'/personnage?etape=1')
    sessions[i]=session.raw
    if(i%4<2) guests.push(a.id)
    const job=catalogue.jobs[i%catalogue.jobs.length]
    const save=async(fields:Record<string,string>)=>{
      const p=await getPerson(db,a.id)
      await transaction(t=>saveSheet(t,a,{revision:String(p!.revision),...fields}))
    }
    await save({choix:'enregistrer',nom,origine:'Astréa',présentation:nom,histoire:'privée',ambition:'Voyager',métier:job.id,complément:job.options[0],rumeur1:'A',rumeur2:'B',rumeur3:'C',cercle1:'Régie',cercle2:'Maison',cercle3:'Régie'})
    await save({choix:'soumettre'})
    const p=await getPerson(db,a.id)
    assert.equal(p?.state,'actif')
    assert.equal(p?.sheet.nom,nom)
  })
  assert.equal(guests.length,50)
  for(const id of guests) await db.query("INSERT INTO social_guests(reception,guest) VALUES($1,$2)",[reception!.id,id])
  console.log('Métiers',catalogue.jobs.length)
  for(const [path,marker] of [['/jeu/politique?vue=saison','Calendrier impérial'],['/jeu','Nexus']]){
    await wave(path,async i=>{
      const res=await fetch(base+path,{headers:{cookie:'om_session='+sessions[i]},redirect:'manual',signal:AbortSignal.timeout(60000)})
      assert.equal(res.status,200,res.headers.get('location')||path)
      const html=await res.text()
      assert.ok(html.includes(marker),html.slice(0,100))
      if(path.includes('saison')) assert.equal(html.includes('Noces secrètes'),i%4<2)
      assert.ok(!html.includes('NEXT_HTTP_ERROR_FALLBACK'))
    })
  }
}finally{
  if(server && server.exitCode===null) await new Promise<void>(resolve=>{server!.once('exit',()=>resolve());server!.kill()})
  await closeTestPool(db)
  await pg.stop()
  await rm(local,{recursive:true,force:true})
}
