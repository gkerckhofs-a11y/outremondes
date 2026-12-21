import {hazards,patrols} from './course-watch'
import {passages,passageQuote,routeRisk,corridorRisk} from './course-rules'
import { ransomEnabled } from './ransoms'
import { expireIncidents, rollIncident } from './corsairs'
import { chartedWorlds, publicWorlds } from './atlas'
import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { authority, available, economyTest, houseAccount, latestCycle, personalAccount, post } from './economy-ledger'
import { foundingNetwork, type GateNetwork } from './gate-network'
import { transportNetwork } from './marches'
import { defaultCivilTerms, individualModule, requireIndividualModule } from './individual-modules'
import { amount, guilds, hasMandate, payerFor, uuid, type Professional } from './professional'

type TravelParameters = Record<keyof typeof defaultCivilTerms, number>
type TravelState = 'devis' | 'en cours' | 'arrivé' | 'annulé'
type Journey = {
  id: string; person: string; origin: string; destination: string; route: string[];
  fare: number; minutes: number; payer_choice: string; payer: string;
  quote_cycle: number; quote_expires_at: Date; quote_live: boolean;
  state: TravelState; departure_cycle: number | null; departed_at: Date | null; arrives_at: Date | null; due: boolean; settled_at: Date | null;
}
type World = { id: string; name: string; system: string }
type Route = { key: string; systems: { id: string; name: string }[]; kind: 'local' | 'portes'; fare: number; minutes: number }

const porters = 'guilde:passeurs'
const escrow = (id: string) => 'séquestre:voyage-civil/' + id
const journeySql = `SELECT j.*,j.quote_expires_at>statement_timestamp() AS quote_live,
  coalesce(j.arrives_at<=statement_timestamp(),false) AS due FROM civil_journeys j`

async function traveller(db: Db, account: string) {
  return one<Professional>(db, 'SELECT * FROM civil_players WHERE account=$1', [account])
}

export async function civilPresence(db: Db, person: string) {
  const found = await one<{ world: string; trip: string | null; arrival: Date | null }>(db, `
    SELECT l.world,j.id AS trip,j.arrives_at AS arrival
    FROM civil_locations l LEFT JOIN civil_journeys j ON j.person=l.person AND j.state='en cours'
    WHERE l.person=$1`, [person])
  return {
    world: found && !found.trip ? found.world : null, enRoute: Boolean(found?.trip),
    arrivalAt: found?.arrival ?? null, tripId: found?.trip ?? null,
  }
}

const busyExpedition = (db: Db, person: string) =>
  one(db, "SELECT 1 FROM individual_expeditions WHERE person=$1 AND state='active'", [person])

async function knownWorlds(db: Db, network: GateNetwork, id?: string): Promise<World[]> {
  // Marches transport follows the same public register as both charts. No editorial
  // publication, recruitment permission or charter is granted by a journey.
  const worlds = network===foundingNetwork ? await publicWorlds(db,id) : await chartedWorlds(db,id)
  return worlds.filter(({ system }) => network.systemByName.has(system)).map(({ id, name, system }) => ({ id, name, system }))
}

function civilTerms(parameters: Record<string, unknown>): TravelParameters {
  const terms = { ...defaultCivilTerms, ...parameters }
  for (const key of ['tarifLocal','tarifPorte','minutesLocal','minutesPorte'] as const) {
    const value = terms[key]
    requireThat(typeof value === 'number' && Number.isSafeInteger(value) &&
      value >= 1 && value <= (key.startsWith('minutes') ? 99 : 20),
    'barème', 'Les paramètres de trajet de ce cycle sont indisponibles.')
  }
  return terms
}

export function civilQuoteTerms(terms: TravelParameters, crossings: number) {
  return {
    fare: crossings ? crossings * terms.tarifPorte : terms.tarifLocal,
    minutes: terms.minutesLocal + crossings * terms.minutesPorte,
  }
}

function routesBetween(network:GateNetwork, origin: World, destination: World, terms: TravelParameters): Route[] {
  if (origin.id === destination.id) return []
  const {shortestRoutes,systemById,orbitId}=network
  return shortestRoutes(orbitId(origin.system)!,orbitId(destination.system)!).map((route) => {
    const gates = route.length - 1
    return {
      key: route.join(','), systems: route.map((id) => ({ id, name: systemById.get(id)!.name })),
      kind: gates ? 'portes' : 'local', ...civilQuoteTerms(terms, gates),
    }
  })
}

