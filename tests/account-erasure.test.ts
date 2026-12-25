import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {landFixture,amber} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,one,transaction,type Actor} from '../lib/db'
import {requestErasure,requestPublicErasure,erasureReceipt,erasureAction,erasureSubject} from '../lib/account-erasure'
import {digest} from '../lib/auth'

test('Effacement physique, preuve minimale, vérification publique et refus atomique des dépendances collectives',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const f=await landFixture(), staff=f.staff, target=randomUUID()
  await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified) VALUES($1,'erase@example.test','À effacer','-','test',true)",[target])
  await db.query("INSERT INTO sessions(digest,account,expires) VALUES('session-test',$1,now()+interval '1 day')",[target])
  await db.query("INSERT INTO tokens(digest,account,purpose,expires) VALUES('token-test',$1,'reset',now()+interval '1 day')",[target])
  await db.query("INSERT INTO support(account,subject,message) VALUES($1,$2,'Demande fictive')",[target,erasureSubject])
  await db.query("INSERT INTO events(actor,action,target) VALUES($1::uuid,'aide.demande',$1::uuid::text)",[target])
  const receipt=await transaction(t=>requestErasure(t,target))
  const c=await one(db,'SELECT id FROM account_erasure_cases WHERE account=$1',[target])
  const run=(a:Actor,id:string,operation:string,extra:Record<string,string>={})=>transaction(t=>erasureAction(t,a,{id,operation,...extra}))
  await assert.rejects(run(f.member,c!.id,'vérifier',{identite:'oui'}))
  await assert.rejects(run(staff,c!.id,'fermer',{confirmer:'oui'}))
  await assert.rejects(run(staff,c!.id,'vérifier'))
  await run(staff,c!.id,'vérifier',{identite:'oui'})
  await run(staff,c!.id,'fermer',{confirmer:'oui'})
  assert.equal((await one(db,'SELECT suspended FROM accounts WHERE id=$1',[target]))?.suspended,true)
  assert.equal(await one(db,'SELECT 1 FROM sessions WHERE account=$1',[target]),undefined)
  assert.equal(await one(db,'SELECT 1 FROM tokens WHERE account=$1',[target]),undefined)
  await assert.rejects(db.query('UPDATE accounts SET suspended=false WHERE id=$1',[target]))
  await assert.rejects(run(staff,c!.id,'effacer',{confirmer:'oui'}))
  const all={confirmer:'oui',externes:'oui',archives:'oui'}
  await run(staff,c!.id,'effacer',all)
  assert.equal(await one(db,'SELECT 1 FROM accounts WHERE id=$1',[target]),undefined)
  assert.equal(await one(db,'SELECT 1 FROM support WHERE account=$1',[target]),undefined)
  assert.equal((await one(db,'SELECT stage,account,public_ticket FROM account_erasure_cases WHERE id=$1',[c!.id]))?.stage,'traitée')
  assert.equal((await one(db,'SELECT account FROM account_erasure_cases WHERE id=$1',[c!.id]))?.account,null)
  assert.match((await erasureReceipt(db,receipt))!.reply,/traitée/)
  assert.equal(await erasureReceipt(db,'faux'),null)
  await assert.rejects(run(staff,c!.id,'effacer',all))

  // A public form alone cannot identify or close an account; and a lord
  // with existing acts must not be deleted or lose collective data.
  const ticket=await one(db,"INSERT INTO public_support(email,subject,message,tracking) VALUES($1,$2,'Demande fictive', $3) RETURNING id",[f.lord.id+'@example.test',erasureSubject,digest('public-test')])
  await transaction(t=>requestPublicErasure(t,ticket!.id,digest('public-test')))
  const pub=await one(db,'SELECT id,account FROM account_erasure_cases WHERE public_ticket=$1',[ticket!.id])
  assert.equal(pub?.account,null)
  await assert.rejects(run(staff,pub!.id,'fermer',{confirmer:'oui'}))
  await run(staff,pub!.id,'vérifier',{identite:'oui'})
  await run(staff,pub!.id,'fermer',{confirmer:'oui'})
  await db.query("INSERT INTO support(account,subject,message) VALUES($1,'Témoin','À conserver tant que non traité')",[f.lord.id])
  await assert.rejects(run(staff,pub!.id,'effacer',all),/dépendances/)
  assert.ok(await one(db,'SELECT 1 FROM support WHERE account=$1 AND subject=$2',[f.lord.id,'Témoin']))
  assert.ok(await one(db,'SELECT 1 FROM people WHERE id=$1',[f.lord.person]))
  assert.ok(await one(db,'SELECT 1 FROM titles WHERE house=$1 AND person=$2',[amber,f.lord.person]))
  assert.ok(await one(db,'SELECT 1 FROM seats WHERE account=$1 AND house=$2',[f.lord.id,amber]))
  assert.equal((await one(db,'SELECT stage FROM account_erasure_cases WHERE id=$1',[pub!.id]))?.stage,'accès fermé')
  assert.ok(await one(db,'SELECT 1 FROM accounts WHERE id=$1',[f.other.id]))
  assert.ok(await one(db,'SELECT 1 FROM public_support WHERE id=$1',[ticket!.id]))
  // An ordinary active member with only their seat and personal sheet can
  // be physically erased. The collective title and other members survive.
  await transaction(t=>requestErasure(t,f.member.id))
  const memberCase=await one(db,'SELECT id FROM account_erasure_cases WHERE account=$1',[f.member.id])
  await run(staff,memberCase!.id,'vérifier',{identite:'oui'})
  await run(staff,memberCase!.id,'fermer',{confirmer:'oui'})
  await run(staff,memberCase!.id,'effacer',all)
  assert.equal(await one(db,'SELECT 1 FROM accounts WHERE id=$1',[f.member.id]),undefined)
  assert.equal(await one(db,'SELECT 1 FROM people WHERE id=$1',[f.member.person]),undefined)
  assert.ok(await one(db,'SELECT 1 FROM titles WHERE house=$1 AND person=$2',[amber,f.lord.person]))

 }finally{await closeTestPool(db);await pg.stop()}
})
