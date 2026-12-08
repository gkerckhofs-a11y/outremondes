import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { publishAuraRadiance } from '../lib/aura-radiance'
import { auraBalance, awardAura } from '../lib/aura'
import { pool, transaction } from '../lib/db'
import { profile } from '../lib/professional'
import { migrate } from '../lib/setup'
import { tallySouffle } from '../lib/souffle-polls'
import { SoufflePollDesk } from '../ui/souffle-polls'
import { greffe, play, professionFixture } from './campagne-professions'
import { closeTestPool, startCluster } from './cluster'

test('Quorums par siège et deux tiers d’Aura aux seuils exacts', () => {
  const pour = [{choice:'pour',weight:2n},{choice:'contre',weight:1n}]
  assert.equal(tallySouffle('ordinaire',4,2,pour,[]).adopted,true)
  assert.equal(tallySouffle('ordinaire',5,2,pour,[]).quorum,false)
  assert.equal(tallySouffle('doctrine',3,2,pour,[]).adopted,true)
  assert.equal(tallySouffle('doctrine',4,2,pour,[]).quorum,false)
  assert.equal(tallySouffle('conclave',3,2,[{choice:'A',weight:2n},{choice:'B',weight:1n}],[]).elected,'A')
  assert.equal(tallySouffle('conclave',3,3,[{choice:'abstention',weight:0n}],[]).elected,null)
  assert.equal(tallySouffle('trois-voix',3,2,pour,['naera','eren']).adopted,false)
  assert.equal(tallySouffle('trois-voix',3,2,pour,['naera','eren','ilyr']).adopted,true)
  assert.equal(tallySouffle('trois-voix',3,2,[{choice:'pour',weight:1n},{choice:'contre',weight:1n}],['naera','eren','ilyr']).adopted,false)
})

test('Conseil des Trois Voix et conclave par les parcours de jeu', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_SOUFFLE:'1'})
  try {
    await migrate()
    const {staff,peer,scholar,examiner,artist,other} = await professionFixture()
    await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    const offices: Record<string,string> = {}
    for (const [actor,tradition,charge] of [
      [peer,'naera','cardinal'],[scholar,'eren','délégué'],[examiner,'ilyr','délégué'],[artist,'naera','cardinal'],
    ] as const) {
      const office = randomUUID()
      await pool().query("UPDATE people SET profession='DESSERVANT' WHERE id=$1",[actor.person])
      await greffe(staff,{id:office,operation:'souffle-proposer-charge',personne:actor.person,tradition,charge,siège:actor.person,acte:'Mandat en recette'})
      await play(actor,{id:office,operation:'souffle-répondre',accord:'oui',choix:'accepter'})
      await transaction(db=>awardAura(db,actor.person,20,'recette/'+actor.person,'Dotation de recette'))
      if (actor!==artist) offices['siège_'+tradition]=office
    }
    const prepare = async (id: string, type_scrutin: string) => greffe(staff,
      {id,operation:'souffle-préparer-scrutin',type_scrutin,titre:'Accord du Souffle',texte:'Accord de recette'})
    const open = async (id: string) => greffe(staff,{id,operation:'souffle-ouvrir-scrutin',heures:'24',...offices})
    const close = async (id: string) => {
      await pool().query("UPDATE souffle_polls_v51 SET closes_at=now()-interval '1 second' WHERE id=$1",[id])
      await greffe(staff,{id,operation:'souffle-clore-scrutin'})
      return (await pool().query('SELECT result FROM souffle_polls_v51 WHERE id=$1',[id])).rows[0].result
    }
    const vote = (id: string, actor: typeof peer, choix: string, quantite: string, mise=randomUUID()) =>
      play(actor,{id,operation:'souffle-voter',choix,quantite,mise})
    const agreement = (id: string, actor: typeof peer) => play(actor,{id,operation:'souffle-assentiment',accord:'oui'})
    const missing = randomUUID()
    await prepare(missing,'trois-voix')
    await open(missing)
    await pool().query("INSERT INTO eco_cycles(number,state) VALUES(96,'publié')")
    await pool().query("INSERT INTO aura_radiance_policies(version,thresholds) VALUES('recette-souffle',ARRAY[2,4,8,16,24])")
    await assert.rejects(transaction(db=>publishAuraRadiance(db,staff,96,'recette-souffle')),{code:'aura_scrutin_ouvert'})
    await assert.rejects(vote(missing,artist,'pour','1'),{code:'souffle_collège'})
    await assert.rejects(greffe(staff,{id:missing,operation:'souffle-clore-scrutin'}),{code:'souffle_scrutin'})
    const first = randomUUID()
    await vote(missing,peer,'pour','9',first)
    await vote(missing,peer,'pour','9',first)
    await assert.rejects(vote(missing,peer,'contre','1'),{code:'aura_option'})
    await vote(missing,scholar,'contre','1')
    const visible = async (person: string) => {
      const p=(await profile(pool(),person))!
      return new Response(await renderToReadableStream(createElement(SoufflePollDesk,{p}))).text()
    }
    assert.doesNotMatch(await visible(other.person),/Accord du Souffle/)
    assert.doesNotMatch(await visible(examiner.person),/Votre mise/)
    assert.match(await visible(peer.person),/Votre mise/)
    await agreement(missing,peer)
    await agreement(missing,scholar)
    assert.equal((await close(missing)).adopted,false)
    assert.equal((await auraBalance(pool(),peer,peer.person))!.total,11)

    const adopted=randomUUID()
    await prepare(adopted,'trois-voix')
    await open(adopted)
    await vote(adopted,peer,'pour','3')
    await vote(adopted,scholar,'abstention','0')
    for (const elector of [peer,scholar,examiner]) await agreement(adopted,elector)
    assert.equal((await close(adopted)).adopted,true)

    const conclave=randomUUID()
    await prepare(conclave,'conclave')
    await assert.rejects(open(conclave),{code:'souffle_candidat'})
    await play(artist,{id:conclave,operation:'souffle-candidature',accord:'oui'})
    await open(conclave)
    await assert.rejects(play(peer,{id:conclave,operation:'souffle-candidature',accord:'oui'}),{code:'souffle_candidat'})
    await vote(conclave,peer,artist.person,'2')
    await vote(conclave,artist,'abstention','0')
    await play(peer,{id:offices['siège_naera'],operation:'souffle-quitter',accord:'oui'})
    await assert.rejects(vote(conclave,peer,artist.person,'1'),{code:'souffle_collège'})
    assert.equal((await close(conclave)).elected,artist.person)
  } finally {
    await closeTestPool(pool())
    await cluster.stop()
  }
})
