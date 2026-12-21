import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {closeTestPool,startCluster} from './cluster'
import {amber,opal,landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {one,pool,transaction} from '../lib/db'
import {apply,application,availability,proposeSeat} from '../lib/recruit'
import {getPerson,saveSheet} from '../lib/characters'
import {catalogue} from '../lib/catalogue'
import {deliverRecruitment,scheduleRecruitment} from '../lib/recruitment-mail'
import {Recruiting} from '../ui/workspace'
import {renderToReadableStream} from 'react-dom/server'

test('Brouillon privé, mandats cumulés, refus, offre consentie, relances et activation',async()=>{
  const pg=await startCluster(),dir=await mkdtemp(join(tmpdir(),'premiers-pas-'))
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url,MAIL_MODE:'file',OUTREMONDES_LOCAL_DIR:dir})
  const db=pool(),box=join(dir,'courrier')
  const mail=async()=>Promise.all((await readdir(box)).map(async f=>JSON.parse(await readFile(join(box,f),'utf8'))))
  try{
    await migrate()
    const {lord,other}=await landFixture()
    await db.query("UPDATE houses SET open=true,listed=true WHERE id IN ($1,$2)",[amber,opal])
    await db.query("UPDATE launch_v54 SET mode='public'")
    await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'recruter',$2),($1,'administration-maison',$2),($3,'administration-maison',$4)",[lord.id,amber,other.id,opal])
    const user=await one(db,"INSERT INTO accounts(email,alias,hash,terms,verified) VALUES('nouveau@example.test','Pilote','-','test',true) RETURNING id")
    const a={id:user!.id,elevated:false},job=catalogue.jobs[0]
    const profile={nom:'Sélène Test',origine:'Ronce',présentation:'Présentation visible',histoire:'Secret absolu',ambition:'Privée',métier:job.id,complément:job.options[0],rumeur1:'A',rumeur2:'B',rumeur3:'C',cercle1:'Régie',cercle2:'Maison',cercle3:'Régie'}
    await transaction(t=>saveSheet(t,a,{...profile,revision:'1',choix:'autosave'}))
    assert.ok(!await getPerson(db,a.id))
    await db.query("UPDATE launch_v54 SET mode='legacy'")
    await assert.rejects(transaction(t=>saveSheet(t,a,{revision:'2',choix:'soumettre'})),{code:'place'})
    await db.query("UPDATE launch_v54 SET mode='public'")
    const html=async()=>new Response(await renderToReadableStream(await Recruiting({a:other}))).text()
    assert.doesNotMatch(await html(),/Sélène Test/)
    const offer=()=>transaction(t=>proposeSeat(t,other,{maison:opal,compte:a.id}))
    await assert.rejects(offer())
    await transaction(t=>availability(t,a,{choix:'oui'}))
    const page=await html()
    assert.match(page,/Sélène Test/)
    assert.doesNotMatch(page,/Secret absolu|nouveau@example.test/)
    await transaction(t=>apply(t,a,{maison:amber}))
    await assert.rejects(transaction(t=>apply(t,a,{maison:amber})))
    await Promise.all([deliverRecruitment(),deliverRecruitment()])
    assert.equal((await mail()).length,1)
    await db.query("UPDATE migrations SET applied_at=now()-interval '10 days' WHERE name='183-premiers-pas.sql'")
    const x=await one(db,"UPDATE applications SET created_at=now()-interval '49 hours' WHERE account=$1 RETURNING id",[a.id])
    await transaction(scheduleRecruitment)
    await transaction(scheduleRecruitment)
    await deliverRecruitment()
    assert.equal((await mail()).length,2)
    await transaction(t=>application(t,lord,{id:x!.id,choix:'refusée'}))
    await offer()
    await assert.rejects(offer())
    await deliverRecruitment()
    assert.equal((await mail()).length,4)
    const y=await one(db,'SELECT id FROM applications WHERE recruiter_offer')
    await assert.rejects(transaction(t=>application(t,other,{id:y!.id,choix:'accepter'})))
    await transaction(t=>application(t,a,{id:y!.id,choix:'confirmer'}))
    await transaction(t=>application(t,a,{id:y!.id,choix:'confirmer'}))
    await deliverRecruitment()
    assert.equal((await mail()).length,5)
    assert.equal((await getPerson(db,a.id))?.sheet.histoire,profile.histoire)
    assert.ok(!await one(db,'SELECT FROM player_drafts WHERE account=$1',[a.id]))
    await db.query("UPDATE seats SET confirmed_at=now()-interval '73 hours' WHERE account=$1",[a.id])
    await transaction(scheduleRecruitment)
    await transaction(scheduleRecruitment)
    await deliverRecruitment()
    const all=await mail()
    assert.equal(all.length,6)
    assert.equal(all.filter(m=>m.to==='nouveau@example.test').length,4)
    assert.doesNotMatch(JSON.stringify(all),/Secret absolu/)
    await transaction(t=>saveSheet(t,a,{revision:'3',choix:'soumettre'}))
    assert.equal((await getPerson(db,a.id))?.state,'actif')
  }finally{await closeTestPool(db);await pg.stop();await rm(dir,{recursive:true,force:true})}
})
