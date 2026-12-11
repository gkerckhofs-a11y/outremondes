import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { before, after, test } from 'node:test'
import pg from 'pg'
import { renderToStaticMarkup } from 'react-dom/server'
import { Today } from '../ui/player-home'
import { Library } from '../ui/public'
import { restore, snapshot } from '../lib/backup'
import { auraBalance, auraHistory, awardAura, awardCycleAura, decideAuraGift, offerAuraGift,
  reserveAura, resolveAura, transferAura } from '../lib/aura'
import { available, checkBooks, personalAccount } from '../lib/economy-ledger'
import { one, pool, rows, transaction } from '../lib/db'
import { politicalAction } from '../lib/politics'
import { migrate } from '../lib/setup'
import { landFixture } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>
let fixture: Awaited<ReturnType<typeof landFixture>>
before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  fixture = await landFixture()
})
after(async () => { if (cluster) { await closeTestPool(pool()); await cluster.stop() } })

test('Aura fermée par défaut, portefeuille privé et C indépendant', async () => {
  const { lord, member } = fixture
  assert.equal(await auraBalance(pool(), lord, lord.person), null)
  assert.doesNotMatch(renderToStaticMarkup(await Today({ a: lord })), /Ouvrir mon Nexus/)
  await assert.rejects(transaction(db => awardAura(db, lord.person, 5, 'initial/' + lord.person, 'Ouverture')),
    { code: 'aura_inactive' })
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  const credits = await available(pool(), personalAccount(lord.person), 'C')
  await transaction(db => awardAura(db, lord.person, 5, 'initial/' + lord.person, 'Ouverture'))
  await transaction(db => awardAura(db, lord.person, 5, 'initial/' + lord.person, 'Ouverture'))
  assert.deepEqual(await auraBalance(pool(), lord, lord.person), { total: 5, reserved: 0, available: 5, closed: false })
  const lordHome = renderToStaticMarkup(await Today({ a: lord }))
  const memberHome = renderToStaticMarkup(await Today({ a: member }))
  assert.match(lordHome, /<strong>5<\/strong> points d’Aura disponibles/)
  assert.match(memberHome, /<strong>0<\/strong> points d’Aura disponibles/)
  assert.match(lordHome, /href="\/jeu\/patrimoine">Ouvrir mon Nexus/)
  await assert.rejects(auraBalance(pool(), member, lord.person), { code: 'aura_accès' })
  assert.equal(await available(pool(), personalAccount(lord.person), 'C'), credits)
  assert.equal((await auraHistory(pool(), lord, lord.person)).length, 1)
})

