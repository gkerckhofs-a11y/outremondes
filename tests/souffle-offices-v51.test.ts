import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { pool } from '../lib/db'
import { migrate } from '../lib/setup'
import { ownSouffleOffices } from '../lib/souffle-offices'
import { greffe, play, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Une charge du Souffle requiert consentement et vacance sans conférer de droit civil', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{ DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test' })
  try {
    await migrate()
    const {staff,peer,examiner,artist} = await professionFixture()
    await pool().query("UPDATE people SET profession='DESSERVANT' WHERE id=ANY($1::uuid[])", [[peer.person,examiner.person]])
    const id = randomUUID()
    const proposal = {id,operation:'souffle-proposer-charge',tradition:'naera',charge:'cardinal',
      personne:peer.person,siège:'Astréa · premier siège',acte:'Nomination motivée de recette'}
    await assert.rejects(greffe(staff,proposal),{code:'souffle_fermé'})
    process.env.OUTRECIEL_V51_SOUFFLE='1'
    await assert.rejects(greffe(staff,{...proposal,personne:artist.person}),{code:'souffle_charge'})
    await assert.rejects(greffe(staff,{...proposal,tradition:'ilyr'}),{code:'souffle_charge'})
    const counters = async () => (await pool().query(`SELECT
      (SELECT count(*) FROM titles) AS titles,
      (SELECT count(*) FROM mandates) AS civil,
      (SELECT count(*) FROM eco_moves) AS moves`)).rows
    const before = await counters()
    await greffe(staff,proposal)
    assert.equal((await ownSouffleOffices(pool(),peer.person))[0].state,'proposée')
    await assert.rejects(greffe(staff,{...proposal,id:randomUUID(),personne:examiner.person}),{code:'souffle_charge'})
    const answer = {id,operation:'souffle-répondre',choix:'accepter',accord:'oui'}
    await assert.rejects(play(examiner,answer),{code:'souffle_charge'})
    await play(peer,answer)
    assert.equal((await ownSouffleOffices(pool(),peer.person))[0].state,'active')
    const second = randomUUID()
    await greffe(staff,{...proposal,id:second,tradition:'eren',charge:'guide',siège:'Veille d’Opale'})
    await assert.rejects(play(peer,{...answer,id:second}),{code:'souffle_charge'})
    await play(peer,{id,operation:'souffle-quitter',accord:'oui'})
    await play(peer,{...answer,id:second})
    await greffe(staff,{...proposal,id:randomUUID(),personne:examiner.person})
    assert.deepEqual(await counters(),before)
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
