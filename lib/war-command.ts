import {appointRecruits} from './war-recruitment'
import { operatingLoan } from './house-assistance'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import {representatives,representative} from './representation'
import { activeMember, available, economyTest, houseAccount, latestCycle, openForOrders } from './economy-ledger'
import type { Action, Order, Site } from './war-resolver'
import { prepareWarAura, releaseWarAura } from './war-aura'
import { prepareColonialAssault, replaceColonyPreparation } from './frontier-colony'

export const commandCandidates=async(db:Db,house:string)=>
  (await representatives(db,{house})).filter(p=>p.skills.includes('COMMANDEMENT'))

export const warEnabled = async (db: Db) => await economyTest(db) && Boolean(await one(db, 'SELECT 1 FROM war_sites LIMIT 1'))
export const cohortsEnabled = async (db: Db, cycle: number) => Boolean(await one(db,
  "SELECT 1 FROM individual_cycle_modules WHERE cycle=$1 AND module='cohortes'",[cycle]))
export type MapSite = Site & { name: string; profile: string | null; protected: boolean; frontier?: boolean }
export async function warMap(db: Db, cycle: number): Promise<MapSite[]> {
  return rows<MapSite>(db, `SELECT f.id,f.name,f.system_name AS system,coalesce(f.holder,'') AS holder,
    coalesce(f.controller,'') AS controller,f.ancestral,
    coalesce(w.profile,r.profile) profile,(f.kind IN ('fermé','protégé') OR f.reserved_for IS NOT NULL OR
      coalesce(w.opening<>'ouvert',false) AND c.world IS NULL OR (f.holder IS NULL OR f.controller IS NULL) AND c.world IS NULL) AS protected,
    (c.world IS NOT NULL AND f.holder IS NULL) AS frontier,
    CASE WHEN c.world IS NOT NULL AND f.holder IS NULL AND f.controller IS NULL THEN coalesce(d.strength,1) END AS "neutralResistance",
    EXISTS(SELECT FROM eco_buildings b WHERE b.fief=f.id AND b.kind='fortification' AND NOT b.damaged AND b.active_from<=$1) fort
    FROM war_sites s JOIN fiefs f ON s.fief=f.id LEFT JOIN welcome_worlds w ON w.fief=f.id
    LEFT JOIN eco_world_records r ON r.fief=f.id
    LEFT JOIN frontier_battle_charters_v51 c ON c.world=f.id
    LEFT JOIN LATERAL (SELECT strength FROM frontier_defences_v51 WHERE world=f.id ORDER BY revision DESC LIMIT 1) d ON true
    ORDER BY f.id`, [cycle])
}
export const isLord = async (db: Db, member: { id?: string; house?: string }) => Boolean(await one(db,
  'SELECT 1 FROM titles WHERE person=$1 AND house=$2 AND ended_at IS NULL', [member.id, member.house]))
