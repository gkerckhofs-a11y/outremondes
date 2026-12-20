import {news} from '../lib/nexus-inbox'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {closeTestPool,startCluster} from './cluster'
import {amber,opal,a0,landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool} from '../lib/db'
import {dailyAgenda} from '../lib/daily-agenda'
import {researchAffairs,diplomaticNews} from '../lib/nexus-return'

test('Nexus · cloisonnement des recherches, rencontres et serments',async()=>{
  const pg=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
  const db=pool()
  try{
    await migrate()
    const {lord,other,member}=await landFixture()
    const since=new Date(Date.now()-60000)
    const {rows:[oath]}=await db.query(`INSERT INTO political_texts
      (id,kind,author,title,body,first_house,second_house,state,fingerprint,oath_action,sponsor_house)
      VALUES(gen_random_uuid(),'serment',$1,'Acte réservé','Texte',$2,$3,'débat',repeat('a',64),'demander',$2) RETURNING id`,[lord.id,amber,opal])
    assert.equal((await diplomaticNews(db,lord.id,since)).length,1)
    assert.deepEqual(await diplomaticNews(db,other.id,since),[])
    await db.query("UPDATE political_texts SET dispatched_at=now() WHERE id=$1",[oath.id])
    assert.ok((await diplomaticNews(db,other.id,since))[0].href.endsWith(oath.id))

    const {rows:[event]}=await db.query(`INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at)
      VALUES(gen_random_uuid(),$1,'bal','Bal privé','Invitation',now()+interval '1 day') RETURNING id`,[lord.id])
    await db.query(`INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope)
      VALUES($1,'publié','maison','directe',now()+interval '2 days',$2)`,[event.id,amber])
    await db.query("INSERT INTO events(action,target) VALUES('rencontre.publier',$1)",[event.id])
    const meeting=async(id=member.id,h=amber)=>(await dailyAgenda(db,id,h,true)).agenda.find(i=>i.key===event.id)
    assert.ok((await meeting())?.houseUpdate)
    assert.equal(await meeting(other.id,opal),undefined)
    await db.query("INSERT INTO rp_event_editions_v51(event,edition,state,content) VALUES($1,1,'published','{}')",[event.id])
    assert.equal(await meeting(),undefined)
    await db.query("INSERT INTO rp_adult_attestations_v51(account,version) VALUES($1,'test')",[member.id])
    assert.ok(await meeting())
    await db.query("UPDATE gn_events SET audience='cartons' WHERE event=$1",[event.id])
    assert.equal(await meeting(),undefined)
    await db.query("INSERT INTO social_guests(reception,guest) VALUES($1,$2)",[event.id,member.id])
    assert.ok(await meeting())
    assert.equal((await meeting())?.houseUpdate,undefined)
    await db.query("INSERT INTO gn_messages(id,event,author,kind,body) VALUES(gen_random_uuid(),$1,$2,'programme','Confidentiel')",[event.id,lord.id])
    const inbox=async()=> (await news(db,member.id)).threads.some(x=>x.topic==='rencontre/'+event.id)
    assert.equal(await inbox(),false)
    await db.query("UPDATE social_guests SET reply='accepté' WHERE reception=$1",[event.id])
    assert.equal(await inbox(),true)
    await db.query("UPDATE social_receptions SET cancelled=true WHERE id=$1",[event.id])
    assert.equal(await meeting(),undefined)

    assert.equal(await inbox(),false)
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    const {rows:[lab]}=await db.query(`INSERT INTO pro_facilities(id,cycle,fief,house,master,skill,owner,name,kind)
      VALUES(gen_random_uuid(),1,$1,$2,$3,'RECHERCHE','essai','Atelier','laboratoire') RETURNING id`,[a0,amber,lord.person])
    const {rows:[model]}=await db.query(`INSERT INTO pro_science_models(id,title,kind,brief,finding,source,registrar)
      VALUES(gen_random_uuid(),'Fragments','relevé de vestige','Notice','Secret','Essai',$1) RETURNING id`,[lord.id])
    const {rows:[project]}=await db.query(`INSERT INTO pro_research(id,model,facility,researcher,patron,cycle)
      VALUES(gen_random_uuid(),$1,$2,$3,$4,1) RETURNING id`,[model.id,lab.id,lord.person,other.person])
    await db.query("INSERT INTO events(action,target,reason) VALUES('nexus.recherche',$1,'Travail en cours')",[project.id])
    const researchNews=async(id:string)=>(await news(db,id)).threads.some(t=>t.topic==='recherche/'+project.id)
    assert.equal(await researchNews(member.id),false)
    assert.equal(await researchNews(other.id),true)
    assert.deepEqual(await researchAffairs(db,member.id),[])
    assert.ok((await researchAffairs(db,lord.id))[0].href.endsWith('#recherche-'+project.id))
    assert.match((await researchAffairs(db,other.id))[0].label,/Examiner la proposition/)
    await db.query("UPDATE pro_research SET state='annulée' WHERE id=$1",[project.id])
    assert.deepEqual(await researchAffairs(db,lord.id),[])
  }finally{await closeTestPool(db);await pg.stop()}
})
