import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { nexusAction, nexusDesk, settleNexus } from '../lib/nexus'
import { NEXUS } from '../lib/nexus-rules'
import { migrate } from '../lib/setup'
import { landFixture, opal } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Le Nexus protège les virements rejoués et règle les minutes de stase sur PostgreSQL', async () => {
  const cluster = await startCluster()
  Object.assign(process.env, { DATABASE_URL: cluster.url, CAMPAIGN_KIND: 'test', OUTRECIEL_V51_LEGAL: '0' })
  const db = pool()
  const run = (actor: Actor, form: Fields) => transaction(client => nexusAction(client, actor, { reference: randomUUID(), ...form }))
  try {
    await migrate()
    const { lord: sender, other: recipient, staff } = await landFixture()
    await db.query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
    const renew = { operation: 'renouveler-qr' }
    await assert.rejects(run(recipient, renew), { code: 'nexus-ferme' })
    process.env.OUTRECIEL_NEXUS_V1 = '1'
    const desk = await transaction(client => nexusDesk(client, recipient, recipient.person))
    await transaction(client => awardAura(client, sender.person, 3, 'nexus/test/dotation', 'Dotation de recette'))
    const payment = { operation: 'virement', reference: randomUUID(), cible: desk.v.qr_token, devise: 'I', quantite: '2', confirmation: 'oui' }
    await Promise.all([run(sender, payment), run(sender, payment)])
    assert.equal((await auraBalance(db, sender, sender.person))?.available, 1)
    assert.equal((await auraBalance(db, recipient, recipient.person))?.available, 2)
    await assert.rejects(run(sender, { ...payment, quantite: '1' }), { code: 'nexus-reference' })
    await run(recipient, renew)
    await assert.rejects(run(sender, { ...payment, reference: randomUUID(), quantite: '1' }), { code: 'nexus-qr' })

    const event = randomUUID(), model = randomUUID(), mission = randomUUID()
    await db.query("INSERT INTO social_receptions(id,host,kind,title,invitation,starts_at) VALUES($1,$2,'aventure','Aventure de recette','',now())", [event, staff.id])
    await db.query("INSERT INTO gn_events(event,state,audience,admission,ends_at,house_scope) VALUES($1,'publié','cartons','directe',now()+interval '1 hour',$2)", [event, opal])
    await db.query("INSERT INTO gn_templates(id,title,brief,proof,source,kind,registrar) VALUES($1,'Mission de recette','','','','constat',$2)", [model, staff.id])
    await db.query("INSERT INTO gn_missions(id,event,model,applicant,proposal,guest,referee,consent,state,official) VALUES($1,$2,$3,$4,'',$4,$5,true,'ouverte',$5)", [mission, event, model, recipient.id, staff.id])
    await run(staff, { operation: 'autoriser-mission', mission, mortelle: 'oui', motif: 'Autorisation de recette' })
    await run(recipient, { operation: 'consentir-mission', mission, confirmation: 'oui' })
    await run(recipient, { operation: 'degats', mission, quantite: '3', confirmation: 'oui' })
    const start = (await one(db, 'SELECT began_at FROM nexus_stases WHERE person=$1', [recipient.person]))?.began_at as Date
    assert.ok(start)
    const deadline = start.getTime() + NEXUS.freeMinutes * NEXUS.minute
    await Promise.all([transaction(client => settleNexus(client, deadline)), transaction(client => settleNexus(client, deadline))])
    const stasis = await one(db, 'SELECT state,minutes,burned FROM nexus_stases WHERE person=$1', [recipient.person])
    assert.deepEqual(stasis, { state: 'expired', minutes: 5, burned: 2 })
    assert.equal((await auraBalance(db, recipient, recipient.person))?.available, 0)
  } finally {
    delete process.env.OUTRECIEL_NEXUS_V1
    await closeTestPool(db)
    await cluster.stop()
  }
})
