import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {startCluster,closeTestPool} from './cluster'
import {amber,opal,landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,transaction,one,type Actor} from '../lib/db'
import {socialAction,collectiveMessages,blocked} from '../lib/social'
import {member,politicalAction} from '../lib/politics'
import {admission} from '../lib/house-membership'

test('Protection collective : respect des chambres, blocage individuel et accès du membre admis',async()=>{
  const pg=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
  const db=pool()
  try{
    await migrate()
    const {lord,other,member:guest,officer,staff}=await landFixture()
    const msg=async(author:Actor,forum:string|null,recipient:string|null=null)=>{
      const id=randomUUID()
      await db.query("INSERT INTO political_messages(id,author,forum,recipient,title,body) VALUES($1,$2,$3,$4,'Essai','Fictif')",[id,author.id,forum,recipient])
      return id
    }
    const house=await msg(lord,amber),foreign=await msg(other,opal),hrp=await msg(lord,'hrp')
    const publicMsg=await msg(other,'sans-maison'),privateMsg=await msg(other,null,officer.id)
    const run=(a:Actor,operation:string,id:string,vue='conseil')=>transaction(t=>socialAction(t,a,{operation,id,vue,motif:'Recette',retour:'/compte'}))
    for(const operation of ['bloquer-message','signaler']){
      await assert.rejects(run(guest,operation,foreign))
      await assert.rejects(run(guest,operation,privateMsg))
    }
    await run(guest,'signaler',house)
    await assert.rejects(run(guest,'bloquer-profil',other.person))
    await db.query('UPDATE people SET published=true WHERE id=$1',[other.person])
    await db.query('UPDATE houses SET listed=true WHERE id=$1',[opal])
    await run(guest,'bloquer-profil',other.person)
    assert.ok(await blocked(db,guest.id,other.id))
    await run(guest,'débloquer',other.id)

    await run(guest,'bloquer-message',publicMsg,'sans-maison')
    assert.ok(await blocked(db,guest.id,other.id))
    assert.equal((await collectiveMessages(db,guest.id,{forum:'sans-maison'})).length,0)
    assert.equal((await collectiveMessages(db,officer.id,{forum:'sans-maison'})).length,1)
    await run(guest,'débloquer',other.id)
    assert.equal((await collectiveMessages(db,guest.id,{forum:'sans-maison'})).length,1)

    await db.query("UPDATE seats SET state='préparatoire' WHERE account=$1",[guest.id])
    await db.query("UPDATE people SET state='brouillon' WHERE account=$1",[guest.id])
    assert.ok(await admission(db,guest.id))
    assert.equal(await member(db,guest.id),undefined)
    await run(guest,'bloquer-message',house)
    assert.ok(await blocked(db,guest.id,lord.id))
    assert.equal((await collectiveMessages(db,guest.id,{forum:amber})).length,0)
    assert.equal((await collectiveMessages(db,guest.id,{forum:'hrp'})).length,0)
    assert.equal((await collectiveMessages(db,officer.id,{forum:amber})).length,1)
    await run(guest,'signaler',hrp,'hrp')
    await assert.rejects(run(guest,'bloquer-message',foreign))
    await assert.rejects(run(guest,'signaler',publicMsg,'sans-maison'))
    const report=await one(db,'SELECT id FROM social_reports WHERE message=$1 AND reporter=$2',[hrp,guest.id])
    assert.ok(report)
    await assert.rejects(transaction(t=>socialAction(t,guest,{operation:'modérer',id:report!.id,choix:'masquer',motif:'Refus'})))
    await transaction(t=>socialAction(t,staff,{operation:'modérer',id:report!.id,choix:'masquer',motif:'Recette'}))
    assert.equal((await collectiveMessages(db,officer.id,{forum:'hrp'})).length,0)
    assert.equal(await run(guest,'débloquer',lord.id),'/compte')
    assert.equal((await collectiveMessages(db,guest.id,{forum:amber})).length,1)
    await assert.rejects(transaction(t=>politicalAction(t,guest,{operation:'message',canal:'lettre',document:randomUUID(),destinataire:other.id,titre:'Non autorisé',texte:'Recette'})))
  }finally{await closeTestPool(db);await pg.stop()}
})
