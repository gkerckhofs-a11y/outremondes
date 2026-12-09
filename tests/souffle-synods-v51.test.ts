import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { awardAura } from '../lib/aura'
import { pool, transaction } from '../lib/db'
import { profile } from '../lib/professional'
import { migrate } from '../lib/setup'
import { soufflePublishedActs } from '../lib/souffle-acts'
import { SoufflePollDesk } from '../ui/souffle-polls'
import { greffe, play, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Le synode gèle le collège diocésain et réserve la promulgation à son évêque',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_SOUFFLE:'1'})
  try {
    await migrate()
    const {staff,peer: bishop,examiner: minister,scholar: otherBishop,artist: later}=await professionFixture()
    await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    const appoint=async(actor:typeof bishop,charge:string,siège:string)=>{
      const id=randomUUID()
      await pool().query("UPDATE people SET profession='DESSERVANT' WHERE id=$1",[actor.person])
      await greffe(staff,{id,operation:'souffle-proposer-charge',tradition:'naera',charge,siège,
        personne:actor.person,acte:'Mandat diocésain de recette'})
      await play(actor,{id,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
      return id
    }
    const diocèse=await appoint(bishop,'évêque','Astréa')
    await appoint(minister,'desservant','Astréa')
    const outside=await appoint(otherBishop,'évêque','Teras')
    await transaction(db=>awardAura(db,minister.person,5,'recette-synode','Dotation de recette'))
    const id=randomUUID()
    const prepare={id,operation:'souffle-préparer-synode',diocèse,titre:'Entretien du sanctuaire',texte:'Décision locale sur le jardin du sanctuaire'}
    await assert.rejects(play(minister,prepare),{code:'souffle_synode'})
    await assert.rejects(play(bishop,{...prepare,diocèse:outside}),{code:'souffle_synode'})
    await play(bishop,prepare)
    const page=async(actor:typeof bishop)=>{
      const p=(await profile(pool(),actor.person))!
      return new Response(await renderToReadableStream(createElement(SoufflePollDesk,{p}))).text()
    }
    assert.match(await page(bishop),/Ouvrir le vote du synode/)
    assert.doesNotMatch(await page(otherBishop),/jardin du sanctuaire/)
    const opening={id,operation:'souffle-ouvrir-synode',heures:'24'}
    await assert.rejects(play(otherBishop,opening),{code:'souffle_synode'})
    await play(bishop,opening)
    await appoint(later,'desservant','Astréa')
    const vote={id,operation:'souffle-voter',choix:'pour',quantite:'2',mise:randomUUID()}
    await assert.rejects(play(otherBishop,vote),{code:'souffle_collège'})
    await assert.rejects(play(later,vote),{code:'souffle_collège'})
    await play(minister,vote)
    await assert.rejects(play(bishop,{id,operation:'souffle-clore-synode'}),{code:'souffle_scrutin'})
    await pool().query("UPDATE souffle_polls_v51 SET closes_at=now()-interval '1 second' WHERE id=$1",[id])
    await play(bishop,{id,operation:'souffle-clore-synode'})
    const {result}=(await pool().query('SELECT result FROM souffle_polls_v51 WHERE id=$1',[id])).rows[0]
    assert.equal(result.adopted,true)
    assert.equal((await soufflePublishedActs(pool(),minister.person)).length,0)
    const act={id,operation:'souffle-promulguer-acte',acte:'Acte diocésain de recette'}
    await assert.rejects(play(otherBishop,act),{code:'souffle_acte'})
    await play(bishop,act)
    assert.equal((await soufflePublishedActs(pool(),minister.person))[0]?.diocese,'Astréa')
    assert.deepEqual(await soufflePublishedActs(pool(),otherBishop.person),[])
    assert.match(await page(later),/Actes promulgués du Souffle/)
    assert.doesNotMatch(await page(otherBishop),/jardin du sanctuaire/)
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