/** Professional planner: uses the same published network and current tariff,
 * independent of the planner's own position. No ticket, balance or passenger
 * data are exposed by this projection. */
export async function passagePlanning(db:Db) {
  const active=await individualModule(db,'voyages')
  if(!active)return null
  const network=await transportNetwork(db),worlds=await knownWorlds(db,network)
  const terms=civilTerms(active.parameters)
  const routes=(from:string,to:string)=>{
    const origin=worlds.find(w=>w.id===from),destination=worlds.find(w=>w.id===to)
    return origin&&destination?routesBetween(network,origin,destination,terms):[]
  }
  return {cycle:active.cycle,worlds,routes}
}

async function currentRoute(db: Db, origin: string, destination: string, key: string, terms: TravelParameters) {
  const network=await transportNetwork(db)
  const [from] = await knownWorlds(db, network, origin)
  const [to] = await knownWorlds(db, network, destination)
  const route = from && to && routesBetween(network,from, to, terms).find((candidate) => candidate.key === key)
  requireThat(route, 'itinéraire', 'Choisissez un itinéraire reconnu entre deux mondes de l’Atlas.')
  return route
}

async function travelPayer(db: Db, a: Actor, p: Professional, choice: string) {
  if (!choice.startsWith('guilde:')) return payerFor(db, p, a, choice)
  const guild = choice.slice('guilde:'.length)
  requireThat(Object.hasOwn(guilds, guild) && await hasMandate(db, p.id, 'trésor-guilde', guild),
    'mandat', 'Un mandat en cours est requis pour engager la trésorerie de cette guilde.')
  return choice
}

async function payerChoices(db: Db, a: Actor, p: Professional) {
  const choices = [{ id: 'personnel', name: 'Bourse personnelle', available: await available(db, personalAccount(p.id), 'C') }]
  if (p.house && (await authority(db, a, p.house)).manage)
    choices.push({ id: 'maison', name: 'Trésorerie de la Maison', available: await available(db, houseAccount(p.house), 'C') })
  for (const [id, name] of Object.entries(guilds)) {
    if (await hasMandate(db, p.id, 'trésor-guilde', id))
      choices.push({ id: 'guilde:' + id, name, available: await available(db, 'guilde:' + id, 'C') })
  }
  return choices
}

async function chooseWorld(db: Db, actor: Actor, p: Professional, cycle: number, world: string) {
  const placed = await one<{ initial_world: string }>(db, 'SELECT initial_world FROM civil_locations WHERE person=$1 FOR UPDATE', [p.id])
  if (placed) {
    requireThat(placed.initial_world === world, 'localisation', 'Le premier monde de ce personnage a déjà été choisi.')
    return 'localisé' as const
  }
  await requireIndividualModule(db, 'voyages', cycle)
  requireThat((await knownWorlds(db, await transportNetwork(db), world)).length > 0, 'localisation', 'Choisissez un monde connu dans l’Atlas.')
  await db.query('INSERT INTO civil_locations(person,initial_world,world) VALUES($1,$2,$2)', [p.id, world])
  await audit(db, actor.id, 'voyage-civil.localiser', p.id, world)
  return 'localisé' as const
}

async function movement(db: Db, j: Pick<Journey, 'id' | 'fare' | 'payer'>, cycle: number | null,
  step: 'réserver' | 'régler' | 'rendre', actor?: string) {
  const from = step === 'réserver' ? j.payer : escrow(j.id)
  const to = step === 'réserver' ? escrow(j.id) : step === 'régler' ? porters : j.payer
  const balance = await available(db, from, 'C')
  if (step === 'réserver') requireThat(balance >= j.fare, 'provision', 'Le compte choisi ne couvre pas le trajet.')
  else requireThat(balance === j.fare, 'séquestre', 'La réserve de ce trajet doit être rapprochée du registre.')
  await post(db, {
    id: 'voyage-civil/' + j.id + '/' + step,
    cycle, actor, kind: 'voyage-civil-' + step, label: 'Voyage civil · ' + step,
    detail: { voyage: j.id, crédits: j.fare, compte: j.payer },
  }, [{ asset: 'C', units: j.fare, from, to }])
}

