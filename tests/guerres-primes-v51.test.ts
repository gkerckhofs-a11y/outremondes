import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { auraBalance, awardAura } from '../lib/aura'
import { one, pool, transaction, type Fields } from '../lib/db'
import { houseAccount, post } from '../lib/economy-ledger'
import { migrate } from '../lib/setup'
import { warAuraAction } from '../lib/war-aura'
import { qualifyMilitaryReward, warRewardPlanAction } from '../lib/war-rewards'
import { a0, a1, amber, appoint, b0, b1, firstArmy, freeze, landFixture, opal, order, publishStep, simulate, warrant } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

let cluster: Awaited<ReturnType<typeof startCluster>>, f: Awaited<ReturnType<typeof landFixture>>
const army = firstArmy(amber)
const wallet = (p: typeof f.lord) => auraBalance(pool(), p, p.person)
const sign = (p: typeof f.lord, n: number, input: Fields = {}) => transaction(db => warRewardPlanAction(db, p, {
  cycle: String(n), groupe: army, ordre: '1', version: '0', operation: 'proposer', repartition: 'partage', accord: 'oui', ...input,
}))
const qualify = (p: typeof f.lord, fact: string, category: string) => transaction(db => qualifyMilitaryReward(db, p, {
  fait: fact, categorie: category, motif: 'Forces engagées et contrôle confirmé dans le rapport de clôture.',
}))

before(async () => {
  cluster = await startCluster()
  Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url })
  await migrate()
  f = await landFixture()
  await pool().query("UPDATE houses SET mode='Expansion' WHERE id=$1", [opal])
  await pool().query('INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)')
  await transaction(async db => {
    for (const p of [f.lord, f.other]) await awardAura(db, p.person, 8, 'recette/primes/' + p.person, 'Recette des primes')
  })
})
after(async () => { if (cluster) { await closeTestPool(pool()); await cluster.stop() } })

test('La prise sans opposition ne génère aucune prime, même avec une répartition signée', async () => {
  await publishStep(f.staff, 1, 'ouvrir')
  await warrant(f.staff, amber, 1)
  await appoint(f.lord, f.officer, f.deputy)
  await assert.rejects(sign(f.lord, 1), { code: 'mandat' })
  await pool().query("UPDATE aura_action_policies SET enabled=true WHERE code LIKE 'prime-%' OR code='mobilisation-offensive'")
  await order(f.lord, { cible: b1 })
  await sign(f.lord, 1)
  await assert.rejects(sign(f.deputy, 1, { operation: 'signer', version: '1' }), { code: 'mandat' })
  await sign(f.officer, 1, { operation: 'signer', version: '1' })
  await transaction(db => warAuraAction(db, f.lord, { operation: 'signer', accord: 'oui', groupe: army, cycle: '1', version: '1', points: '3' }))
  await freeze(f.staff, 1)
  await publishStep(f.staff, 1, 'publier')
  assert.equal((await one(pool(), 'SELECT place FROM war_groups WHERE id=$1', [army]))?.place, b1)
  assert.equal((await one(pool(), 'SELECT frozen FROM war_reward_plans_v51 WHERE cycle=1 AND army=$1', [army]))?.frozen, true)
  assert.equal(await one(pool(), 'SELECT id FROM war_reward_facts_v51 WHERE cycle=1'), undefined)
})

