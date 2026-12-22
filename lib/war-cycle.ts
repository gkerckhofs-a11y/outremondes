import { officialDutiesEnabled, recordOfficialDuty } from './official-duty'
import { alliedSupport } from './house-assistance'
import { allocateSiegeAlloy,resolveSpecialOrders } from './war-special-orders'
import { captureCampaignFrame } from './campaign-replay'
import { transportNetwork } from './marches'
import { orbitalCycle, resolveOrbit, warAuraPassage } from './war-orbit'
import { recordCommanders,recordGlory } from './war-intelligence'
import { one, requireThat, rows, type Db } from './db'
import { activeMember, available, houseAccount, post, type Move } from './economy-ledger'
import {effectAtFreeze} from './encounter-effects'
import { cohortsEnabled, commandRight, isLord, localReason, warEnabled, warMap, type MapSite } from './war-command'
import { assignRetreats, battleVerdict, paidCount, resolveLand, type Army, type Order } from './war-resolver'
import { freezeWarAura } from './war-aura'
import { freezeWarRewardPlans, recordWarRewardFacts } from './war-rewards'
import { colonialPreparationValid, reconcileColonialAssaults } from './frontier-colony'

export async function registerLegion(db: Db, cycle: number, house: string, place: string, source: string) {
  if (await one(db, 'SELECT 1 FROM war_units WHERE source=$1', [source])) return
  const at = await one(db, 'SELECT id,house FROM war_groups WHERE place=$1', [place])
  requireThat(!at || at.house === house, 'station', 'Un autre groupe tient le lieu prévu.')
  if (at) requireThat(Number((await one(db, 'SELECT count(*) AS n FROM war_units WHERE army=$1 AND retired IS NULL', [at.id]))!.n) < 3, 'station', 'La garnison est complète.')
  const id = at?.id || 'garde-' + source
  if (!at) await db.query('INSERT INTO war_groups VALUES($1,$2,$3,$3)', [id, house, place])
  await db.query('INSERT INTO war_units(id,army,born,source) VALUES($1,$2,$3,$4)', ['légion-' + source, id, cycle, source])
}
export async function openWar(db: Db, cycle: number) {
  if (!await warEnabled(db)) return
  const imported: string[] = []
  const grants = await rows(db, `SELECT g.beneficiary AS house,a.details->>'planète' place FROM grants g JOIN acts a
    ON a.id::text=g.source AND a.kind='investiture' AND a.house=g.beneficiary
    JOIN war_sites s ON s.fief=a.details->>'planète' JOIN fiefs f ON f.id=s.fief
    WHERE g.kind='premier-fief' AND g.goods->>'légion'='1' AND f.holder=g.beneficiary AND f.controller=f.holder
    AND NOT EXISTS(SELECT FROM war_units u WHERE u.source='dotation-'||g.beneficiary) ORDER BY g.beneficiary`)
  for (const g of grants) {
    await registerLegion(db, cycle, g.house, g.place, 'dotation-' + g.house)
    imported.push(g.house)
  }
  for (const m of await rows(db, `SELECT m.house,old.mode AS previous FROM eco_modes m LEFT JOIN eco_modes old
    ON old.house=m.house AND old.cycle=m.cycle-1 WHERE m.cycle=$1 AND m.mode='Conservation' ORDER BY m.house`, [cycle])) {
    if (m.previous === 'Expansion') {
      await db.query(`INSERT INTO war_caps(house,maximum,squadrons) SELECT $1,count(u.id) FILTER(WHERE NOT g.orbital)::int,
        count(u.id) FILTER(WHERE g.orbital)::int FROM war_units u JOIN war_groups g ON g.id=u.army
        WHERE g.house=$1 AND u.retired IS NULL ON CONFLICT(house) DO UPDATE SET maximum=excluded.maximum,squadrons=excluded.squadrons`, [m.house])
    } else await db.query('INSERT INTO war_caps VALUES($1,1) ON CONFLICT DO NOTHING', [m.house])
  }
  return { dotations: imported }
}
export async function militaryProjectBlock(db: Db, house: string, fief: string, cycle: number, task: string, building: string, ownId?: string) {
  if (!await warEnabled(db) || !(await warMap(db, cycle)).some(s => s.id === fief && !s.protected)) return 'Ce fief ne participe pas à la campagne terrestre.'
  if (building !== task) return 'Modèle de projet militaire inconnu.'
  const mode = await one(db, 'SELECT mode FROM eco_modes WHERE cycle=$1 AND house=$2', [cycle, house])
  if (task === 'fortification') {
    if (mode?.mode !== 'Expansion') return 'La construction d’une fortification requiert le mode Expansion.'
    return await one(db, "SELECT 1 FROM eco_buildings WHERE fief=$1 AND kind='fortification'", [fief]) ? 'Une fortification existe déjà.' : ''
  }
  const station = await one(db, `SELECT g.house,count(u.id)::int size FROM war_groups g LEFT JOIN war_units u
    ON u.army=g.id AND u.retired IS NULL WHERE g.place=$1 GROUP BY g.id`, [fief])
  const queued = await one(db,`SELECT count(*)::int AS n FROM eco_projects
    WHERE cycle=$1 AND fief=$2 AND task='légion' AND state='exécuté' AND id IS DISTINCT FROM $3::uuid`,[cycle,fief,ownId||null])
  if ((station && station.house !== house) || (station?.size??0)+queued!.n >= 3) return 'La garnison ne peut pas recevoir cette légion.'
  if (mode?.mode !== 'Expansion') {
    const cap = await one(db, `SELECT c.maximum,(SELECT count(*) FROM war_units u JOIN war_groups g ON g.id=u.army
      WHERE g.house=c.house AND NOT g.orbital AND u.retired IS NULL)+(SELECT count(*) FROM eco_projects p
      WHERE p.cycle=$1 AND p.house=c.house AND p.task='légion' AND p.state='exécuté' AND p.id IS DISTINCT FROM $3::uuid) AS used
      FROM war_caps c WHERE house=$2`, [cycle, house, ownId || null])
    if (!cap || Number(cap.used) >= cap.maximum) return 'Le plafond de remplacement en Conservation est atteint.'
  }
  return ''
}

