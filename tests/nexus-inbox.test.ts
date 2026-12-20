import {test} from 'node:test'
import assert from 'node:assert/strict'
import {closeTestPool,startCluster} from './cluster'
import {landFixture,amber,opal} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {pool,transaction,one} from '../lib/db'
import {news,badge,channels,inboxAction} from '../lib/nexus-inbox'
import {markNexusVisit} from '../lib/nexus-return'
test('Nexus · suivi, confidentialité, lecture explicite et compteur',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
 const db=pool()
 try{
  await migrate()
  const {lord,other,member}=await landFixture()
  const act=(choix:string,topic='forum/agora',item='')=>transaction(t=>inboxAction(t,lord,{choix,topic,item}))
  const count=async()=> (await badge(db,lord.id))!.n
  await act('tout')
  assert.equal(await count(),0)
  await act('suivre')
  await db.query(`INSERT INTO political_messages(id,author,recipient,title,body,hidden)
    VALUES(gen_random_uuid(),$1,$2,'A','a',false),(gen_random_uuid(),$1,$2,'B','b',true),
    (gen_random_uuid(),$2,$1,'C','c',false)`,[other.id,lord.id])
  await db.query("INSERT INTO notifications(account,body) VALUES($1,'Une missive vous attend dans les Correspondances.'),($1,'Invitation')",[lord.id])
  await db.query(`INSERT INTO political_messages(id,author,forum,title,body) VALUES
    (gen_random_uuid(),$1,'agora','Agora','a'),(gen_random_uuid(),$1,$2,'Maison','b'),
    (gen_random_uuid(),$1,$3,'Autre','c'),(gen_random_uuid(),$4,'agora','Moi','d')`,[member.id,amber,opal,lord.id])
  await transaction(t=>markNexusVisit(t,lord.id))
  assert.equal(await count(),4)
  const {threads,mail}=await news(db,lord.id)
  assert.deepEqual(threads.map(t=>t.headline).sort(),['Agora','Maison'])
  assert.deepEqual(mail.map(m=>m.title),['A'])
  await act('silence')
  assert.equal(await count(),3)
  await act('suivre')
  assert.equal(await count(),4)
  await act('lire','',mail[0].item)
  assert.equal(await count(),3)
  await act('fil')
  assert.equal(await count(),2)
  await assert.rejects(act('suivre','conseil/'+opal))
  await db.query('DELETE FROM seats WHERE account=$1',[lord.id])
  assert.equal((await channels(db,lord.id)).length,0)
  assert.equal(await count(),1)
  await act('tout')
  assert.equal(await count(),0)
 }finally{await closeTestPool(db);await pg.stop()}
})

test('Destinations des alertes · anciennes notifications et absence de destination fiable',async()=>{
 const {noticeLink}=await import('../lib/notification-links')
 const link=(body:string)=>noticeLink({body})?.href
 assert.equal(link('Achat enregistré : 2 objets'),'/jeu/possessions')
 assert.equal(link('Une proposition de soin est disponible dans votre carnet de santé.'),'/jeu/sante')
 assert.equal(link('Transfert Nexus reçu : 5 C · https://example.com'),'/personnage?onglet=nexus')
 assert.equal(link('Invitation de test https://example.com'),undefined)
 assert.equal(link('Maison · Nouvelle candidature à traiter dans Recrutement.'),undefined)
 assert.equal(noticeLink({body:'Maison · Nouvelle candidature à traiter dans Recrutement.',recruiting:true})?.href,'/recrutement')
 assert.equal(noticeLink({body:'Conseil',dossier:'abc'})?.href,'/jeu/politique?vue=conseil&dossier=abc')
})
