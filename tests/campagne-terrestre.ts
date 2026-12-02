import { randomUUID } from 'node:crypto'
import { one, pool, transaction, type Actor, type Fields } from '../lib/db'
import { commandRight, staffWar, warAction } from '../lib/war-command'
import { forecast, staffEconomy, type CycleStep } from '../lib/economy-cycle'

export const amber = 'essai-ambre', opal = 'essai-opale', a0 = 'essai-calcedoine', b0 = 'essai-opaline', a1 = 'essai-lilas', b1 = 'essai-cendre'
export const firstArmy = (h: string) => 'garde-dotation-' + h
export type FixtureActor = Actor & { person: string }
export async function makeFixtureActor(house: string, name: string, skills: string[] = []): Promise<FixtureActor> {
  const id = randomUUID(), person = randomUUID()
  await transaction(async db => {
    await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,$3,'-','recette',true,'test')", [id, id + '@example.test', name])
    await db.query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')", [id, house])
    await db.query("INSERT INTO people(id,account,house,state,skills,sheet) VALUES($1,$2,$3,'actif',$4,$5)", [person, id, house, skills, { nom: name }])
  })
  return { id, elevated: false, person }
}
/** Synthetic fiefs in a single invented system. Only ever called on a fresh isolated test database. */
export async function landFixture() {
  const db = pool()
  if (process.env.CAMPAIGN_KIND !== 'test' || !await one(db, "SELECT 1 FROM campaign WHERE kind='test'") || await one(db, 'SELECT 1 FROM accounts LIMIT 1'))
    throw new Error('Le scénario demande une base d’essai vierge.')
  await db.query("INSERT INTO houses(id,name,state,mode) VALUES($1,'Maison d’Ambre','reconnu','Expansion'),($2,'Maison d’Opale','reconnu','Conservation')", [amber, opal])
  const lord = await makeFixtureActor(amber, 'Lady Aurore'), other = await makeFixtureActor(opal, 'Lord Nadir')
  const officer = await makeFixtureActor(amber, 'Capitaine Astrée', ['COMMANDEMENT']), deputy = await makeFixtureActor(amber, 'Lieutenante Sélène', ['COMMANDEMENT'])
  const member = await makeFixtureActor(amber, 'Esmée'), staff = await makeFixtureActor(opal, 'Greffe de l’essai')
  staff.elevated = true
  await transaction(async c => {
    await c.query("INSERT INTO mandates(account,role) VALUES($1,'régie')", [staff.id])
    for (const [h, person, account, home, aux, homeName, auxName, profile] of [
      [amber, lord.person, lord.id, a0, a1, 'Calcédoine', 'Lilas', 'Industriel'], [opal, other.person, other.id, b0, b1, 'Opaline', 'Cendre', 'Agricole']]) {
      await c.query(`INSERT INTO fiefs(id,name,system_name,kind,holder,controller,ancestral) VALUES
        ($1,$2,'Système des Verrières','attribué',$3,$3,$3),($4,$5,'Système des Verrières','attribué',$3,$3,NULL)`, [home, homeName, h, aux, auxName])
      const act = await one(c, "INSERT INTO acts(house,kind,actor,details) VALUES($1,'investiture',$2,$3) RETURNING id", [h, staff.id, { planète: home }])
      const deed = await one(c, "INSERT INTO acts(house,kind,actor,details) VALUES($1,'reconnaissance',$2,'{}') RETURNING id", [h, staff.id])
      await c.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)', [h, person, deed!.id])
      await c.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('premier-fief',$1,$2,$3),('trésor',$1,$4,$5)",
        [h, { vivres: 4, alliages: 2, Nacre: 1, légion: 1 }, act!.id, { crédits: 8 }, deed!.id])
      for (const [id, p] of [[home, profile], [aux, 'Mixte']]) {
        await c.query("INSERT INTO eco_world_records VALUES($1,$2,now(),'Scénario des Verrières',$3)", [id, h, p])
        await staffWar(c, staff, { operation: 'site', source: 'Scénario des Verrières', fief: id })
      }
    }
  })
  return { lord, other, officer, deputy, member, staff }
}
export const simulate = (n: number, s: CycleStep) => transaction(db => forecast(db, n, s))
export async function publishStep(staff: Actor, n: number, step: CycleStep) {
  const report = await simulate(n, step)
  await transaction(db => staffEconomy(db, staff, { operation: step, cycle: String(n), empreinte: report.hash }))
  return report
}
export const freeze = (staff: Actor, n: number) => transaction(db => staffEconomy(db, staff, { operation: 'geler', cycle: String(n) }))
export const warrant = (staff: Actor, h: string, n: number, budget = 8) => transaction(db => staffWar(db, staff, { operation: 'mandat', cycle: String(n), source: 'Délibération du Conseil des Verrières', house: h, credits: String(budget) }))
export const appoint = (lord: Actor, officer: Actor, deputy: Actor, n = 1, v = 0) => transaction(db => warAction(db, lord,
  { operation: 'officiers', cycle: String(n), groupe: firstArmy(amber), version: String(v), officier: officer.id, suppleant: deputy.id }))
export const order = (actor: Actor, fields: Fields = {}) => transaction(db => warAction(db, actor,
  { operation: 'ordre', cycle: '1', groupe: firstArmy(amber), version: '0', ordre: 'attaquer', cible: b1, depot: a0, priorite: '100', ...fields }))
export const can = (actor: Actor, army: string, n: number) => commandRight(pool(), actor.id, army, n)
