import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { awardAura, reserveAura, resolveAura } from '../lib/aura'
import { personalAccount } from '../lib/economy-ledger'
import { one, pool, transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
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

const close=()=>pool().query(`UPDATE aura_wallets SET closed_at=now(),close_reference=$2 WHERE person=$1`,
  [f.lord.person,'deces/test'])

test('La clôture attend la résolution des réservations et le retour du solde au Souffle',async()=>{
  const pending=randomUUID(), burn=randomUUID()
  await transaction(db=>reserveAura(db,f.lord,f.lord.person,2,'recette',pending))
  await assert.rejects(close(),/engagements ouverts/)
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
