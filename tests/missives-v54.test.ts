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
import { MissiveMessageHeader } from '../ui/politics'
import { missivePortraitPath,missiveProfileHref } from '../lib/missive-directory'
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
  assert.deepEqual(new Set(contacts.map(c=>c.account)),new Set([receiver.id,foreign.id,staff.id]))
  assert.equal((await one(pool(),'SELECT published FROM people WHERE id=$1',[foreign.person]))?.published,false)
  const privateContact=contacts.find(c=>c.account===foreign.id)!
  assert.deepEqual(Object.keys(privateContact).sort(),['account','house','houseName','name','portrait','profileId','title'])
  assert.equal(privateContact.profileId,null)
  assert.equal(privateContact.portrait,null)
  assert.equal(privateContact.name,'Personnage discret')
  assert.equal(privateContact.house,'ordan')
  assert.equal(filterMissiveContacts(contacts,'discret','ordan')[0]?.account,foreign.id)
  assert.equal(filterMissiveContacts(contacts,'esmee etoiles','varkhan')[0]?.account,receiver.id)
  assert.equal(filterMissiveContacts(contacts,'esmee','ordan').length,0)
  assert.equal(filterMissiveContacts(contacts,'varkhan','')[0]?.account,receiver.id)
  await pool().query("UPDATE houses SET listed=true WHERE id='ordan'")
  await pool().query("UPDATE people SET published=true,sheet=sheet||'{\"portrait\":\"chevalier\"}'::jsonb WHERE id=$1",[foreign.person])
  const publicContact=(await missiveContacts(pool(),sender,'varkhan')).find(c=>c.account===foreign.id)!
  assert.equal(publicContact.profileId,foreign.person)
  assert.equal(publicContact.portrait,'chevalier')
  const publicMarkup=renderToStaticMarkup(createElement(MissiveComposer,{document:randomUUID(),contacts:[publicContact],creditsAvailable:20,creditsOpen:true,auraAvailable:10}))
  assert.ok(publicMarkup.includes('/personnages/'+foreign.person))
  assert.ok(publicMarkup.includes('/art/chevalier.webp'))
  await pool().query('UPDATE people SET published=false WHERE id=$1',[foreign.person])
  const hiddenContact=(await missiveContacts(pool(),sender,'varkhan')).find(c=>c.account===foreign.id)!
  assert.equal(hiddenContact.profileId,null)
  assert.equal(hiddenContact.portrait,null)
  const hiddenMarkup=renderToStaticMarkup(createElement(MissiveComposer,{document:randomUUID(),contacts:[hiddenContact],creditsAvailable:20,creditsOpen:true,auraAvailable:10}))
  assert.ok(!hiddenMarkup.includes('/personnages/'+foreign.person))
  assert.ok(!hiddenMarkup.includes('/art/chevalier.webp'))
  assert.equal(missivePortraitPath('javascript:alert(1)'),null)
  assert.equal(missiveProfileHref('../regie'),null)
  for(const [owner,contact] of [[sender.id,foreign.id],[foreign.id,sender.id]]){
    await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[owner,contact])
    assert.ok(!(await missiveContacts(pool(),sender,'varkhan')).some(c=>c.account===foreign.id))
    await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[owner,contact])
  }
  // Un changement de statut retire le destinataire de l'annuaire et du serveur.
  for(const [disable,enable] of [
    ['UPDATE accounts SET verified=false WHERE id=$1','UPDATE accounts SET verified=true WHERE id=$1'],
    ['UPDATE accounts SET suspended=true WHERE id=$1','UPDATE accounts SET suspended=false WHERE id=$1'],
    ["UPDATE seats SET state='préparatoire' WHERE account=$1","UPDATE seats SET state='actif' WHERE account=$1"]
  ]){
    await pool().query(disable,[foreign.id])
    assert.ok(!(await missiveContacts(pool(),sender,'varkhan')).some(c=>c.account===foreign.id))
    const blocked={...form('',''),destinataire:foreign.id}
    await assert.rejects(send(blocked))
    assert.equal(await one(pool(),'SELECT 1 FROM political_messages WHERE id=$1',[blocked.document]),undefined)
    await pool().query(enable,[foreign.id])
  }
  const markup=renderToStaticMarkup(createElement(MissiveComposer,{document:randomUUID(),contacts,initial:receiver.id,creditsAvailable:20,creditsOpen:true,auraAvailable:10}))
  for(const value of ['Crédits disponibles','Aura disponible','20 C','10 pts','Rechercher un personnage','Envoyer la missive'])assert.ok(markup.includes(value),value)
})