async function prepare(db: Db, actor: Actor, p: Professional, cycle: number, id: string,
  f: Fields, previous?: Journey): Promise<TravelState> {
  const destination = field(f, 'destination', 160), routeKey = field(f, 'itineraire', 250)
  const choice = field(f, 'compte', 80)
  if (previous) {
    requireThat(previous.quote_cycle === cycle && previous.destination === destination &&
      previous.route.join(',') === routeKey && previous.payer_choice === choice,
    'référence', 'Cette référence appartient à un autre trajet.')
    return previous.state
  }
  const settings = await requireIndividualModule(db, 'voyages', cycle)
  const presence = await civilPresence(db, p.id)
  requireThat(presence.world && !await busyExpedition(db, p.id), 'présence',
    'Choisissez un premier monde ou terminez l’activité en cours avant de préparer un trajet.')
  const route = await currentRoute(db, presence.world, destination, routeKey, civilTerms(settings.parameters))
  const payer = await travelPayer(db, actor, p, choice)
  const saved = await one(db, `INSERT INTO civil_journeys(id,person,origin,destination,route,fare,minutes,payer_choice,payer,quote_cycle,quote_expires_at)
    SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,c.number,c.ends FROM eco_cycles c
    WHERE c.number=$10 AND c.ends>statement_timestamp() RETURNING id`,
  [id, p.id, presence.world, destination, route.systems.map(({ id }) => id), route.fare, route.minutes, choice, payer, cycle])
  requireThat(saved, 'devis', 'Ce cycle ne reçoit plus de devis.')
  await audit(db, actor.id, 'voyage-civil.préparer', id)
  return 'devis'
}

async function depart(db: Db, actor: Actor, p: Professional, j: Journey, cycle: number, consent:boolean,acknowledged:boolean,choice:string): Promise<TravelState> {
  if (j.departure_cycle === cycle) return j.state
  requireThat(j.state === 'devis' && j.quote_live && j.quote_cycle === cycle, 'devis', 'Ce devis a expiré. Préparez un nouveau trajet.')
  const active = await requireIndividualModule(db, 'voyages', cycle)
  await (await import('./college-watch')).worldCheck(db,cycle,p.id,[j.origin,j.destination])
  const presence = await civilPresence(db, p.id)
  requireThat(presence.world === j.origin && !await busyExpedition(db, p.id), 'présence',
    'Le départ demande votre présence au monde prévu et la fin des activités en cours.')
  const route = await currentRoute(db, j.origin, j.destination, j.route.join(','), civilTerms(active.parameters))
  requireThat(route.fare === j.fare && route.minutes === j.minutes, 'devis', 'Les conditions ont changé. Préparez un nouveau trajet.')
  requireThat(await travelPayer(db, actor, p, j.payer_choice) === j.payer, 'mandat', 'Le compte autorisé pour ce devis a changé.')
  let plan=1
  if(j.route.length>1&&await individualModule(db,'corsaires',cycle)&&await ransomEnabled(db)){
    requireThat(acknowledged&&/^[0-4]$/.test(choice),'capture','Vérifiez votre formule de protection avant de partir.')
    plan=Number(choice)
    j.fare=passageQuote(plan,j.fare,routeRisk(j.route.length)).cost
    await db.query('UPDATE civil_journeys SET fare=$2 WHERE id=$1',[j.id,j.fare])
  }else requireThat(!acknowledged,'capture','Les conditions ont changé. Rechargez votre itinéraire.')
  await movement(db, j, cycle, 'réserver', actor.id)
  const started = await one(db, `UPDATE civil_journeys SET state='en cours',departure_cycle=$2,
    departed_at=statement_timestamp(),arrives_at=statement_timestamp()+make_interval(mins=>minutes)
    WHERE id=$1 AND state='devis' AND quote_expires_at>statement_timestamp() RETURNING id`,
  [j.id, cycle])
  requireThat(started, 'devis', 'Ce devis a expiré. Préparez un nouveau trajet.')
  await rollIncident(db,j,p,cycle,consent,acknowledged,plan)
  await audit(db, actor.id, 'voyage-civil.partir', j.id)
  return 'en cours'
}

