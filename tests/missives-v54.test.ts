import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { pool,one,transaction } from '../lib/db'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'
import { awardAura,auraBalance,decideAuraGift } from '../lib/aura'
import { available,checkBooks,personalAccount,post } from '../lib/economy-ledger'
import { configureIndividualModule,snapshotIndividualModules } from '../lib/individual-modules'
import { missiveContacts,politicalAction } from '../lib/politics'
import { possessionTradeAction } from '../lib/possession-trade'
import { filterMissiveContacts } from '../lib/missive-directory'
import { MissiveComposer } from '../ui/missive-composer'
import { letterMessages } from '../lib/war-intelligence'
import { rows } from '../lib/db'

let cluster:Awaited<ReturnType<typeof startCluster>>
let sender:Awaited<ReturnType<typeof makeFixtureActor>>, receiver:typeof sender, foreign:typeof sender, staff:typeof sender
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test'})
  await migrate()
  sender=await makeFixtureActor('varkhan','Aldric de Recette')
  receiver=await makeFixtureActor('varkhan','Ésmée des Étoiles')
  foreign=await makeFixtureActor('ordan','Personnage discret')
  staff={...await makeFixtureActor('ordan','Régie des missives'),elevated:true}
  await transaction(async db=>{
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
    await db.query("INSERT INTO eco_cycles(number,state) VALUES(1,'ouvert')")
    await configureIndividualModule(db,staff,{module:'possessions',actif:'oui'})
    await snapshotIndividualModules(db,1)
    await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true')
    await awardAura(db,sender.person,10,'missives-test/'+sender.person,'Recette')
    await post(db,{id:'missives-credits/'+sender.person,cycle:1,kind:'dotation',label:'Recette',detail:{person:sender.person}},
      [{asset:'C',units:20,from:'source:recette',to:personalAccount(sender.person)}])
  })
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
const money=(person:string)=>available(pool(),personalAccount(person),'C')
const form=(credits:string,aura:string)=>({operation:'message',document:randomUUID(),canal:'lettre',destinataire:receiver.id,titre:'Invitation',texte:'Pour le prochain banquet.',credits,aura,confirmation_dons:'oui'})
const send=(f:Record<string,string>)=>transaction(db=>politicalAction(db,sender,f))
const decide=(actor:typeof sender,id:string,operation:string)=>transaction(db=>possessionTradeAction(db,actor,{operation,id,cycle:'1'}))

test('Annuaire : suggestions insensibles aux accents, filtres de Maison et exclusion des contacts indisponibles',async()=>{
  const contacts=await missiveContacts(pool(),sender,'varkhan')
  assert.deepEqual(contacts.map(c=>c.account),[receiver.id])
  assert.equal(filterMissiveContacts(contacts,'esmee etoiles','varkhan')[0]?.account,receiver.id)
  assert.equal(filterMissiveContacts(contacts,'esmee','ordan').length,0)
  assert.equal(filterMissiveContacts(contacts,'varkhan','')[0]?.account,receiver.id)
  await pool().query('UPDATE people SET published=true WHERE id=$1',[foreign.person])
  assert.ok((await missiveContacts(pool(),sender,'varkhan')).some(c=>c.account===foreign.id))
  for(const [owner,contact] of [[sender.id,foreign.id],[foreign.id,sender.id]]){
    await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[owner,contact])
    assert.ok(!(await missiveContacts(pool(),sender,'varkhan')).some(c=>c.account===foreign.id))
    await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[owner,contact])
  }
  const markup=renderToStaticMarkup(createElement(MissiveComposer,{document:randomUUID(),contacts,initial:receiver.id,creditsAvailable:20,creditsOpen:true,auraAvailable:10}))
  for(const value of ['Crédits disponibles','Aura disponible','20 C','10 pts','Rechercher un personnage','Envoyer la missive'])assert.ok(markup.includes(value),value)
})