type Submitted = { army: string; issuer: string; command_revision: number; warrant_revision: number; revision: number; instructions: Order & { depot: string }; priority: number; submitted: Date; aura_cost: number|null }
type Funded = { amount: number; budget: number }
type Station = { id: string; house: string; place: string; depot: string; orbit?:string; orbital?:boolean }
async function maintainLegions(db: Db, cycle: number, bySite: Map<string, MapSite>, groups: Station[], commands: Map<string, Submitted>, authorised: Map<string, boolean>) {
  const { orbitId } = await transportNetwork(db)
  const previousBlocks = new Set((await rows(db,'SELECT fief FROM war_blockades WHERE cycle=$1',[cycle-1])).map(b=>b.fief))
  const sources = new Map<string, string>()
  for (const g of groups) {
    const choice = authorised.get(g.id) ? commands.get(g.id)?.instructions.depot : undefined
    const legal = (id: string) => {
      const s = bySite.get(id)
      return s && !s.protected && s.controller===g.house &&
        (s.holder===g.house || !g.orbital && s.frontier && id===g.place) &&
        (g.orbital ? orbitId(s.system)===g.orbit : s.system===bySite.get(g.place)?.system && (!previousBlocks.has(g.place) || id===g.place))
    }
    const defaultDepot=bySite.get(g.place)?.frontier && !legal(g.depot) ? g.place : g.depot
    const depot = choice && legal(choice) ? choice : defaultDepot
    if (legal(depot)) {
      sources.set(g.id, depot)
      if (depot !== g.depot) await db.query('UPDATE war_groups SET depot=$2 WHERE id=$1', [g.id, depot])
    }
  }
  const upkeep: { unité: string; groupe: string; payée: boolean; ration: boolean; impayés: number }[] = []
  const rations = new Set<string>()
  const v2=await cohortsEnabled(db,cycle)
  const units=await rows(db,`SELECT u.*,g.house,g.place,g.orbital,choice.release FROM war_units u JOIN war_groups g ON g.id=u.army
    LEFT JOIN war_upkeep_choices choice ON choice.unit=u.id AND choice.cycle=$1 AND ($2 OR g.orbital)
    AND EXISTS(SELECT FROM pro_players player JOIN titles title ON title.person=player.id AND title.house=g.house AND title.ended_at IS NULL
      WHERE player.account=choice.signer AND player.house=g.house)
    WHERE u.retired IS NULL AND g.id=ANY($3::text[]) ORDER BY coalesce(choice.priority,999),u.born,u.id`,[cycle,v2,groups.map(g=>g.id)])
  for (const u of units) {
    const n = bySite.get(u.place)!, depot = sources.get(u.army), owner = houseAccount(u.house)
    const ration = !u.orbital && n.holder === u.house && n.controller === u.house && !n.protected && ['Industriel', 'Minier rare'].includes(n.profile || '') && !rations.has(n.id)
    const paid = !u.release && (ration || Boolean(depot && await available(db, owner, 'V', depot) > 0)) && await available(db, owner, 'C') > 0
    if (ration && paid) rations.add(n.id)
    const moves: Move[] = paid ? [{ asset: 'C', units: 1, from: owner, to: 'puits:entretien' }] : []
    if (paid && !ration) moves.push({ asset: 'V', units: 1, fief: depot, from: owner, to: 'puits:entretien' })
    const arrears = paid ? 0 : u.arrears + 1
    await post(db, {
      id: 'entretien/' + cycle + '/' + u.id, cycle, kind: 'entretien', label: 'Entretien de légion',
      detail: { house: u.house, groupe: u.army, unité: u.id, dépôt: depot || null, paid, ration: paid && ration, impayés: arrears }
    }, moves)
    await db.query('UPDATE war_units SET arrears=$2,paid_at=$3,retired=$4 WHERE id=$1',
      [u.id, arrears, paid ? cycle : u.paid_at, !paid && (v2 || u.orbital) ? (u.release ? 'licenciement' : 'entretien insuffisant') : arrears === 2 ? 'deux impayés' : null])
    upkeep.push({ unité: u.id, groupe: u.army, payée: paid, ration: paid && ration, impayés: arrears })
  }
  const armies: Army[] = groups.map(g => ({
    id: g.id, house: g.house, origin: g.orbit || g.place, units: upkeep.filter(u => u.groupe === g.id && (v2 || g.orbital ? u.payée : u.impayés < 2))
      .map(u => ({ id: u.unité, paid: u.payée }))
  })).filter(g => g.units.length)
  return { sources, upkeep, armies, v2 }
}