async function arrive(db: Db, j: Journey, cycle: number | null) {
  await expireIncidents(db,cycle)
  if(await one(db,"SELECT 1 FROM corsair_incidents WHERE journey=$1 AND state<>'libéré'",[j.id]))return 'en cours' as const
  const moved = await one(db, `UPDATE civil_locations SET world=$2,updated_at=statement_timestamp()
    WHERE person=$1 AND world=$3 RETURNING person`, [j.person, j.destination, j.origin])
  requireThat(moved, 'présence', 'La position de départ ne correspond plus à ce voyage.')
  await movement(db, j, cycle, 'régler')
  await db.query(`UPDATE civil_journeys SET state='arrivé',settled_cycle=$2,settled_at=statement_timestamp()
    WHERE id=$1 AND state='en cours'`, [j.id, cycle])
  const person = await one<{ account: string | null }>(db, 'SELECT account FROM people WHERE id=$1', [j.person])
  if (person?.account) await notify(db, person.account, 'Votre voyage civil est arrivé à destination.')
  await (await import('./college-watch')).exposure(db,j.person,j.destination)
  await audit(db, null, 'voyage-civil.arriver', j.id)
  return 'arrivé' as const
}

const activeLedgerCycle = (row: Awaited<ReturnType<typeof latestCycle>>): number | null =>
  row?.state === 'publié' ? null : row?.number ?? null

export async function civilTravelAction(db: Db, a: Actor, f: Fields): Promise<TravelState | 'localisé'> {
  requireThat(await economyTest(db), 'campagne', 'Les voyages civils sont ouverts dans la campagne d’essai.')
  const p = await traveller(db, a.id)
  requireThat(p, 'personnage', 'Un personnage actif est nécessaire.')
  const cycle = amount(f.cycle, 2_147_483_647)
  requireThat(cycle > 0, 'cycle', 'Cette période de voyage est indisponible.')
  if (f.operation === 'se-localiser') return chooseWorld(db, a, p, cycle, field(f, 'monde', 160))
  requireThat(['préparer','confirmer','annuler','actualiser'].includes(f.operation), 'voyage', 'Choisissez une action de voyage.')
  const id = uuid(f.id).toLowerCase()
  const previous = await one<Journey>(db, journeySql + ' WHERE j.id=$1 FOR UPDATE OF j', [id])
  requireThat(!previous || previous.person === p.id, 'voyage', 'Ce voyage est indisponible.')
  if (f.operation === 'préparer') return prepare(db, a, p, cycle, id, f, previous)
  requireThat(previous, 'voyage', 'Ce voyage est indisponible.')
  if (f.operation === 'confirmer') return depart(db, a, p, previous, cycle, f.corsaires==='oui',f.corsaires==='chambre',f.protection??'1')
  if (previous.state === 'annulé' || previous.state === 'arrivé') return previous.state
  if (f.operation === 'actualiser' && (previous.state !== 'en cours' || !previous.due)) return previous.state
  const last = await latestCycle(db)
  requireThat(last, 'cycle', 'Cette période de voyage est indisponible.')
  const ledgerCycle = activeLedgerCycle(last)
  if (previous.state === 'en cours' && previous.due) return arrive(db, previous, ledgerCycle)
  if(previous.state==='en cours' && await one(db,"SELECT 1 FROM corsair_incidents WHERE journey=$1 AND state<>'libéré'",[id]))
    requireThat(false,'incident','Quittez d’abord la scène corsaire pour libérer les engagements.')
  if (previous.state === 'en cours') await movement(db, previous, ledgerCycle, 'rendre', a.id)
  await db.query(`UPDATE civil_journeys SET state='annulé',settled_cycle=$2,settled_at=statement_timestamp()
    WHERE id=$1`, [id, ledgerCycle])
  await audit(db, a.id, 'voyage-civil.annuler', id)
  return 'annulé'
}

export async function resolveCivilJourneys(db: Db, cycle: number | null) {
  if (!await economyTest(db)) return 0
  const last = await latestCycle(db)
  if (!last || activeLedgerCycle(last) !== cycle) return 0
  const due = await rows<Journey>(db, journeySql + ` WHERE j.state='en cours' AND j.arrives_at<=statement_timestamp()
    ORDER BY j.arrives_at,j.id FOR UPDATE OF j`)
  await expireIncidents(db,cycle)
  let settled=0
  for (const journey of due) if(await arrive(db,journey,cycle)==='arrivé') settled++
  return settled
}