test('Un seul envoi, deux dons indépendants, réservations atomiques et reprise sans double débit',async()=>{
  const f=form('7','3'),id=f.document
  const dest=await send(f)
  assert.equal(dest,'/jeu/correspondances?onglet=envoyees#missive-'+id)
  assert.equal(await send(f),dest)
  assert.equal(await money(sender.person),13)
  assert.equal(await money(receiver.person),0)
  assert.equal((await auraBalance(pool(),sender,sender.person))?.available,7)
  const trade=await one(pool(),'SELECT id,message,credits,state FROM possession_trades WHERE message=$1',[id])
  assert.deepEqual(trade,{id,message:id,credits:7,state:'ouverte'})
  assert.equal((await one(pool(),'SELECT count(*)::int n FROM political_messages WHERE author=$1 AND recipient=$2',[sender.id,receiver.id]))?.n,1)
  await assert.rejects(send({...f,credits:'8'}))
  await assert.rejects(send({...f,destinataire:foreign.id}))
  await assert.rejects(decide(foreign,id,'accepter'))
  assert.ok((await rows(pool(),letterMessages,[receiver.id])).some(m=>m.id===id&&m.credit_gift===7&&m.aura_gift===3))
  assert.ok(!(await rows(pool(),letterMessages,[foreign.id])).some(m=>m.id===id))
  await decide(receiver,id,'accepter')
  await decide(receiver,id,'accepter')
  await transaction(db=>decideAuraGift(db,receiver,id,'refused'))
  assert.equal(await money(receiver.person),7)
  assert.equal((await auraBalance(pool(),sender,sender.person))?.available,10)
  assert.equal((await auraBalance(pool(),receiver,receiver.person))?.total,0)
  await checkBooks(pool(),1)
})

test('Absence de consentement, manque de crédits ou d’Aura : aucune missive ni réservation partielle',async()=>{
  for(const f of [{...form('2','1'),confirmation_dons:''},form('14','1'),form('2','11'),form('0',''),form('1.5',''),{...form('2','1'),canal:'agora'},{...form('2','1'),destinataire:sender.id}]){
    await assert.rejects(send(f))
    assert.equal(await one(pool(),'SELECT 1 FROM political_messages WHERE id=$1',[f.document]),undefined)
    assert.equal(await one(pool(),'SELECT 1 FROM possession_trades WHERE message=$1',[f.document]),undefined)
    assert.equal(await one(pool(),'SELECT 1 FROM aura_gifts WHERE message=$1',[f.document]),undefined)
  }
  assert.equal(await money(sender.person),13)
  assert.equal((await auraBalance(pool(),sender,sender.person))?.available,10)
})

test('Refus, retrait, fermeture du module et lettre sans don',async()=>{
  const rejected=form('4','');await send(rejected)
  await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[receiver.id,sender.id])
  await assert.rejects(decide(receiver,rejected.document,'accepter'))
  await decide(receiver,rejected.document,'refuser')
  await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[receiver.id,sender.id])
  const withdrawn=form('5','2');await send(withdrawn)
  await decide(sender,withdrawn.document,'retirer')
  await transaction(db=>decideAuraGift(db,sender,withdrawn.document,'cancelled'))
  assert.equal(await money(sender.person),13)
  assert.equal((await auraBalance(pool(),sender,sender.person))?.available,10)
  await pool().query("DELETE FROM individual_cycle_modules WHERE module='possessions' AND cycle=1")
  const closed=form('2','1')
  await assert.rejects(send(closed))
  assert.equal(await one(pool(),'SELECT 1 FROM political_messages WHERE id=$1',[closed.document]),undefined)
  assert.equal((await auraBalance(pool(),sender,sender.person))?.reserved,0)
  const plain=form('','');await send(plain)
  assert.ok(await one(pool(),'SELECT 1 FROM political_messages WHERE id=$1',[plain.document]))
  await checkBooks(pool(),1)
})
