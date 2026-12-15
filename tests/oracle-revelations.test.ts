import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { snapshot } from '../lib/backup'
import { one, pool, transaction, type Fields } from '../lib/db'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { oracleAction } from '../lib/oracle-recipe'
import {
  oracleMissiveAttachments, privateRevelations, publishedRevelations, revelationAccess,
  revelationAction, revelationDetail, sendOracleMissive,
} from '../lib/oracle-revelations'
import { migrate } from '../lib/setup'
import { landFixture, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Missives et Révélations : consentement, confidentialité, relecture indépendante, retrait', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{
    DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',
    OUTRECIEL_ORACLE_RECETTE:'1',OUTRECIEL_V51_LEGAL:'1',OUTRECIEL_V51_SOUFFLE:'1',
  })
  const db = pool()
  try {
    await migrate()
    const { lord,other,officer,member,staff } = await landFixture()
    for (const actor of [lord,other,officer,member,staff]) {
      await transaction(c=>acceptLegalTerms(c,actor.id,{majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
    }
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'canon'),($2,'canon')",[staff.id,lord.id])
    await db.query('UPDATE people SET published=true WHERE id=$1',[other.person])
    const guide = randomUUID(), outsider = randomUUID()
    await db.query(`INSERT INTO souffle_offices_v51(id,tradition,role,place,holder,source,proposed_by,state,accepted_at)
      VALUES($1,'eren','guide','Verrières',$2,'Mandat de recette',$3,'active',now()),
      ($4,'ilyr','maître du seuil','Opaline',$5,'Mandat de recette',$3,'active',now())`,
      [guide,officer.person,staff.id,outsider,member.person])
    const useOracle = (actor:FixtureActor,f:Fields) => transaction(c=>oracleAction(c,actor,f))
    const send = (actor:FixtureActor,f:Fields) => transaction(c=>sendOracleMissive(c,actor,f))
    const action = (actor:FixtureActor,id:string,operation:string,extra:Fields={}) =>
      transaction(c=>revelationAction(c,actor,{id,operation,...extra}))
    const access = async (actor:FixtureActor)=> (await revelationAccess(db,actor))!
    const verse = randomUUID()
    await useOracle(lord,{operation:'interroger',id:verse,question:'Comment devenir baronne ?'})
    await useOracle(lord,{operation:'conserver',id:verse})
    const message = randomUUID()
    const form = {id:message,verset:verse,destinataire:other.id,titre:'Un passage de la Charte',accord:'oui'}
    await assert.rejects(send(lord,{...form,accord:''}),{code:'oracle'})
    await assert.rejects(send(member,form),{code:'oracle'})
    await db.query('INSERT INTO social_blocks(owner,contact) VALUES($1,$2)',[other.id,lord.id])
    await assert.rejects(send(lord,form))
    await db.query('DELETE FROM social_blocks WHERE owner=$1 AND contact=$2',[other.id,lord.id])
    await send(lord,form)
    await send(lord,form)
    await assert.rejects(send(lord,{...form,destinataire:officer.id}),{code:'oracle'})
    assert.equal((await oracleMissiveAttachments(db,member,[message])).size,0)
    const received = (await oracleMissiveAttachments(db,other,[message])).get(message)!
    assert.match(received.lines.join(' '),/La reconnaissance d’une Maison confère à son chef la dignité de Baron ou de Baronne/)
    assert.equal(Object.hasOwn(received,'id'),false)
    assert.equal(Object.hasOwn(received,'question'),false)
    assert.equal((await one(db,'SELECT count(*)::int n FROM political_messages WHERE id=$1',[message]))?.n,1)

    const id = randomUUID(), f = {verset:verse,theme:'institutions',tradition:'eren',attribution:'anonyme',accord:'oui'}
    await assert.rejects(action(lord,id,'soumettre',{...f,accord:''}),{code:'oracle'})
    await action(lord,id,'soumettre',f)
    assert.equal(await action(lord,randomUUID(),'soumettre',f),'/bibliotheque/revelations?dossier='+id)
    assert.equal((await privateRevelations(db,await access(officer))).length,1)
    assert.equal((await privateRevelations(db,await access(member))).length,0)
    assert.equal(await revelationDetail(db,await access(other),'',id),undefined)
    assert.equal((await publishedRevelations(db,'','','')).length,0)
    assert.equal((await revelationDetail(db,await access(officer),'',id))?.withdrawn,false)
    await assert.rejects(action({...lord,elevated:true},id,'examiner'),{code:'oracle'})
    await assert.rejects(action(staff,id,'publier'),{code:'oracle'})
    await action(staff,id,'examiner')
    const comment = randomUUID()
    await assert.rejects(action(member,id,'commenter',{charge:outsider,reference:comment,commentaire:'Un commentaire hors ressort.'}),{code:'oracle'})
    await action(officer,id,'commenter',{charge:guide,reference:comment,commentaire:'Le serment engage les personnes reconnues.'})
    await assert.rejects(action(staff,id,'publier-commentaire',{reference:comment}),{code:'oracle'})
    await useOracle(lord,{operation:'supprimer',id:verse})
    assert.equal((await oracleMissiveAttachments(db,other,[message])).size,1)
    await action(staff,id,'publier')
    const entries = await publishedRevelations(db,'allegeance','institutions','eren')
    assert.equal(entries.length,1)
    assert.equal(entries[0].number,1)
    assert.equal(entries[0].signature,null)
    let published = await revelationDetail(db,await access(other),'REV-000001','')
    assert.equal(published?.withdrawn,false)
    assert.deepEqual(published?.comments,[])
    assert.equal((await publishedRevelations(db,'','','','sans')).length,1)
    await action(staff,id,'publier-commentaire',{reference:comment})
    assert.equal((await publishedRevelations(db,'','','','avec')).length,1)
    assert.equal((await publishedRevelations(db,'','','','sans')).length,0)
    published = await revelationDetail(db,await access(other),'REV-000001','')
    assert.match(published?.comments?.[0]?.body ?? '',/Le serment engage/)
    await assert.rejects(action(other,id,'retirer',{motif:'Sans mandat'}),{code:'oracle'})
    await action(lord,id,'retirer',{motif:'Je retire cette contribution.'})
    assert.equal((await publishedRevelations(db,'','','')).length,0)
    assert.equal((await revelationDetail(db,await access(other),'REV-000001',''))?.withdrawn,true)
    await db.query('UPDATE political_messages SET hidden=true WHERE id=$1',[message])
    assert.equal((await oracleMissiveAttachments(db,other,[message])).size,0)
    const secondVerse = randomUUID(), second = randomUUID()
    await useOracle(lord,{operation:'interroger',id:secondVerse,question:'Qu’est-ce que Solance ?'})
    await useOracle(lord,{operation:'conserver',id:secondVerse})
    await action(lord,second,'soumettre',{...f,verset:secondVerse,attribution:'personnage'})
    await action(staff,second,'examiner')
    await action(lord,second,'annuler')
    await assert.rejects(action(staff,second,'publier'),{code:'oracle'})
    assert.equal((await revelationDetail(db,await access(lord),'',second))?.entry.state,'annulé')
    const copy = await snapshot(db)
    assert.equal(copy.data.oracle_missive_verses.length,1)
    assert.equal(copy.data.oracle_revelations.length,2)
    assert.equal(copy.data.oracle_revelation_comments.length,1)
  } finally { await closeTestPool(db); await cluster.stop() }
})