async function travelContext(db: Db, a: Actor) {
  if (!await economyTest(db)) return null
  const p = await traveller(db, a.id), current = await latestCycle(db)
  if (!p) return null
  // Keep the personal atlas and position readable before the first economic cycle.
  // Cycle 0 is display-only: civilTravelAction rejects it, and canBook is false.
  const cycle: number = current?.number ?? 0
  const active = current ? await individualModule(db, 'voyages', cycle) : null
  const presence = await civilPresence(db, p.id)
  const busy = Boolean(await busyExpedition(db, p.id))
  const canBook = Boolean(active && !presence.enRoute && !busy)
  const network = await transportNetwork(db)
  const worlds = await knownWorlds(db,network)
  const origin = worlds.find(({ id }) => id === presence.world)
  return { p, cycle, active, presence, busy, canBook, worlds, origin, network }
}

// This private projection is read by Mon Nexus and the personal Atlas only.
export async function civilLocationSummary(db: Db, a: Actor) {
  const p = await traveller(db, a.id)
  if (!p) return null
  return (await one<{world:string; name:string; system:string; tripId:string|null; destinationName:string|null;
    departedAt:Date|null; arrivalAt:Date|null}>(db, `
    SELECT l.world,f.name,f.system_name AS system,j.id AS "tripId",d.name AS "destinationName",
      j.departed_at AS "departedAt",j.arrives_at AS "arrivalAt"
    FROM civil_locations l JOIN fiefs f ON f.id=l.world
    LEFT JOIN civil_journeys j ON j.person=l.person AND j.state='en cours'
    LEFT JOIN fiefs d ON d.id=j.destination
    WHERE l.person=$1`, [p.id])) ?? null
}

// Called under the campaign write lock; a due personal arrival uses exactly the
// existing ledger settlement, incident and notification checks.
export async function settleOwnCivilArrival(db: Db, a: Actor) {
  if (!await economyTest(db)) return
  const p = await traveller(db,a.id)
  if (!p) return
  const j = await one<Journey>(db, journeySql + " WHERE j.person=$1 AND j.state='en cours' AND j.arrives_at<=statement_timestamp() FOR UPDATE OF j", [p.id])
  if (!j) return
  const cycle=await latestCycle(db)
  if (cycle) await arrive(db,j,activeLedgerCycle(cycle))
}

export type TravelPreview = {
  origin: World | null
  worlds: (World & { routes: Omit<Route, 'key'>[] })[]
}

// Only the private planner gets a departure world and the currently offered
// routes. Quotes, balances, payer IDs and booking history never enter the map.
export async function civilTravelPreview(db: Db, a: Actor): Promise<TravelPreview | null> {
  const ctx = await travelContext(db, a)
  if (!ctx?.canBook || !ctx.active || (ctx.presence.world && !ctx.origin)) return null
  const { origin, worlds } = ctx
  const terms = civilTerms(ctx.active.parameters)
  return {
    origin: origin ?? null,
    worlds: worlds.map(world => ({
      ...world,
      routes: origin ? routesBetween(ctx.network,origin, world, terms).map(({ systems, kind, minutes, fare }) =>
        ({ systems, kind, minutes, fare })) : [],
    })),
  }
}

