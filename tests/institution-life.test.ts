import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {renderToReadableStream} from 'react-dom/server'
import {closeTestPool,startCluster} from './cluster'
import {landFixture} from './campagne-terrestre'
import {migrate} from '../lib/setup'
import {one,pool,transaction,type Actor,type Fields} from '../lib/db'
import {addressLetter,affiliations,archives,bodies} from '../lib/institution-life'
import {registerAction} from '../lib/institution-register'
import {InstitutionLife} from '../ui/institution-life'
import {Register} from '../ui/institution-register'
import {snapshot} from '../lib/backup'
const html=async(element:React.ReactNode)=>{
  const stream=await renderToReadableStream(element)
  await stream.allReady
  return new Response(stream).text()
}
test('Institutions · candidatures privées, actes, serments, correspondance et changements de mandat',async()=>{
 const pg=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url,OUTRECIEL_GOUVERNEMENT_RECETTE:'1',OUTRECIEL_V51_SOUFFLE:'1'})
 const db=pool()
 try{
  await migrate()
  const {lord,other,member,staff}=await landFixture()
  await db.query("UPDATE houses SET listed=true WHERE id LIKE 'essai-%'")
  await db.query("UPDATE people SET published=true WHERE id=$1",[member.person])
  await db.query("UPDATE launch_v54 SET mode='public'")
  const id='medecine'
  const act=(a:Actor,choix:string,fields:Fields={})=>transaction(t=>registerAction(t,a,{institution:id,choix,...fields}))
  const show=async(a:Actor)=>html(await InstitutionLife({id,a}))
  const roster=async()=>html(await Register({id,a:other}))
  for(const key of Object.keys(bodies)){
    assert.match(await html(await InstitutionLife({id:key,a:lord})),/Archives de l’institution/,key)
    assert.equal(await InstitutionLife({id:key,a:null}),null)
  }
  await act(member,'postuler',{motif:'Lettre confidentielle'})
  await assert.rejects(act(member,'postuler',{motif:'Doublon'}))
  await assert.rejects(act(member,'postuler',{motif:'Guilde',institution:'arts'}))
  await act(staff,'nommer',{version:'0',personne:other.person})
  const request=async()=> (await one(db,'SELECT id FROM institution_requests WHERE person=$1 AND outcome IS NULL',[member.person]))!.id
  const demande=await request()
  assert.match(await roster(),/Lettre confidentielle/)
  assert.doesNotMatch(await show(lord),/Lettre confidentielle|Lord Nadir/)
  await assert.rejects(act(lord,'retirer-demande',{demande}))
  await act(member,'retirer-demande',{demande})
  await assert.rejects(act(other,'accepter',{demande,personne:member.person,version:'1'}))
  await act(member,'postuler',{motif:'Motivation privée'})
  const decision={demande:await request(),personne:member.person,version:'1'}
  await assert.rejects(act(lord,'accepter',decision))
  await assert.rejects(act(other,'accepter',{...decision,personne:lord.person}))
  await act(other,'accepter',decision)
  assert.match(await show(lord),/Esmée/)
  assert.equal(await one(db,'SELECT FROM college_oaths WHERE person=$1',[member.person]),undefined)
  await act(other,'retirer',{personne:member.person,version:'2'})
  await db.query("UPDATE people SET profession='MEDECIN' WHERE id=$1",[member.person])
  await db.query('INSERT INTO college_oaths(person) VALUES($1)',[member.person])
  assert.match(await show(lord),/Médecin assermenté/)
  assert.match(await roster(),/Médecin assermenté/)
  await assert.rejects(act(member,'postuler',{motif:'Doublon'}))
  await db.query("UPDATE people SET published=false WHERE id=$1",[member.person])
  assert.doesNotMatch(await show(lord),/Esmée/)
  await db.query("UPDATE people SET profession=NULL WHERE id=$1",[member.person])
  assert.equal((await affiliations(db,id,true)).length,0)
  const archive=randomUUID(),post={type:'Décision',titre:'Envoi de secours',texte:'Les secours partiront demain.',archive,version:'3'}
  await assert.rejects(act(lord,'publier',post))
  await act(other,'publier',post)
  assert.match(await show(lord),/Les secours partiront demain/)
  await act(other,'retirer-archive',{archive,version:'3'})
  assert.doesNotMatch(await show(lord),/Les secours partiront demain/)
  const document=randomUUID(),send=()=>transaction(t=>addressLetter(t,lord,{canal:'lettre',operation:'message',institution:id,version:'3',document,titre:'Demande de visite',texte:'Secret médical fictif',destinataire:member.id}))
  await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[other.id,lord.id])
  await assert.rejects(send())
  await db.query('DELETE FROM social_blocks WHERE owner=$1',[other.id])
  await send()
  await send()
  assert.equal((await one(db,'SELECT recipient FROM political_messages WHERE id=$1',[document]))!.recipient,other.id)
  assert.doesNotMatch(await show(member),/Secret médical fictif/)
  await act(staff,'nommer',{personne:member.person,version:'3'})
  await assert.rejects(send())
  await assert.rejects(act(other,'publier',{...post,archive:randomUUID(),version:'4'}))
  assert.equal((await archives(db,id)).length,3)
  const saved=await snapshot(db)
  assert.ok(saved.data.institution_records.length>=4)
  assert.equal(saved.data.institution_requests.length,2)
 }finally{await closeTestPool(db);await pg.stop()}
})