test('Missives inter-Maisons : un personnage non publié reçoit texte, crédits et Aura sans ouvrir sa fiche',async()=>{
  const envoy=await makeFixtureActor('varkhan','Ambassadeur de recette')
  await transaction(async db=>{
    await post(db,{id:'annuaire-credits/'+envoy.person,cycle:1,kind:'dotation',label:'Recette',detail:{person:envoy.person}},
      [{asset:'C',units:5,from:'source:recette',to:personalAccount(envoy.person)}])
    await awardAura(db,envoy.person,3,'annuaire/'+envoy.person,'Recette')
  })
  const plain={...form('',''),destinataire:foreign.id}
  await transaction(db=>politicalAction(db,envoy,plain))
  const gift={...form('4','2'),destinataire:foreign.id}
  await transaction(db=>politicalAction(db,envoy,gift))
  assert.equal(await money(envoy.person),1)
  assert.equal((await auraBalance(pool(),envoy,envoy.person))?.available,1)
  assert.ok((await rows(pool(),letterMessages,[foreign.id])).some(m=>m.id===gift.document&&m.credit_gift===4&&m.aura_gift===2))
  await decide(foreign,gift.document,'accepter')
  await transaction(db=>decideAuraGift(db,foreign,gift.document,'accepted'))
  assert.equal(await money(foreign.person),4)
  assert.equal((await auraBalance(pool(),foreign,foreign.person))?.available,2)
  assert.equal((await one(pool(),'SELECT published FROM people WHERE id=$1',[foreign.person]))?.published,false)
  // Les blocages restent opposables dans les deux sens, y compris au serveur.
  for(const [owner,contact] of [[envoy.id,foreign.id],[foreign.id,envoy.id]]){
    await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[owner,contact])
    for(const f of [{...form('',''),destinataire:foreign.id},{...form('1','1'),destinataire:foreign.id}]){
      await assert.rejects(transaction(db=>politicalAction(db,envoy,f)))
      assert.equal(await one(pool(),'SELECT 1 FROM political_messages WHERE id=$1',[f.document]),undefined)
    }
    await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[owner,contact])
  }
  await checkBooks(pool(),1)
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


test('Portraits des missives : autre partie, publication révocable et réponse réservée aux contacts admissibles',async()=>{
  const envoy=await makeFixtureActor('varkhan','Auteur de recette')
  const target=await makeFixtureActor('ordan','Destinataire de recette')
  await pool().query("UPDATE houses SET listed=true WHERE id IN ('varkhan','ordan')")
  await pool().query("UPDATE people SET published=true,sheet=sheet||'{\"portrait\":\"duc\"}'::jsonb WHERE id=$1",[envoy.person])
  await pool().query("UPDATE people SET published=false,sheet=sheet||'{\"portrait\":\"chevalier\"}'::jsonb WHERE id=$1",[target.person])
  const f={...form('',''),destinataire:target.id}
  await transaction(db=>politicalAction(db,envoy,f))
  const get=async (account:string)=>(await rows(pool(),letterMessages,[account])).find(m=>m.id===f.document)!
  const received=await get(target.id), sent=await get(envoy.id)
  assert.equal(received.correspondent_profile,envoy.person)
  assert.equal(received.correspondent_portrait,'duc')
  assert.equal(received.reply_account,envoy.id)
  assert.equal(sent.correspondent_profile,null)
  assert.equal(sent.correspondent_portrait,null)
  assert.equal(sent.reply_account,null)
  const render=(m:typeof received,id:string)=>renderToStaticMarkup(createElement(MissiveMessageHeader,{message:m,account:id}))
  const incoming=render(received,target.id), outgoing=render(sent,envoy.id)
  assert.ok(incoming.includes('/personnages/'+envoy.person))
  assert.ok(incoming.includes('/art/duc.webp'))
  assert.ok(incoming.includes('destinataire='+envoy.id))
  assert.ok(!outgoing.includes('/personnages/'+target.person))
  assert.ok(!outgoing.includes('/art/chevalier.webp'))
  await pool().query('UPDATE people SET published=false WHERE id=$1',[envoy.person])
  const nowPrivate=await get(target.id)
  assert.equal(nowPrivate.correspondent_profile,null)
  assert.equal(nowPrivate.correspondent_portrait,null)
  assert.equal(nowPrivate.reply_account,envoy.id)
  await pool().query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[target.id,envoy.id])
  assert.equal((await get(target.id)).reply_account,null)
  await pool().query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[target.id,envoy.id])
})