export async function freezeWar(db: Db, cycle: number) {
  const { orbitId } = await transportNetwork(db)
  if (!await warEnabled(db)) return
  // Deux militaires distincts et deux rapports reconnus avant le gel.
  await db.query(`INSERT INTO military_readiness(cycle,army)
    SELECT d.cycle,d.army FROM military_duties d JOIN military_roster r ON r.id=d.person AND r.house=d.house
    JOIN pro_evidence e ON e.id=d.evidence AND e.person=d.person AND e.state='reconnue'
    JOIN war_groups g ON g.id=d.army AND g.house=d.house
    WHERE d.cycle=$1 AND d.approved_by IS NOT NULL AND NOT g.orbital
    GROUP BY d.cycle,d.army HAVING count(DISTINCT r.account)>=2 ON CONFLICT DO NOTHING`,[cycle])
  const permissions: Record<string, boolean> = {}
  const recognizesDuty = await officialDutiesEnabled(db)
  const terrain=await warMap(db,cycle)
  const submitted=await rows<Submitted>(db, 'SELECT * FROM war_orders WHERE cycle=$1 ORDER BY army', [cycle])
  for (const o of submitted) {
    const c = await commandRight(db, o.issuer, o.army, cycle)
    let valid=Boolean(c && c.revision === o.command_revision && c.warrant_revision === o.warrant_revision)
    if (valid && c && o.aura_cost) {
      valid=Boolean(await one(db,'SELECT 1 FROM war_units WHERE army=$1 AND retired IS NULL',[o.army]))
      const {target,carrier}=o.instructions
      if (valid && c.orbital && String(o.instructions.action)!=='bloquer')
        valid=Boolean(target && await warAuraPassage(db,cycle,o.army,target))
      if (valid && carrier) {
        const transport=submitted.find(p=>p.army===carrier && String(p.instructions.action)==='transporter' &&
          p.instructions.principal===o.army && p.instructions.target===target)
        const destination=terrain.find(s=>!s.protected && s.id===target)
        const passage=destination && orbitId(destination.system)
        const crew=transport && await commandRight(db,transport.issuer,carrier,cycle)
        valid=Boolean(crew && transport && crew.revision===transport.command_revision && crew.warrant_revision===transport.warrant_revision &&
          passage && await warAuraPassage(db,cycle,carrier,passage))
        if (valid && destination?.frontier) valid=await colonialPreparationValid(db,cycle,o.army,destination.id)
      }
      if (valid && !c.orbital && !carrier) {
        valid=!localReason(terrain,c.place,c.house,c.mode,o.instructions)
        const objective=terrain.find(s=>s.id===target)
        if (valid && o.instructions.action==='attaquer' && objective?.frontier)
          valid=await colonialPreparationValid(db,cycle,o.army,objective.id)
      }
    }
    permissions[o.army]=await freezeWarAura(db,cycle,o.army,valid)
    if (recognizesDuty && permissions[o.army] && c && await one(db,'SELECT 1 FROM war_units WHERE army=$1 AND retired IS NULL',[o.army])) {
      const signer = await activeMember(db,o.issuer)
      if (signer) await recordOfficialDuty(db,signer.id,await isLord(db,signer),'ordre militaire au gel',o.army,cycle)
    }
  }
  await freezeWarRewardPlans(db,cycle,permissions)
  if(await one(db,"SELECT 1 FROM individual_cycle_modules WHERE module='gloire' AND cycle=$1",[cycle])) await recordCommanders(db,cycle)
  for(const x of await effectAtFreeze(db,cycle)){
    const site=terrain.find(s=>s.id===x.site&&!s.protected)
    if(site)site.encounterEffect={kind:x.kind,army:x.army}
  }
  const departure = await captureCampaignFrame(db, cycle, false)
  await db.query('INSERT INTO war_freezes(cycle,terrain,permissions,public_departure) VALUES($1,$2,$3,$4)',
    [cycle, JSON.stringify(terrain), permissions, JSON.stringify(departure)])
}
export async function closeWar(db: Db, cycle: number, champions: ReadonlySet<string> = new Set()) {
  if (!await warEnabled(db)) return
  const seal = await one(db, 'SELECT terrain,permissions FROM war_freezes WHERE cycle=$1', [cycle])
  requireThat(seal, 'gel', 'Le greffe doit avoir gelé les ordres et le plateau.')
  const sites: MapSite[] = seal.terrain, bySite = new Map(sites.map(s => [s.id, s]))
  const groups = await rows<Station>(db, 'SELECT * FROM war_groups WHERE place IS NOT NULL ORDER BY id')
  const orbital = await orbitalCycle(db,cycle)
  const fleets = orbital ? await rows<{id:string;house:string;place:string;orbit:string;orbital:true;depot:string}>(db,'SELECT * FROM war_groups WHERE orbit IS NOT NULL ORDER BY id') : []
  const submitted = await rows<Submitted>(db, 'SELECT * FROM war_orders WHERE cycle=$1 ORDER BY priority,submitted,army', [cycle])
  const commands = new Map(submitted.map(o => [o.army, o]))
  const authorised = new Map<string, boolean>(Object.entries(seal.permissions))
  const { sources, upkeep, armies: maintainedForces, v2 } = await maintainLegions(db, cycle, bySite, [...groups,...fleets], commands, authorised)
  const fleetIds=new Set(fleets.map(g=>g.id))
  const armies=maintainedForces.filter(g=>!fleetIds.has(g.id))
  const byGroup = new Map(armies.map(g => [g.id, g])), funds = new Map<string, Funded>()
  const modes = new Map((await rows(db, 'SELECT house,mode FROM eco_modes WHERE cycle=$1', [cycle])).map(m => [m.house, m.mode]))
  for (const h of new Set(sites.map(s => s.controller).filter(Boolean).concat(maintainedForces.map(g => g.house)))) {
    const w = await one(db, 'SELECT credits FROM war_warrants WHERE cycle=$1 AND house=$2 AND active', [cycle, h])
    funds.set(h, { amount: await available(db, houseAccount(h), 'C'), budget: w?.credits || 0 })
  }
  function reserve(h: string, n: number, budget = true) {
    const f = funds.get(h)
    if (!f || f.amount < n || budget && f.budget < n) return false
    f.amount -= n
    if (budget) f.budget -= n
    return true
  }
  const maintained = new Set<string>(), retreat = new Map<string, string[]>(), quota = new Set<string>()
  for (const s of sites) if (s.controller && s.holder !== s.controller && (s.holder || s.frontier) && reserve(s.controller, 1, false)) maintained.add(s.id)
  const orbit=orbital ? await resolveOrbit(db,cycle,sites,fleets,maintainedForces.filter(g=>fleetIds.has(g.id)),armies,
    authorised,reserve,commands,modes,quota) : null
  for (const o of submitted) {
    const g = byGroup.get(o.army)
    if (!g || !authorised.get(g.id)) continue
    const choices = (o.instructions.retreats || []).map(k => {
      const s = bySite.get(k)
      return s && s.id !== g.origin && !s.protected && s.controller === g.house && s.system === bySite.get(g.origin)?.system ? k : ''
    })
    if (choices.some(Boolean) && reserve(g.house, 1)) retreat.set(g.id, choices)
  }
  const siegeStock=new Map<string,number>(),siegeDepots=new Map<string,string>()
  const orders: Record<string, Order> = {}, reasons = new Map<string, string>(), fees = new Map<string, number>()
  for (const o of submitted) {
    const g = byGroup.get(o.army), order = o.instructions
    let reason = !g || !paidCount(g) ? 'Aucune légion entretenue.' : !authorised.get(o.army)
      ? 'Ordre écarté au gel. Vérifiez le mandat et la mobilisation.' : ''
    if (g && !reason) {
      reason = order.carrier ? orbit?.actual.has(g.id) ? '' : 'Transport concordant indisponible.' : localReason(sites, g.origin, g.house, modes.get(g.house), order)
      const target = bySite.get(order.target || '')
      if (!reason && order.action === 'attaquer' && armies.some(p => p.origin === order.target && p.house === g.house)) reason = 'La cible est indisponible.'
      if (!reason && order.action==='attaquer' && target?.frontier && !await one(db,`SELECT 1 FROM frontier_colonies_v51
        WHERE requested_cycle=$1 AND army=$2 AND world=$3 AND state='préparée'`,[cycle,g.id,target.id]))
        reason='L’installation de la colonie n’est pas réservée.'
      if (!reason && order.action === 'soutenir') {
        const main = byGroup.get(order.principal || '')
        if (!main || main.id === g.id || bySite.get(main.origin)?.system !== target?.system) reason = 'Le soutien est sans destinataire admissible.'
        if(!reason && !await alliedSupport(db,cycle,g.id,g.house,main!.house))reason='L’accord de soutien de la Maison bénéficiaire manque.'
        if (!reason && order.side === 'attaque' && modes.get(g.house) === 'Conservation' && main!.house !== g.house &&
          (modes.get(main!.house) !== 'Expansion' || quota.has(g.house))) reason = 'Le soutien offensif dépasse les droits de Conservation.'
      }
      const works=order.action==='assiéger'?2:order.action==='réorganiser'&&order.detach?.length?1:0
      if(!reason && order.action==='assiéger') {
        const d=bySite.get(order.depot)
        if(!d || d.system!==bySite.get(g.origin)?.system || d.protected || d.holder!==g.house || d.controller!==g.house
          || (funds.get(g.house)?.amount??0)<2 || (funds.get(g.house)?.budget??0)<2
          || !await allocateSiegeAlloy(db,g.house,order.depot,siegeStock))reason='Le budget ou l’alliage du dépôt ne couvre pas le siège.'
        else siegeDepots.set(g.id,order.depot)
      }
      const mobilise = works+Number(!order.carrier && ['attaquer', 'soutenir', 'marcher'].includes(order.action))
      const occupation = Number(order.action === 'attaquer' && target?.holder !== g.house)
      if (!reason && !reserve(g.house, mobilise + occupation)) reason = 'Réserves ou enveloppe insuffisantes après entretien.'
      if (!reason) {
        orders[g.id] = { ...order, retreats: retreat.get(g.id) || [] }
        if (order.action === 'soutenir' && order.side === 'attaque' && modes.get(g.house) === 'Conservation' && byGroup.get(order.principal!)?.house !== g.house) quota.add(g.house)
        if (!order.carrier && (order.action === 'attaquer' || order.action === 'soutenir')) fees.set(g.id, 1)
      }
    }
    if (reason) reasons.set(o.army, reason)
  }
  for (const g of armies) if (!orders[g.id]) orders[g.id] = { action: 'tenir', retreats: retreat.get(g.id) || [] }
  // Même plafond que le champion. Aucun cumul, aucun bonus en soutien.
  const trained=await rows(db,'SELECT army FROM military_readiness WHERE cycle=$1 ORDER BY army',[cycle])
  const land = resolveLand(sites, armies, orders, new Set([...champions,...trained.map(t=>t.army)])), contested = new Set(land.held)
  if(orbit) {
    const dispatched=new Set(land.positions.filter(p=>orders[p.id]?.carrier && !contested.has(p.origin) &&
      (orders[p.id].action==='attaquer' || p.place===orders[p.id].target)).map(p=>p.id))
    await orbit.settle(dispatched)
  }
  const controlling = new Map(sites.map(s => [s.id, s.controller])), charges = new Map<string, number>()
  for (const [site, h] of Object.entries(land.captures)) {
    controlling.set(site, h)
    if (bySite.get(site)!.holder !== h) charges.set(site, 1)
  }
  const restored: string[] = []
  for (const s of sites) if (s.holder !== s.controller && s.controller && (s.holder || s.frontier) && !Object.hasOwn(land.captures, s.id)) {
    const still = land.positions.some(p => p.place === s.id && byGroup.get(p.id)!.house === s.controller &&
      byGroup.get(p.id)!.units.some(u => u.paid && p.units.includes(u.id)))
    if (still && maintained.has(s.id)) charges.set(s.id, 1)
    else { controlling.set(s.id, s.holder); restored.push(s.id) }
  }
  // A mixed group may leave unpaid units on the former occupation when its paid legions march.
  const residualPlaces = new Map(land.positions.filter(p => p.residual.length).map(p => [p.id, p.origin]))
  const stranded = land.positions.flatMap(p => {
    const house = byGroup.get(p.id)!.house
    if (p.place && restored.includes(p.place) && house !== controlling.get(p.place)) return [{ id: p.id, residual: false }]
    if (p.residual.length && restored.includes(p.origin) && house !== controlling.get(p.origin)) return [{ id: p.id, residual: true }]
    return []
  })
  const finalTaken = new Set([...land.positions.map(p => p.place), ...residualPlaces.values()].filter(Boolean))
  const initialTaken = new Set(armies.map(g => g.origin))
  const second = assignRetreats(stranded.map(p => ({ id: p.id, choices: retreat.get(p.id) || [] })), (id, dest) =>
    !finalTaken.has(dest) && !initialTaken.has(dest) && !contested.has(dest) && controlling.get(dest) === byGroup.get(id)!.house)
  const residualRetreats = new Set<string>()
  for (const d of stranded) {
    const p = land.positions.find(p => p.id === d.id)!, dest = second.get(p.id)
    if (d.residual) {
      if (dest) { residualPlaces.set(p.id, dest); residualRetreats.add(p.id) }
      else { p.dissolved.push(...p.residual); p.residual = []; residualPlaces.delete(p.id) }
    } else {
      p.place = dest || null; p.retreat = p.place
      if (!p.place) { p.dissolved.push(...p.units); p.units = [] }
    }
  }
  for (const [id, controller] of controlling) if (bySite.get(id)!.controller !== controller) {
    const start = bySite.get(id)!
    const applied = await db.query(`UPDATE fiefs SET controller=nullif($2,'') WHERE id=$1
      AND holder IS NOT DISTINCT FROM nullif($3,'') AND controller IS NOT DISTINCT FROM nullif($4,'')`,
      [id, controller, start.holder, start.controller])
    requireThat(applied.rowCount === 1, 'contrôle', 'Un titre ou contrôle du plateau gelé a changé depuis le gel.')
  }
  for (const [site, n] of charges) {
    const h = controlling.get(site)!
    await post(db, { id: 'occupation/' + cycle + '/' + site, cycle, kind: 'occupation', label: 'Occupation du fief', detail: { house: h, fief: site } },
      [{ asset: 'C', units: n, from: houseAccount(h), to: 'puits:occupation' }])
  }
  const works=await resolveSpecialOrders(db,cycle,armies,orders,land,bySite,controlling,sources,siegeDepots,fees,reasons)
  const reports = []
  for (const g of groups) {
    const p = land.positions.find(p => p.id === g.id), o = orders[g.id] || { action: 'tenir' }
    const steps = (fees.get(g.id) || 0) + Number(!o.carrier && o.action === 'marcher' && p?.place === o.target && !p?.retreat) + Number(Boolean(p?.retreat) || residualRetreats.has(g.id))
    if (steps) await post(db, {
      id: 'manœuvre/' + cycle + '/' + g.id, cycle, kind: 'manœuvre', label: 'Opérations terrestres',
      detail: { house: g.house, groupe: g.id, action: o.action }
    }, [{ asset: 'C', units: steps, from: houseAccount(g.house), to: 'puits:manœuvre' }])
    await db.query('UPDATE war_groups SET place=$2 WHERE id=$1', [g.id, p?.place || null])
    if (p?.lost.length) await db.query("UPDATE war_units SET retired='perte en bataille' WHERE id=ANY($1)", [p.lost])
    if (p?.dissolved.length) await db.query("UPDATE war_units SET retired='repli impossible' WHERE id=ANY($1)", [p.dissolved])
    if (p?.residual.length) {
      const id = 'réserve-' + cycle + '-' + g.id
      await db.query('INSERT INTO war_groups VALUES($1,$2,$3,$4)', [id, g.house, residualPlaces.get(g.id), sources.get(g.id) || g.depot])
      await db.query('UPDATE war_units SET army=$1 WHERE id=ANY($2)', [id, p.residual])
    }
    const battle = land.battles.find(b => b.defenders?.group === g.id || b.attackers.some(s => s.group === g.id))
    const result = {
      ordre: o.action, version: commands.get(g.id)?.revision || 0, motif: reasons.get(g.id) || works.get(g.id) || '', origine: g.place, position: p?.place || null,
      entretenues: upkeep.filter(x => x.groupe === g.id && x.payée).length, impayées: upkeep.filter(x => x.groupe === g.id && !x.payée).length,
      pertes: p?.lost.length || 0, dissoutes: (p?.dissolved.length || 0) + upkeep.filter(x => x.groupe === g.id && (v2 ? !x.payée : x.impayés === 2)).length,
      repli: p?.retreat || null, réserve: p?.residual.length ? residualPlaces.get(g.id) : null, mobilisation: steps, occupation: [...charges.keys()].filter(k => p?.place === k && controlling.get(k) === g.house).length, retenu: land.held.includes(g.place),
      soutien: o.action === 'soutenir' ? land.battles.some(b => [...b.attackers, b.defenders].some(s => s?.supports.includes(g.id))) : null,
      bataille: battle ? {
        type: battle.type, issue: battle.winner === g.id ? 'victoire' : battle.winner ? 'repoussé' : 'contrôle maintenu',
        ...(v2 ? { lieu:battle.site, verdict:battleVerdict(battle,g.id) } : {
        force: (battle.defenders?.group === g.id ? battle.defenders : battle.attackers.find(s => s.group === g.id))?.strength || 0,
        forcesAdverses: [...battle.attackers, battle.defenders].filter(s => s && s.group !== g.id).map(s => s!.strength) })
      } : null
    }
    await db.query('INSERT INTO war_reports VALUES($1,$2,$3,$4)', [cycle, g.id, g.house, result])
    reports.push({ groupe: g.id, house: g.house, ...result })
  }
  await reconcileColonialAssaults(db,cycle,land.captures,land.positions)
  await recordWarRewardFacts(db,cycle,'terre',land.battles,bySite,land.captures)
  if (orbit) await recordWarRewardFacts(db,cycle,'orbite',orbit.battles,bySite,{})
  const liberated=new Set(land.positions.filter(p=>p.place && bySite.get(p.place)?.ancestral===byGroup.get(p.id)?.house
    && bySite.get(p.place)?.holder===byGroup.get(p.id)?.house && bySite.get(p.place)?.controller!==controlling.get(p.place)
    && controlling.get(p.place!)===byGroup.get(p.id)?.house).map(p=>p.id))
  await recordGlory(db,cycle,[...land.battles,...(orbit?.battles??[])],liberated)
  const invalid = await one(db, `SELECT g.id FROM war_groups g LEFT JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    GROUP BY g.id HAVING count(u.id)>3 OR (g.place IS NULL AND g.orbit IS NULL)<>(count(u.id)=0) UNION ALL
    SELECT min(id) FROM war_groups WHERE place IS NOT NULL GROUP BY place HAVING count(*)>1 LIMIT 1`)
  requireThat(!invalid, 'plateau', 'Le plateau comporte une garnison incohérente.')
  const arrival = await captureCampaignFrame(db, cycle, true)
  await db.query('UPDATE war_freezes SET public_arrival=$2 WHERE cycle=$1', [cycle, JSON.stringify(arrival)])
  return { ...(orbit && { orbite: { batailles:orbit.battles, blocus:await rows(db,'SELECT fief,army FROM war_blockades WHERE cycle=$1 ORDER BY fief',[cycle]) } }), entretien: upkeep, terrain: land, restitutions: restored, rapports: reports }
}