test('Les deux recherches connectées trouvent le verset exact seulement quand l’édition de recette est ouverte', async () => {
  const previous = process.env.OUTRECIEL_V51_EDITORIAL
  const page = async (global: boolean) => renderToStaticMarkup(await Library({
    path: ['bibliotheque'], q: { q: 'profaner' }, a: fixture.lord, global,
  }))
  try {
    delete process.env.OUTRECIEL_V51_EDITORIAL
    assert.doesNotMatch(await page(false), /ecritures#ilyr-2-1/)
    process.env.OUTRECIEL_V51_EDITORIAL = '1'
    assert.match(await page(false), /ecritures#ilyr-2-1/)
    assert.match(await page(true), /ecritures\?recherche=profaner#ilyr-2-1/)
    const publicPage = renderToStaticMarkup(await Library({
      path: ['bibliotheque','mondes'], q: { q: 'profaner' }, a: null,
    }))
    assert.doesNotMatch(publicPage, /ecritures\?recherche=profaner|ilyr-2-1/)
  } finally {
    if (previous === undefined) delete process.env.OUTRECIEL_V51_EDITORIAL
    else process.env.OUTRECIEL_V51_EDITORIAL = previous
  }
})

test('Transferts concurrents atomiques et idempotents, références incompatibles refusées', async () => {
  const { lord, member, deputy } = fixture
  const results = await Promise.allSettled(Array.from({ length: 3 }, () =>
    transaction(db => transferAura(db, lord, lord.person, member.person, 2, randomUUID()))))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 2)
  assert.equal(results.filter(r => r.status === 'rejected' && r.reason.code === 'aura_insuffisante').length, 1)
  assert.equal((await auraBalance(pool(), lord, lord.person))?.available, 1)
  assert.equal((await auraBalance(pool(), member, member.person))?.available, 4)
  const ref = randomUUID()
  await transaction(db => transferAura(db, lord, lord.person, deputy.person, 1, ref))
  await transaction(db => transferAura(db, lord, lord.person, deputy.person, 1, ref))
  await assert.rejects(transaction(db => transferAura(db, lord, lord.person, member.person, 1, ref)),
    { code: 'aura_référence' })
  assert.equal((await auraBalance(pool(), deputy, deputy.person))?.total, 1)
  assert.equal((await auraBalance(pool(), lord, lord.person))?.available, 0)
  await checkBooks(pool(), 1)
})

test('Réservation bloquante, annulation et engagement irréversible sans remboursement', async () => {
  const { member, deputy } = fixture
  const first = randomUUID(), second = randomUUID()
  await transaction(db => reserveAura(db, member, member.person, 3, 'expédition', first))
  await transaction(db => reserveAura(db, member, member.person, 3, 'expédition', first))
  assert.deepEqual(await auraBalance(pool(), member, member.person),
    { total: 4, reserved: 3, available: 1, closed: false })
  await assert.rejects(transaction(db => transferAura(db, member, member.person, deputy.person, 2, randomUUID())),
    { code: 'aura_insuffisante' })
  await transaction(db => resolveAura(db, member, member.person, first, 'released'))
  await transaction(db => reserveAura(db, member, member.person, 3, 'expédition', second))
  await transaction(db => resolveAura(db, member, member.person, second, 'committed'))
  await transaction(db => resolveAura(db, member, member.person, second, 'committed'))
  await assert.rejects(transaction(db => resolveAura(db, member, member.person, second, 'released')),
    { code: 'aura_engagée' })
  assert.deepEqual(await auraBalance(pool(), member, member.person),
    { total: 1, reserved: 0, available: 1, closed: false })
  assert.equal((await rows(pool(), "SELECT * FROM eco_moves WHERE resource='I' AND credit='puits:aura'")).length, 1)
  await checkBooks(pool(), 1)
})

test('Dotation du cycle unique pour les personnages actifs, sans titre de noblesse', async () => {
  await pool().query("INSERT INTO eco_cycles(number,state) VALUES(90,'publié')")
  const first = await transaction(db => awardCycleAura(db, 90))
  const second = await transaction(db => awardCycleAura(db, 90))
  assert.equal(first, second)
  assert.ok(first > 0)
  const grants = await rows(pool(), "SELECT * FROM eco_operations WHERE kind='aura-attribution' AND cycle=90")
  assert.equal(grants.length, first)
  assert.equal((await one(pool(), 'SELECT enabled FROM aura_settings WHERE singleton'))?.enabled, true)
})

test('Missive avec don : réserve puis acceptation, refus ou retrait sans accès tiers', async () => {
  const { deputy, member, lord } = fixture
  await transaction(db => awardAura(db, deputy.person, 9, 'rencontre/' + deputy.person, 'Rencontre attestée'))
  const letter = async (id: string) => pool().query(
    'INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,$4,$5)',
    [id, deputy.id, member.id, 'Une proposition', 'Je vous confie mon Aura.'])
  const accepted = randomUUID()
  await letter(accepted)
  await transaction(db => offerAuraGift(db, deputy, deputy.person, member.person, accepted, 4))
  await assert.rejects(transaction(db => decideAuraGift(db, lord, accepted, 'accepted')), { code: 'aura_accès' })
  const availableBefore = (await auraBalance(pool(), deputy, deputy.person))!.available
  await assert.rejects(transaction(db => transferAura(db, deputy, deputy.person, lord.person,
    availableBefore + 1, randomUUID())), { code: 'aura_insuffisante' })
  await transaction(db => decideAuraGift(db, member, accepted, 'accepted'))
  await transaction(db => decideAuraGift(db, member, accepted, 'accepted'))
  await assert.rejects(transaction(db => decideAuraGift(db, deputy, accepted, 'cancelled')),
    { code: 'aura_don_résolu' })
  assert.equal((await one(pool(), 'SELECT state FROM aura_gifts WHERE message=$1', [accepted]))?.state, 'accepted')
  const declined = randomUUID()
  await letter(declined)
  await transaction(db => offerAuraGift(db, deputy, deputy.person, member.person, declined, 2))
  await transaction(db => decideAuraGift(db, member, declined, 'refused'))
  const withdrawn = randomUUID()
  await letter(withdrawn)
  await transaction(db => offerAuraGift(db, deputy, deputy.person, member.person, withdrawn, 2))
  await transaction(db => decideAuraGift(db, deputy, withdrawn, 'cancelled'))
  const hidden = randomUUID()
  await letter(hidden)
  await transaction(db => offerAuraGift(db, deputy, deputy.person, member.person, hidden, 1))
  await pool().query('UPDATE political_messages SET hidden=true WHERE id=$1', [hidden])
  await assert.rejects(transaction(db => decideAuraGift(db, member, hidden, 'accepted')),
    { code: 'aura_missive' })
  await transaction(db => decideAuraGift(db, deputy, hidden, 'cancelled'))
  assert.equal((await auraBalance(pool(), deputy, deputy.person))?.reserved, 0)
  await checkBooks(pool(), 90)
})

test('La missive exige la confirmation explicite du don avant réservation', async () => {
  const { deputy, member } = fixture
  const document = randomUUID()
  const form = { operation:'message', document, canal:'lettre', destinataire:member.id,
    titre:'Soutien', texte:'Je vous propose ce don.', aura:'1' }
  await assert.rejects(transaction(db => politicalAction(db,deputy,form)), { code:'politique' })
  assert.equal(await one(pool(),'SELECT 1 FROM political_messages WHERE id=$1',[document]),undefined)
  await transaction(db => politicalAction(db,deputy,{...form,confirmation_aura:'oui'}))
  assert.equal((await one(pool(),'SELECT amount,state FROM aura_gifts WHERE message=$1',[document]))?.amount,1)
})

test('Sauvegarde et restauration conservent le registre I et les dons sans refaire de dotation', async () => {
  const copy = await snapshot(pool())
  const restored = await startCluster()
  const destination = new pg.Pool({ connectionString: restored.url })
  try {
    await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const name of (await readdir('migrations')).filter(n => n.endsWith('.sql')).sort()) {
      await destination.query(await readFile('migrations/' + name, 'utf8'))
      await destination.query('INSERT INTO migrations(name) VALUES($1)', [name])
    }
    await destination.query("INSERT INTO campaign(kind) VALUES('test')")
    await restore(destination, copy)
    const roundtrip = await snapshot(destination)
    for (const table of ['aura_settings','aura_wallets','aura_reservations','aura_gifts','eco_operations','eco_moves'])
      assert.deepEqual(roundtrip.data[table], copy.data[table], table)
  } finally {
    await closeTestPool(destination)
    await restored.stop()
  }
})

test('La base refuse toute coexistence de PA actifs et d’Aura ouverte', async () => {
  await assert.rejects(pool().query(`INSERT INTO individual_module_settings(module,enabled,parameters,updated_by)
    VALUES('pa',true,'{}',$1)`,[fixture.staff.id]),/PA ne peuvent être ouverts/)
  await pool().query('UPDATE aura_settings SET enabled=false')
  await pool().query(`INSERT INTO individual_module_settings(module,enabled,parameters,updated_by)
    VALUES('pa',true,'{}',$1)`,[fixture.staff.id])
  await assert.rejects(pool().query('UPDATE aura_settings SET enabled=true'),/Fermez les PA/)
  await pool().query("UPDATE individual_module_settings SET enabled=false WHERE module='pa'")
  await pool().query('UPDATE aura_settings SET enabled=true')
  await pool().query('UPDATE aura_settings SET enabled=false')
  await pool().query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(91,'ouvert',now()-interval '1 day',now()+interval '1 day')")
  await pool().query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(91,'pa','{}')")
  await assert.rejects(pool().query('UPDATE aura_settings SET enabled=true'),/Fermez les PA/)
  await pool().query("DELETE FROM individual_cycle_modules WHERE cycle=91 AND module='pa'")
  await pool().query('UPDATE aura_settings SET enabled=true')
})

test('Les ateliers, explorations et renseignements sont compatibles avec Aura ; les engagements PA bloquent la bascule', async () => {
  await pool().query('UPDATE aura_settings SET enabled=false')
  await pool().query(`INSERT INTO individual_module_settings(module,enabled,parameters,updated_by)
    VALUES('ateliers',true,'{}',$1)`, [fixture.staff.id])
  await pool().query('UPDATE aura_settings SET enabled=true')
  await pool().query('UPDATE aura_settings SET enabled=false')
  await pool().query("UPDATE individual_module_settings SET enabled=false WHERE module='ateliers'")
  await pool().query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(91,'renseignement','{}')")
  await pool().query('UPDATE aura_settings SET enabled=true')
  await pool().query('UPDATE aura_settings SET enabled=false')
  await pool().query("DELETE FROM individual_cycle_modules WHERE cycle=91 AND module='renseignement'")
  const ref = randomUUID()
  await pool().query(`INSERT INTO pro_slots(cycle,person,kind,ref,state,pa_cost)
    VALUES(91,$1,'analyse',$2,'réservée',1)`, [fixture.lord.person, ref])
  await assert.rejects(pool().query('UPDATE aura_settings SET enabled=true'), /parcours qui en dépendent/)
  await pool().query("UPDATE pro_slots SET state='libérée' WHERE cycle=91 AND ref=$1",[ref])
  const unpriced = randomUUID()
  await pool().query("INSERT INTO pro_slots(cycle,person,kind,ref,state) VALUES(91,$1,'recherche',$2,'réservée')",
    [fixture.lord.person,unpriced])
  await assert.rejects(pool().query('UPDATE aura_settings SET enabled=true'), /parcours qui en dépendent/)
  await pool().query("UPDATE pro_slots SET state='libérée' WHERE cycle=91 AND ref=$1",[unpriced])
  await pool().query('UPDATE aura_settings SET enabled=true')
  await pool().query(`INSERT INTO individual_module_settings(module,enabled,parameters,updated_by)
    VALUES('renseignement',true,'{}',$1)`,[fixture.staff.id])
  await pool().query("UPDATE individual_module_settings SET enabled=false WHERE module='renseignement'")
  await assert.rejects(pool().query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(91,'pa','{}')"),
    /PA ne peuvent être ouverts/)
  await pool().query("INSERT INTO individual_cycle_modules(cycle,module,parameters) VALUES(90,'pa','{}')")
  await pool().query('UPDATE aura_settings SET enabled=false')
  const legacy=randomUUID()
  await pool().query(`INSERT INTO pro_slots(cycle,person,kind,ref,state,pa_cost)
    VALUES(90,$1,'commande',$2,'réservée',1)`,[fixture.lord.person,legacy])
  await pool().query("INSERT INTO craft_orders(id,cycle,person,state) VALUES($1,90,$2,'préparé')",
    [legacy,fixture.lord.person])
  await assert.rejects(pool().query('UPDATE aura_settings SET enabled=true'),/parcours qui en dépendent/)
  await pool().query("UPDATE craft_orders SET state='annulé' WHERE id=$1",[legacy])
  await pool().query("UPDATE pro_slots SET state='libérée' WHERE ref=$1",[legacy])
  await pool().query('UPDATE aura_settings SET enabled=true')
})
