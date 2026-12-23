import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {amber,landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,transaction,one,rows,type Actor} from '../lib/db'
import {socialAction} from '../lib/social'
import {rumorAction} from '../lib/rumors'
import {reportContext,moderateReport,publicationBlocked,safetyAction} from '../lib/content-safety'
import {publicWorksFor} from '../lib/community'
import {board} from '../lib/house-board'

test('Signalement contextualisé, blocage pseudonyme sans révélation, lecture et pouvoirs de modération',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const f=await landFixture(), author=f.lord, viewer=f.member, stranger=f.other
  await db.query("INSERT INTO mandates(account,role) VALUES($1,'support'),($1,'modération')",[f.staff.id])
  const rumor=randomUUID(),otherRumor=randomUUID()
  await db.query("INSERT INTO rumor_signatures(person,pseudonym) VALUES($1,'Rose secrète')",[author.person])
  await db.query("INSERT INTO rumor_pages(id,person,body,state) VALUES($1,$2,'Feuillet publié','publié'),($3,$2,'Feuillet privé','soumis')",[rumor,author.person,otherRumor])
  const block=(a:Actor,id:string,operation='bloquer')=>transaction(t=>rumorAction(t,a,{operation,id}))
  await assert.rejects(block(viewer,otherRumor))
  await assert.rejects(block(author,rumor))
  await block(viewer,rumor)
  const hidden=await one(db,'SELECT id,signature FROM rumor_blocks WHERE owner=$1',[viewer.id])
  assert.ok(hidden&&hidden.id!==author.person)
  await block(stranger,hidden!.id,'débloquer')
  assert.ok(await one(db,'SELECT 1 FROM rumor_blocks WHERE owner=$1',[viewer.id]))
  assert.equal(await one(db,'SELECT 1 FROM social_blocks WHERE owner=$1 AND contact=$2',[viewer.id,author.id]),undefined)
  await block(viewer,hidden!.id,'débloquer')
  assert.equal(await one(db,'SELECT 1 FROM rumor_blocks WHERE owner=$1',[viewer.id]),undefined)

  const work=randomUUID(),second=randomUUID(),draft=randomUUID()
  for(const [id,owner,state] of [[work,author.id,'publié'],[second,stranger.id,'publié'],[draft,author.id,'soumis']]){
   await db.query("INSERT INTO works(id,category,public_version) VALUES($1,'Gazette',$2)",[id,state==='publié'?1:null])
   await db.query("INSERT INTO editions(work,version,author,title,body,sources,state,published_at) VALUES($1,1,$2,'Essai','Fictif','Source',$3,now())",[id,owner,state])
  }
  const action=(a:Actor,operation:string,id:string)=>transaction(t=>socialAction(t,a,{operation,id}))
  await assert.rejects(action(viewer,'bloquer-article',draft))
  await assert.rejects(action(author,'bloquer-article',work))
  await action(viewer,'bloquer-article',work)
  assert.ok(await publicationBlocked(db,viewer.id,work))
  assert.equal(await publicationBlocked(db,stranger.id,work),undefined)
  const visible=await rows(db,publicWorksFor(1)+' AND w.id=ANY($2::uuid[])',[viewer.id,[work,second]])
  assert.deepEqual(visible.map(w=>w.id),[second])
  const b=await one(db,'SELECT id FROM content_author_blocks WHERE owner=$1',[viewer.id])
  await action(stranger,'débloquer-publication',b!.id)
  assert.ok(await publicationBlocked(db,viewer.id,work))
  await action(viewer,'débloquer-publication',b!.id)
  assert.equal(await publicationBlocked(db,viewer.id,work),undefined)
  const ticket=await one(db,"INSERT INTO support(account,subject,message) VALUES($1,'Signalement',$2) RETURNING id",[viewer.id,reportContext('/bibliotheque/articles/'+work)+'Motif fictif.'])
  assert.equal(reportContext('https://evil.invalid'),'')
  const moderate=(a:Actor,id:string)=>transaction(t=>moderateReport(t,a,{id,source:'privé',confirmer:'oui',motif:'Recette'}))
  await assert.rejects(moderate(viewer,ticket!.id))
  await moderate(f.staff,ticket!.id)
  assert.equal((await one(db,'SELECT hidden FROM works WHERE id=$1',[work]))?.hidden,true)
  assert.equal((await one(db,'SELECT hidden FROM works WHERE id=$1',[second]))?.hidden,false)

  const proposal=await one(db,"INSERT INTO house_board(house,author,kind,content,domain) VALUES($1,$2,'proposition','Projet fictif','general') RETURNING id",[amber,author.person])
  await assert.rejects(action(stranger,'bloquer-registre',proposal!.id))
  await action(viewer,'bloquer-registre',proposal!.id)
  assert.equal((await board(db,viewer,amber)).entries.find(e=>e.id===proposal!.id)?.masked,true)
  assert.equal((await board(db,f.officer,amber)).entries.find(e=>e.id===proposal!.id)?.masked,false)
  const t=await one(db,"INSERT INTO support(account,subject,message) VALUES($1,'Signalement',$2) RETURNING id",[viewer.id,reportContext('/jeu/ma-maison#registre-'+proposal!.id)+'Motif fictif.'])
  await moderate(f.staff,t!.id)
  assert.equal((await board(db,f.officer,amber)).entries.find(e=>e.id===proposal!.id)?.masked,true)
  assert.equal((await one(db,'SELECT outcome FROM house_board WHERE id=$1',[proposal!.id]))?.outcome,null)
  assert.equal(safetyAction('aider',''),true)
  assert.equal(safetyAction('social','recevoir'),false)
  assert.equal(safetyAction('vie-locale','ecrire'),false)
 }finally{await closeTestPool(db);await pg.stop()}
})