export async function commandRight(db: Db, actor: string, army: string, cycle: number) {
  const member = await activeMember(db, actor)
  if (!member) return undefined
  const loan=await operatingLoan(db,cycle,army)
  if(loan && (member.house!==loan.receiver || actor!==loan.countersigner))return undefined
  const charge = await one(db, `SELECT g.house,g.place,g.orbit,g.orbital,g.depot,w.credits,w.decision,w.revision AS warrant_revision,c.officer,c.deputy,coalesce(c.revision,0) revision,
    m.mode FROM war_groups g JOIN war_warrants w ON w.house=g.house AND w.cycle=$2 AND w.active
    JOIN eco_modes m ON m.house=g.house AND m.cycle=w.cycle LEFT JOIN war_commands c ON c.army=g.id AND c.cycle=w.cycle
    WHERE g.id=$1 AND (g.place IS NOT NULL OR g.orbit IS NOT NULL) AND g.house=$3`, [army, cycle, loan?.giver??member.house])
  if (!charge) return undefined
  if(loan)return {...charge,loan:loan.id} as typeof charge
  if (await isLord(db, member) || member.skills.includes('COMMANDEMENT') && [charge.officer, charge.deputy].includes(actor)) return charge
}
export function localReason(sites: MapSite[], origin: string, house: string, mode: string, order: Order) {
  const here = sites.find(s => s.id === origin), to = sites.find(s => s.id === order.target)
  if (!here || here.protected) return 'La position de départ est indisponible.'
  if (order.action === 'tenir' || order.action === 'défendre') return ''
  if (!here.holder && here.controller) return 'La garnison d’un chantier assure sa défense jusqu’à l’investiture.'
  if (!to || here.system !== to.system || to.protected) return 'Choisissez un fief ouvert du même système.'
  if (!to.holder && !to.controller && !['attaquer','soutenir'].includes(order.action))
    return 'Un monde neutre se conquiert par un assaut autorisé.'
  if (order.action === 'soutenir') {
    if (!order.principal || !order.side || origin === to.id && order.side === 'attaque') return 'Précisez le groupe principal et son opération.'
    return ''
  }
  if (to.id === origin) return 'Choisissez un autre fief.'
  if(order.action==='assiéger' && !to.fort)return 'La cible doit posséder un bastion actif.'
  if(order.action==='réorganiser')return to.controller===house && to.holder===house?'':'La réorganisation demande un fief ami légitime.'
  if (order.action === 'marcher') return to.controller === house ? '' : 'La marche demande un lieu sous votre contrôle.'
  if (to.controller === house) return 'Votre Maison contrôle déjà ce fief.'
  return mode !== 'Expansion' && to.holder !== house ? 'En Conservation, seule la reprise de votre propre titre est permise.' : ''
}
const actions: Action[] = ['tenir', 'défendre', 'marcher', 'attaquer', 'soutenir']
function integer(value: string, min: number, max: number) {
  requireThat(/^\d+$/.test(value || '') && Number(value) >= min && Number(value) <= max, 'nombre', 'Nombre hors des limites indiquées.')
  return Number(value)
}
export async function staffWar(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Cette régie demande une campagne d’essai.')
  const last = await latestCycle(db)
  if (f.operation === 'site') {
    requireThat(!last || last.state === 'publié', 'cycle', 'Préparez la carte entre deux cycles.')
    const source = field(f, 'source', 300), site = await one(db, `SELECT f.id FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id
      WHERE f.id=$1 AND f.holder IS NOT NULL AND f.controller IS NOT NULL AND f.reserved_for IS NULL
      AND f.kind NOT IN ('fermé','protégé') AND coalesce(w.opening='ouvert',true)`, [f.fief])
    requireThat(site, 'carte', 'Ce fief doit disposer d’un titre et d’un contrôle attestés et être ouvert à l’essai.')
    await db.query('INSERT INTO war_sites VALUES($1,$2) ON CONFLICT DO NOTHING', [site.id, source])
  } else {
    requireThat(['mandat', 'retirer-mandat'].includes(f.operation), 'mandat', 'Action inconnue.')
    const n = await openForOrders(db, Number(f.cycle))
    requireThat(await warEnabled(db) && await one(db, 'SELECT 1 FROM eco_modes WHERE cycle=$1 AND house=$2', [n, f.house]), 'maison', 'Maison indisponible pour ce cycle.')
    if (f.operation === 'retirer-mandat') {
      await db.query('UPDATE war_warrants SET active=false,revision=revision+1,registrar=$3 WHERE cycle=$1 AND house=$2 AND active', [n, f.house, a.id])
    } else await db.query(`INSERT INTO war_warrants(cycle,house,decision,credits,registrar) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(cycle,house) DO UPDATE SET decision=excluded.decision,credits=excluded.credits,registrar=excluded.registrar,active=true,revision=war_warrants.revision+1
      WHERE NOT war_warrants.active OR (war_warrants.decision,war_warrants.credits) IS DISTINCT FROM (excluded.decision,excluded.credits)`,
      [n, f.house, field(f, 'source', 300), integer(f.credits, 0, 1000000), a.id])
    if(f.operation==='mandat')await appointRecruits(db,n,f.house)
    const obsolete=await rows<{army:string}>(db,`SELECT o.army FROM war_orders o JOIN war_groups g ON g.id=o.army
      JOIN war_warrants w ON w.house=g.house AND w.cycle=o.cycle
      WHERE o.cycle=$1 AND g.house=$2 AND o.aura_cost IS NOT NULL AND (NOT w.active OR w.revision<>o.warrant_revision)`,[n,f.house])
    for (const order of obsolete) await releaseWarAura(db,n,order.army)
  }
  await audit(db, a.id, 'guerres.' + f.operation, f.fief || f.house, 'Campagne d’essai')
}
export async function warAction(db: Db, a: Actor, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), member = await activeMember(db, a.id)
  requireThat(member && await warEnabled(db), 'campagne', 'Le conseil de guerre est indisponible.')
  const army = field(f, 'groupe', 200)
  if (f.operation === 'entretien' || f.operation === 'nommer') {
    requireThat(!await operatingLoan(db,n,army),'prêt','Cette formation est déjà engagée par un contrat de station.')
    requireThat(await isLord(db,member),'mandat','Seul le titulaire décide pour sa légion pendant ce cycle.')
    const group=await one(db,`SELECT id FROM war_groups WHERE id=$1 AND house=$2 AND ((place IS NOT NULL AND EXISTS(SELECT FROM individual_cycle_modules WHERE module='cohortes' AND cycle=$3)) OR (orbit IS NOT NULL AND EXISTS(SELECT FROM individual_cycle_modules WHERE module='orbite' AND cycle=$3)))`,[army,member.house,n])
    requireThat(group,'groupe','Légion indisponible.')
    if (f.operation==='nommer') {
      await db.query('UPDATE war_groups SET display_name=$2,description=coalesce($3,description) WHERE id=$1',[army,field(f,'nom',80),f.description===undefined?null:field(f,'description',600,false)])
    } else {
      const unit=await one(db,'SELECT id FROM war_units WHERE id=$1 AND army=$2 AND retired IS NULL',[f.unite,army])
      requireThat(unit && ['conserver','licencier'].includes(f.choix),'cohorte','Choisissez une cohorte active.')
      const previous=await one(db,'SELECT version FROM war_upkeep_choices WHERE cycle=$1 AND unit=$2',[n,unit.id])
      const version=integer(f.version,0,2147483646)
      requireThat(version===(previous?.version??0),'version','Le choix d’entretien a changé.')
      await db.query(`INSERT INTO war_upkeep_choices(cycle,unit,priority,release,signer,version) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(cycle,unit) DO UPDATE SET priority=excluded.priority,release=excluded.release,signer=excluded.signer,version=excluded.version`,
        [n,unit.id,integer(f.priorite,1,999),f.choix==='licencier',a.id,version+1])
    }
    await audit(db,a.id,'cohorte.'+f.operation,army)
    return
  }
  const right = await commandRight(db, a.id, army, n)
  requireThat(right, 'mandat', 'Un mandat de votre Maison et un commandement en cours sont requis.')
  if(right.loan)requireThat(['ordre','brouillon'].includes(f.operation) && ['tenir','défendre','soutenir'].includes(f.ordre),'prêt','Le contrat accorde des ordres sur place et conserve la propriété au prêteur.')
  if (f.operation === 'officiers') {
    requireThat(await isLord(db, member), 'titre', 'Cette désignation relève du titulaire de la Maison.')
    const ids = [f.officier, f.suppleant].filter(Boolean)
    requireThat(new Set(ids).size === ids.length, 'mandat', 'Choisissez deux personnes distinctes.')
    for (const id of ids) {
      requireThat(/^[a-f0-9-]{36}$/i.test(id), 'mandat', 'Officier invalide.')
      const m = await representative(db, id)
      requireThat(m && m.house === member.house && m.skills.includes('COMMANDEMENT'), 'mandat', 'Chaque officier doit détenir la compétence Commandement dans votre Maison.')
    }
    const rev = integer(f.version, 0, 2147483646)
    requireThat(right.revision === rev, 'version', 'Les charges ont changé. Relisez la nomination.')
    if((right.officer||null)===(f.officier||null)&&(right.deputy||null)===(f.suppleant||null))return
    await db.query(`INSERT INTO war_commands(cycle,army,officer,deputy) VALUES($1,$2,$3,$4)
      ON CONFLICT(cycle,army) DO UPDATE SET officer=excluded.officer,deputy=excluded.deputy,revision=war_commands.revision+1`,
      [n, army, f.officier || null, f.suppleant || null])
    await releaseWarAura(db,n,army)
    await audit(db,a.id,'guerres.commandement',army,'Cycle '+n)
    return
  }
  requireThat(!right.orbital && ['ordre','brouillon'].includes(f.operation), 'ordre', 'Action de commandement inconnue.')
  const sites = await warMap(db, n), here = sites.find(s => s.id === right.place)!
  const action = f.ordre as Action
  requireThat(actions.includes(action) || ['assiéger','réorganiser'].includes(action) && await cohortsEnabled(db,n), 'ordre', 'Ordre inconnu.')
  const order: Order = { action }
  if (['marcher', 'attaquer', 'soutenir','assiéger','réorganiser'].includes(action)) order.target = field(f, 'cible', 160)
  if(action==='réorganiser') {
    order.detach=(f.detacher||'').split(',').map(s=>s.trim()).filter(Boolean)
    const here=await rows(db,'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL',[army])
    requireThat(order.detach.length<=3 && new Set(order.detach).size===order.detach.length && order.detach.every(id=>here.some(u=>u.id===id)),'cohortes','Choisissez des cohortes distinctes de votre propre légion.')
  }
  if (action === 'soutenir') {
    order.principal = field(f, 'principal', 200)
    requireThat(order.principal !== army && ['attaque', 'défense'].includes(f.operation_principale), 'soutien', 'Désignez un autre groupe et son opération.')
    order.side = f.operation_principale as Order['side']
  }
  const reason = localReason(sites, right.place, right.house, right.mode, order)
  requireThat(!reason, 'ordre', reason)
  const choices = [f.repli1, f.repli2].filter(Boolean)
  requireThat(!(f.repli2 && !f.repli1) && new Set(choices).size === choices.length && choices.every(id => sites.some(s =>
    s.id === id && id !== here.id && s.system === here.system && s.controller === right.house && !s.protected)), 'repli', 'Choisissez jusqu’à deux lieux amis distincts dans l’ordre souhaité.')
  order.retreats = choices
  order.ranking = [...new Set((f.classement || '').split(',').map(s => s.trim()).filter(Boolean))]
  requireThat(order.ranking.length <= 20 && order.ranking.every(id => id.length <= 200), 'soutien', 'Classement trop long.')
  const depot = field(f, 'depot', 160, false)
  const eligible = sites.filter(s => s.system === here.system && !s.protected && s.controller === right.house &&
    (s.holder === right.house || s.frontier && s.id === here.id))
  requireThat(!eligible.length && !depot || eligible.some(s=>s.id===depot),
    'dépôt', 'Choisissez un dépôt légitime contrôlé dans le même système.')
  if(f.operation==='ordre' && action==='assiéger')requireThat(depot && await available(db,houseAccount(right.house),'A',depot)>=1,'alliages','Le siège demande un alliage dans le dépôt sélectionné.')
  const cost = (action==='assiéger'?2:action==='réorganiser'&&order.detach?.length?1:0) + Number(choices.length > 0) + Number(['marcher', 'attaquer', 'soutenir'].includes(action)) +
    Number(action === 'attaquer' && sites.find(s => s.id === order.target)?.holder !== right.house)
  const revision = integer(f.version, 0, 2147483646), priority = integer(f.priorite || '100', 1, 999)
  const prior = await one(db, 'SELECT revision FROM war_orders WHERE cycle=$1 AND army=$2', [n, army])
  requireThat((prior?.revision || 0) === revision, 'version', 'Une version plus récente a été scellée. Relisez-la avant de la remplacer.')
  if(f.operation==='brouillon'){
    await db.query(`INSERT INTO war_order_drafts(cycle,army,author,instructions,priority) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(cycle,army,author) DO UPDATE SET instructions=excluded.instructions,priority=excluded.priority,updated_at=now()`,
      [n,army,a.id,{...order,depot},priority])
    return
  }
  const aura=await prepareWarAura(db,n,army,order)
  await replaceColonyPreparation(db,n,army)
  requireThat(cost <= right.credits && cost <= await available(db, houseAccount(right.house), 'C'), 'fonds', 'Le budget ou la trésorerie ne couvre pas les réserves de cet ordre.')
  if (order.action==='attaquer' && sites.some(s=>s.id===order.target && s.frontier)) {
    requireThat(aura.cost,'aura-barème','Le coût de la mobilisation doit être fixé avant toute conquête d’un monde neutre.')
    await prepareColonialAssault(db,a,n,revision+1,army,right.house,order.target!,depot,cost)
  }
  await db.query(`INSERT INTO war_orders(cycle,army,revision,issuer,command_revision,warrant_revision,instructions,priority,aura_cost,aura_policy)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(cycle,army) DO UPDATE SET revision=excluded.revision,issuer=excluded.issuer,
    command_revision=excluded.command_revision,warrant_revision=excluded.warrant_revision,instructions=excluded.instructions,
    priority=excluded.priority,aura_cost=excluded.aura_cost,aura_policy=excluded.aura_policy`,
    [n, army, revision + 1, a.id, right.revision, right.warrant_revision, { ...order, depot }, priority,aura.cost,aura.version])
  await db.query('DELETE FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3',[n,army,a.id])
}
