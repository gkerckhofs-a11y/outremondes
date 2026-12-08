import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { awardAura, reserveAura, resolveAura } from '../lib/aura'
import { configureApprovedCouncilAuraPoll } from '../lib/aura-votes'
import { personalAccount } from '../lib/economy-ledger'
import { one, pool, transaction } from '../lib/db'
import { politicalAction, settlePolitics } from '../lib/politics'
import { migrate } from '../lib/setup'
import { amber, landFixture, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster:Awaited<ReturnType<typeof startCluster>>
let f:Awaited<ReturnType<typeof landFixture>>
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url})
  await migrate()
  f=await landFixture()
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(db=>awardAura(db,f.lord.person,5,'cloture/test','Dotation de recette'))
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})

const close=(person=f.lord.person,reference='deces/test')=>pool().query(
  `UPDATE aura_wallets SET closed_at=now(),close_reference=$2 WHERE person=$1`,[person,reference])

test('La clôture attend la résolution des réservations et le retour du solde au Souffle',async()=>{
  const pending=randomUUID(), burn=randomUUID()
  await transaction(db=>reserveAura(db,f.lord,f.lord.person,2,'recette',pending))
  await assert.rejects(close(),/engagements non déposés/)
  await transaction(db=>resolveAura(db,f.lord,f.lord.person,pending,'released'))
  await assert.rejects(close(),/solde d’Aura/)
  await transaction(db=>reserveAura(db,f.lord,f.lord.person,5,'recette',burn))
  await transaction(db=>resolveAura(db,f.lord,f.lord.person,burn,'committed'))
  await close()
  assert.equal((await one(pool(),'SELECT close_reference FROM aura_wallets WHERE person=$1',
    [f.lord.person]))?.close_reference,'deces/test')
  await assert.rejects(transaction(db=>awardAura(db,f.lord.person,1,'posthume/test','Interdit')),
    {code:'aura_clôturée'})
  await assert.rejects(pool().query('UPDATE aura_wallets SET closed_at=NULL,close_reference=NULL WHERE person=$1',
    [f.lord.person]),/ne peut pas être rouvert/)
  await pool().query("INSERT INTO eco_operations(id,kind,label) VALUES('aura/illégal','aura-attribution','Interdit')")
  await assert.rejects(pool().query(`INSERT INTO eco_moves(operation,line,resource,quantity,debit,credit)
    VALUES('aura/illégal',1,'I',1,'source:aura',$1)`,[personalAccount(f.lord.person)]),
    /Nexus clos/)
})

test('Une mise déjà déposée reste au scrutin après clôture, sans nouvelle mise posthume',async()=>{
  const document=randomUUID(),poll=randomUUID()
  await transaction(db=>awardAura(db,f.member.person,3,'cloture/bulletin','Dotation de recette'))
  await pool().query(`INSERT INTO political_texts(id,kind,author,title,body,first_house,second_house,state,fingerprint)
    VALUES($1,'alliance',$2,'Proposition de recette','Un texte',$3,$4,'débat',$5)`,
    [document,f.lord.id,amber,opal,'d'.repeat(64)])
  await pool().query(`INSERT INTO political_polls(id,document,constituency,closes_at)
    VALUES($1,$2,$3,now()+interval '1 hour')`,[poll,document,amber])
  await pool().query('INSERT INTO political_voters(poll,seat,account) VALUES($1,$2,$3)',
    [poll,f.member.id,f.member.id])
  await transaction(db=>configureApprovedCouncilAuraPoll(db,f.staff,poll))
  const cast=(ref:string)=>transaction(db=>politicalAction(db,f.member,{operation:'voter',
    document,scrutin:poll,choix:'pour',mise:'3',mise_ref:ref}))
  await cast(randomUUID())
  await close(f.member.person,'deces/bulletin')
  await assert.rejects(cast(randomUUID()),{code:'aura_clôturée'})
  await pool().query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[poll])
  await transaction(settlePolitics)
  assert.equal((await one(pool(),'SELECT result FROM political_polls WHERE id=$1',[poll]))?.result,'adopté')
  assert.equal((await one(pool(),'SELECT units FROM aura_ballots WHERE poll=$1',[poll]))?.units,'3')
})