export async function civilTravelDesk(db: Db, a: Actor, destination?: string) {
  const ctx = await travelContext(db, a)
  if (!ctx) return null
  const { p, cycle, active, presence, busy, canBook, worlds, origin } = ctx
  const target = worlds.find(({ id }) => id === destination)
  const liveRoutes = canBook && origin && target && active ? routesBetween(ctx.network,origin, target, civilTerms(active.parameters)) : []
  const finance = canBook && presence.world ? await payerChoices(db, a, p) : []
  const stored = await rows<Journey>(db, journeySql + ' WHERE j.person=$1 ORDER BY j.quote_at DESC,j.id', [p.id])
  const worldNames = new Map(worlds.map(({ id, name }) => [id, name]))
  const danger=await hazards(db,cycle)
    const escort=await patrols(db,p.house,cycle)
  const support=await (await import('./relief-support')).reliefPatrols(db,p.id,cycle)
  const journeys = stored.map((j) => ({
    protections:passages.map((name,i)=>{
      const protectedRoute=support(j.destination,j.route)||j.route.some(id=>escort.has(id))
      const q=passageQuote(i,j.fare,corridorRisk(j.route,danger),[],false,protectedRoute)
      return name+' · '+q.cost+' C · risque pirate '+(q.thresholds[0]/100).toLocaleString('fr-BE')+' %'+(support(j.destination,j.route)?' · Escorte humanitaire':protectedRoute?' · Patrouille':'')
    }),
    routeLabels:j.route.map(id=>ctx.network.systemById.get(id)?.name??id),
    id: j.id, state: j.state, origin: j.origin, destination: j.destination, route: j.route, fare: j.fare, minutes: j.minutes,
    originName: worldNames.get(j.origin) ?? j.origin, destinationName: worldNames.get(j.destination) ?? j.destination,
    payer: j.payer_choice === 'personnel' ? 'Bourse personnelle' : j.payer_choice === 'maison' ? 'Trésorerie de la Maison'
      : guilds[j.payer_choice.slice('guilde:'.length)] || j.payer_choice,
    quoteExpiresAt: j.quote_expires_at, departedAt: j.departed_at, arriveAt: j.arrives_at, settledAt: j.settled_at,
    canConfirm: canBook && j.state === 'devis' && j.quote_live && j.quote_cycle === cycle && j.origin === presence.world,
    canCancel: (j.state === 'devis' && j.quote_live) || (j.state === 'en cours' && !j.due),
    readyToArrive: j.state === 'en cours' && j.due,
  }))
  return {
    corsairHistory:Boolean(await one(db,'SELECT 1 FROM corsair_incidents WHERE person=$1 LIMIT 1',[p.id])),
    sales:await ransomEnabled(db),corsairs:!!await individualModule(db,'corsaires',cycle),cycle, enabled: Boolean(active), canBook, expeditionActive: busy, presence, worlds, finance, routes: liveRoutes,
    quotes: journeys.filter((journey) => journey.state === 'devis'), journeys: journeys.filter((journey) => journey.state !== 'devis'),
  }
}

export type TravelMapState = NonNullable<Awaited<ReturnType<typeof civilTravelMap>>>
export async function civilTravelMap(db: Db, a: Actor) {
  const desk = await civilTravelDesk(db,a)
  if (!desk) return null
  const preview = await civilTravelPreview(db,a)
  const location = await civilLocationSummary(db,a)
  // Preserve the published viewing surface during a voyage or a closed cycle.
  // Route availability, finance and tickets are always derived from the actor.
  const ticket = (j:typeof desk.journeys[number]) => ({
    ...j, quoteExpiresAt:j.quoteExpiresAt?.toISOString()??null,
    departedAt:j.departedAt?.toISOString()??null, arriveAt:j.arriveAt?.toISOString()??null,
    settledAt:j.settledAt?.toISOString()??null
  })
  let canSurvey=false
  if(location&&!desk.presence.tripId&&await one(db,`
    SELECT 1 FROM marches_places m JOIN frontier_battle_charters_v51 c ON c.world=m.world
    WHERE m.world=$1 AND NOT m.initial AND c.discovery IS NOT NULL`,[location.world])){
    const {explorationDesk}=await import('./exploration')
    const report=await explorationDesk(db,a)
    const ids=report?.world===location.world?report?.sites.filter(s=>s.canStart).map(s=>s.id):[]
    if(ids?.length)canSurvey=!!await one(db,`SELECT 1 FROM unnest($1::uuid[]) AS candidates(id)
      WHERE NOT EXISTS(SELECT FROM individual_expeditions e WHERE e.site=candidates.id AND e.state='terminée')`,[ids])
  }
  const current = desk.journeys.find(j=>j.id===desk.presence.tripId)
  return {
    canSurvey, origin:preview?.origin ?? (location ? {id:location.world,name:location.name,system:location.system} : null),
    worlds:preview?.worlds ?? desk.worlds.map(w=>({...w,routes:[]})),
    canBook:desk.canBook && Boolean(preview),
    enabled:desk.enabled, expeditionActive:desk.expeditionActive, cycle:desk.cycle,
    finance:desk.finance, sales:desk.sales,corsairs:desk.corsairs, corsairHistory:desk.corsairHistory,
    current:current?ticket(current):null, quotes:desk.quotes.map(ticket),
    history:desk.journeys.filter(j=>j.id!==current?.id).map(ticket), serverNow:Date.now()
  }
}