test('La Régie qualifie une défense publiée une seule fois et le point impair revient au général', async () => {
  await pool().query('UPDATE war_groups SET place=$2 WHERE id=$1', [army, a0])
  await publishStep(f.staff, 2, 'ouvrir')
  await warrant(f.staff, amber, 2)
  await warrant(f.staff, opal, 2)
  await appoint(f.lord, f.officer, f.deputy, 2)
  await order(f.lord, { cycle: '2', ordre: 'défendre' })
  await sign(f.lord, 2, { objectif: 'Tenir Calcédoine' })
  await order(f.lord, { cycle: '2', ordre: 'défendre', version: '1' })
  await assert.rejects(sign(f.officer, 2, { operation: 'signer', version: '1' }), { code: 'version' })
  await sign(f.lord, 2, { ordre: '2', version: '1', objectif: 'Maintenir le contrôle de Calcédoine' })
  await sign(f.officer, 2, { ordre: '2', operation: 'signer', version: '2' })
  const attacker = firstArmy(opal)
  await order(f.other, { cycle: '2', groupe: attacker, cible: a0, depot: b0 })
  await transaction(db => warAuraAction(db, f.other, { operation: 'signer', accord: 'oui', groupe: attacker, cycle: '2', version: '1', points: '3' }))
  await freeze(f.staff, 2)
  await assert.rejects(sign(f.lord, 2), { code: 'cycle' })
  await simulate(2, 'publier')
  assert.equal(await one(pool(), 'SELECT id FROM war_reward_facts_v51 WHERE cycle=2'), undefined)
  await publishStep(f.staff, 2, 'publier')
  const fact = await one(pool(), 'SELECT id,type FROM war_reward_facts_v51 WHERE cycle=2 AND army=$1', [army])
  assert.equal(fact?.type, 'défense')
  await assert.rejects(qualify(f.lord, fact!.id, 'défense'), { code: 'mandat_absent' })
  await assert.rejects(qualify(f.staff, fact!.id, 'majeure'), { code: 'résultat' })
  const balances = await Promise.all([wallet(f.lord), wallet(f.officer)])
  await pool().query('UPDATE accounts SET suspended=true WHERE id=$1', [f.officer.id])
  await assert.rejects(qualify(f.staff, fact!.id, 'défense'), { code: 'aura-bénéficiaire' })
  assert.equal((await wallet(f.lord))?.total, balances[0]!.total)
  await pool().query('UPDATE accounts SET suspended=false WHERE id=$1', [f.officer.id])
  const commands = await Promise.allSettled([qualify(f.staff, fact!.id, 'défense'), qualify(f.staff, fact!.id, 'défense')])
  assert.equal(commands.filter(c => c.status === 'fulfilled').length, 1)
  assert.equal((await wallet(f.lord))?.total, balances[0]!.total + 1)
  assert.equal((await wallet(f.officer))?.total, balances[1]!.total + 2)
})

test('Une victoire majeure sur objectif signé reste distincte d’une investiture et verse le partage 2–3', async () => {
  await publishStep(f.staff, 3, 'ouvrir')
  await pool().query('UPDATE fiefs SET controller=$2 WHERE id=$1', [a1, opal])
  const defender = firstArmy(opal)
  await pool().query('UPDATE war_groups SET place=$2 WHERE id=$1', [defender, a1])
  await pool().query(`INSERT INTO war_units(id,army,born,source) VALUES
    ('prime-renfort-1',$1,3,'prime-renfort-1'),('prime-renfort-2',$1,3,'prime-renfort-2'),
    ('prime-garde-opale',$2,3,'prime-garde-opale')`, [army, defender])
  await transaction(db => post(db, { id:'recette-primes-entretien', cycle:3, kind:'scénario', label:'Provision du scénario', detail:{} }, [
    {asset:'C',units:10,from:'source:scénario',to:houseAccount(amber)},
    {asset:'V',units:3,from:'source:scénario',to:houseAccount(amber),fief:a0},
  ]))
  await warrant(f.staff, amber, 3)
  await appoint(f.lord, f.officer, f.deputy, 3)
  await order(f.lord, { cycle: '3', cible: a1 })
  await sign(f.lord, 3, { objectif: 'Libérer le fief de Lilas avant la fin du cycle' })
  await sign(f.officer, 3, { operation: 'signer', version: '1' })
  await transaction(db => warAuraAction(db, f.lord, { operation:'signer', accord:'oui', groupe:army, cycle:'3', version:'1', points:'3' }))
  await freeze(f.staff, 3)
  await publishStep(f.staff, 3, 'publier')
  const fact = await one(pool(), 'SELECT id,type FROM war_reward_facts_v51 WHERE cycle=3 AND army=$1', [army])
  assert.equal(fact?.type, 'victoire')
  assert.equal((await one(pool(),'SELECT controller FROM fiefs WHERE id=$1',[a1]))?.controller, amber)
  await assert.rejects(qualify(f.staff, fact!.id, 'conquête'), { code:'résultat' })
  const balances = await Promise.all([wallet(f.lord), wallet(f.officer)])
  await qualify(f.staff, fact!.id, 'majeure')
  assert.equal((await wallet(f.lord))?.total, balances[0]!.total + 2)
  assert.equal((await wallet(f.officer))?.total, balances[1]!.total + 3)
})
