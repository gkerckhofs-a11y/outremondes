import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { awardAura } from '../lib/aura'
import { auraPollPolicy } from '../lib/aura-votes'
import { snapshot } from '../lib/backup'
import { allowed, one, pool, rows, transaction, type Fields } from '../lib/db'
import { hasImperialOffice, imperialAppointmentAction } from '../lib/imperial-appointments'
import { politicalAction, settlePolitics } from '../lib/politics'
import { migrate } from '../lib/setup'
import { landFixture, makeFixtureActor, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Nomination impériale, serment, deux confirmations et fin de charge sans transfert de siège', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{ CAMPAIGN_KIND:'test', DATABASE_URL:cluster.url })
  delete process.env.OUTRECIEL_GOUVERNEMENT_RECETTE
  const db = pool()
  const act = (a: FixtureActor, document: string, operation: string, fields: Fields={}) =>
    transaction(c => imperialAppointmentAction(c,a,{ document,operation,...fields }))
  const record = (document: string) => one(db,`SELECT a.*, t.state decision,t.version
    FROM imperial_appointments a JOIN political_texts t ON t.id=a.document WHERE a.document=$1`,[document])
  try {
    await migrate()
    const f = await landFixture()
    const emperor=f.other, nominee=f.member
    const lords = await Promise.all(['varkhan','valdrenn','sereim'].map(h => makeFixtureActor(h,'Électeur '+h)))
    const guilds = [f.deputy,f.officer]
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'souverain')",[emperor.id])
    for (const [seat,actor] of [['varkhan',lords[0]],['valdrenn',lords[1]],['sereim',lords[2]],
      ['commerce',guilds[0]],['arts',guilds[1]]] as const)
      await db.query('UPDATE political_seats SET holder=$2 WHERE seat=$1',[seat,actor.id])
    const seats = await rows(db,'SELECT * FROM political_seats ORDER BY seat')
    const originalRoles = await rows(db,'SELECT * FROM mandates ORDER BY role,account')
    const chancellor = randomUUID()
    const propose = {office:'chancelier',titulaire:nominee.id,motif:'Assurer la continuité du Conseil impérial.'}
    await assert.rejects(act(emperor,chancellor,'nommer',propose),{code:'nomination'})
    process.env.OUTRECIEL_GOUVERNEMENT_RECETTE='1'
    await assert.rejects(act(f.staff,chancellor,'nommer',propose),{code:'nomination'})
    await act(emperor,chancellor,'nommer',propose)
    await act(emperor,chancellor,'nommer',propose)
    await assert.rejects(act(emperor,randomUUID(),'nommer',propose),{code:'nomination'})
    assert.equal((await record(chancellor))?.version,1)
    await assert.rejects(act(f.lord,chancellor,'accepter',{serment:'oui'}),{code:'nomination'})
    await assert.rejects(act(nominee,chancellor,'accepter'),{code:'nomination'})
    await act(nominee,chancellor,'accepter',{serment:'oui'})
    await assert.rejects(act(nominee,chancellor,'prendre-charge'),{code:'nomination'})
    await assert.rejects(act(emperor,chancellor,'ouvrir'),{code:'nomination'})
    await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    for(const voter of [...lords,...guilds])
      await transaction(c => awardAura(c,voter.person,10,'imperium-recette/'+voter.person,'Dotation de recette'))
    await act(emperor,chancellor,'ouvrir')
    const polls = await rows<{ id:string; constituency:string }>(db,'SELECT id,constituency FROM political_polls WHERE document=$1',[chancellor])
    assert.equal(polls.length,2)
    const lordPoll=polls.find(p=>p.constituency==='lords')!.id
    const guildPoll=polls.find(p=>p.constituency==='guildes')!.id
    assert.ok(await auraPollPolicy(db,lordPoll))
    assert.ok(await auraPollPolicy(db,guildPoll))
    await assert.rejects(act(emperor,chancellor,'retirer',{motif:'Retrait après ouverture.'}),{code:'nomination'})
    const cast=(a: FixtureActor,poll: string) => act(a,chancellor,'voter',{scrutin:poll,choix:'pour',mise:'1',mise_ref:randomUUID()})
    await assert.rejects(cast(lords[0],guildPoll),{code:'aura_électeur'})
    for (const voter of lords) await cast(voter,lordPoll)
    await db.query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[lordPoll])
    await transaction(settlePolitics)
    assert.equal((await record(chancellor))?.decision,'vote')
    await assert.rejects(act(nominee,chancellor,'prendre-charge'),{code:'nomination'})
    for (const voter of guilds) await cast(voter,guildPoll)
    await db.query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE id=$1",[guildPoll])
    await transaction(settlePolitics)
    assert.equal((await record(chancellor))?.decision,'ratifié')
    assert.equal(await allowed(db,nominee,'chancelier'),false)
    await act(nominee,chancellor,'prendre-charge')
    assert.equal(await hasImperialOffice(db,nominee,'chancelier'),true)
    assert.equal(await allowed(db,nominee,'chancelier'),true)
    await assert.rejects(transaction(c => politicalAction(c,f.staff,{operation:'charge',siege:'chancelier',motif:'Remplacement'})),{code:'politique'})
    assert.equal((await snapshot(db)).data.imperial_appointments.length,1)
    await act(nominee,chancellor,'demissionner',{motif:'Démission remise à la Couronne.'})
    assert.equal(await allowed(db,nominee,'chancelier'),false)
    assert.equal((await record(chancellor))?.state,'terminée')

    const argentier=randomUUID()
    await act(emperor,argentier,'nommer',{...propose,office:'argentier'})
    await act(nominee,argentier,'accepter',{serment:'oui'})
    await act(emperor,argentier,'ouvrir')
    await db.query("UPDATE political_polls SET closes_at=now()-interval '1 minute' WHERE document=$1 AND constituency='lords'",[argentier])
    await transaction(settlePolitics)
    assert.equal((await record(argentier))?.state,'rejetée')
    assert.equal((await one(db,"SELECT result FROM political_polls WHERE document=$1 AND constituency='guildes'",[argentier]))?.result,'caduc')
    const second=randomUUID()
    await act(emperor,second,'nommer',{...propose,office:'argentier'})
    assert.equal((await record(second))?.version,2)
    await act(nominee,second,'refuser')
    assert.equal((await record(second))?.state,'refusée')

    const herald=randomUUID()
    await act(emperor,herald,'nommer',{...propose,office:'heraut'})
    await act(nominee,herald,'accepter',{serment:'oui'})
    await act(nominee,herald,'prendre-charge')
    assert.equal(await hasImperialOffice(db,nominee,'heraut'),true)
    assert.equal((await rows(db,'SELECT * FROM political_polls WHERE document=$1',[herald])).length,0)
    assert.deepEqual(await rows(db,'SELECT * FROM political_seats ORDER BY seat'),seats)
    assert.deepEqual(await rows(db,'SELECT * FROM mandates ORDER BY role,account'),originalRoles)
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
