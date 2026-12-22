import { alliedSupport } from './house-assistance'
import { allowed, audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, available, houseAccount, openForOrders, post, type Move } from './economy-ledger'
import { transportNetwork } from './marches'
import { commandRight, isLord, type MapSite } from './war-command'
import { prepareWarAura } from './war-aura'
import { prepareColonialAssault, replaceColonyPreparation } from './frontier-colony'
import { resolveLand, battleVerdict, type Army, type Order, type Site } from './war-resolver'

export const porters = 'guilde:passeurs'
export const orbitalCycle = async (db: Db, n: number) => Boolean(await one(db,
  "SELECT 1 FROM individual_cycle_modules WHERE cycle=$1 AND module='orbite'", [n]))

export type NavalAction = 'tenir' | 'défendre' | 'naviguer' | 'attaquer' | 'soutenir' | 'transporter' | 'bloquer' | 'réorganiser'
export type NavalOrder = { action: NavalAction; detach?:string[]; target: string; principal?: string; side?: 'attaque'|'défense'; retreats: string[] }
type Vessel = {id:string;house:string;orbit:string;depot:string}
type Sealed = {army:string;instructions:NavalOrder;priority:number;revision:number}
type Passage = {army:string;origin:string;destination:string;depot:string}

export async function warAuraPassage(db:Db,cycle:number,fleet:string,destination:string) {
  const { adjacent } = await transportNetwork(db)
  const passage=await one<Passage>(db,`SELECT p.* FROM war_passages p JOIN war_groups g ON g.id=p.army
    WHERE p.cycle=$1 AND p.army=$2 AND p.destination=$3 AND p.active AND g.orbit=p.origin`,[cycle,fleet,destination])
  return Boolean(passage && adjacent(passage.origin,destination) && await available(db,porters,'N',passage.depot)>0)
}
export type Embarkation = {army:string;fleet:string;target:string;action:'marcher'|'attaquer'}
export type Reserve = (house:string, cost:number, budget?:boolean)=>boolean

export async function dockProjectBlock(db: Db, house: string, fief: string, n: number, task: string, ownId?: string) {
  const { orbitId } = await transportNetwork(db)
  if (!await orbitalCycle(db,n)) return 'La campagne orbitale est fermée.'
  const site = await one(db,`SELECT f.system_name,m.mode FROM fiefs f JOIN war_sites s ON s.fief=f.id
    JOIN eco_modes m ON m.house=f.holder AND m.cycle=$3
    WHERE f.id=$1 AND f.holder=$2 AND f.controller=$2 AND f.reserved_for IS NULL
    AND f.kind NOT IN ('protégé','fermé') AND NOT EXISTS(SELECT FROM welcome_worlds w WHERE w.fief=f.id AND w.opening<>'ouvert')`,[fief,house,n])
  const orbit=site && orbitId(site.system_name)
  if (!site || !orbit) return 'Choisissez un fief militaire ouvert dans un système de l’Atlas.'
  const dock=await one(db,"SELECT * FROM eco_buildings WHERE fief=$1 AND kind='chantier naval'",[fief])
  if(task==='chantier naval') return dock ? 'Ce fief possède déjà un chantier naval.' : site.mode!=='Expansion' ? 'Un nouveau chantier requiert le mode Expansion.' : ''
  if(!dock || dock.damaged || dock.active_from>n) return 'Un chantier naval actif est requis.'
  const fleet=await one(db,`SELECT g.house,count(u.id)::int size FROM war_groups g LEFT JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    WHERE g.orbit=$1 GROUP BY g.id`,[orbit])
  const control=await one(db,'SELECT holder FROM war_orbit_control WHERE system=$1',[orbit])
  if((control && control.holder!==house) || (fleet && fleet.house!==house)) return 'L’orbite est sous contrôle étranger.'
  const queued=await rows(db,`SELECT p.house,f.system_name FROM eco_projects p JOIN fiefs f ON f.id=p.fief
    WHERE p.cycle=$1 AND p.task='escadre' AND p.state='exécuté' AND p.id IS DISTINCT FROM $2::uuid`,[n,ownId||null])
  const here=queued.filter(p=>p.system_name===site.system_name)
  if(here.some(p=>p.house!==house) || (fleet?.size??0)+here.length>=3) return 'Cette orbite ne peut recevoir qu’une flottille de trois escadres.'
  if(site.mode!=='Expansion') {
    const cap=await one(db,`SELECT c.squadrons,(SELECT count(*)::int FROM war_units u JOIN war_groups g ON g.id=u.army
      WHERE g.orbital AND g.house=c.house AND u.retired IS NULL) AS used FROM war_caps c WHERE c.house=$1`,[house])
    if(!control || control.holder!==house || !cap || cap.used+queued.filter(p=>p.house===house).length>=cap.squadrons) return 'Le plafond orbital de Conservation est atteint.'
  }
  return ''
}

export async function launchSquadron(db:Db,n:number,house:string,depot:string,project:string) {
  const { orbitId } = await transportNetwork(db)
  const source='escadre/'+project
  if(await one(db,'SELECT 1 FROM war_units WHERE source=$1',[source])) return
  const site=await one(db,'SELECT system_name FROM fiefs WHERE id=$1 AND holder=$2 AND controller=$2',[depot,house])
  const orbit=site && orbitId(site.system_name)
  requireThat(orbit,'chantier','Le chantier n’est plus sous le contrôle de son titulaire.')
  const present=await one(db,'SELECT id,house FROM war_groups WHERE orbit=$1',[orbit])
  const owner=await one(db,'SELECT holder FROM war_orbit_control WHERE system=$1',[orbit])
  requireThat((!present || present.house===house) && (!owner || owner.holder===house),'station','L’orbite de lancement doit être libre ou amie.')
  const id=present?.id??'flottille-'+project
  if(!present) await db.query('INSERT INTO war_groups(id,house,depot,orbital,orbit) VALUES($1,$2,$3,true,$4)',[id,house,depot,orbit])
  const units=await one(db,'SELECT count(*)::int n FROM war_units WHERE army=$1 AND retired IS NULL',[id])
  requireThat(units!.n<3,'station','Flottille complète.')
  await db.query('INSERT INTO war_units(id,army,born,source) VALUES($1,$2,$3,$1)',[source,id,n])
  await db.query('INSERT INTO war_orbit_control VALUES($1,$2) ON CONFLICT DO NOTHING',[orbit,house])
  if(!present)return id
}

export async function navalAction(db:Db,a:Actor,f:Fields) {
  const { adjacent, orbitId, systemById } = await transportNetwork(db)
  const draft=f.brouillon==='oui'
  const n=await openForOrders(db,Number(f.cycle))
  requireThat(await orbitalCycle(db,n),'orbite','Les opérations orbitales sont fermées.')
  const member=await activeMember(db,a.id)
  if(f.operation==='transit') {
    requireThat(member && await isLord(db,member) && ['oui','non'].includes(f.actif),'mandat','Le titulaire décide du transit dans sa zone.')
    const control=await one(db,'SELECT holder FROM war_orbit_control WHERE system=$1',[f.systeme])
    requireThat(control?.holder===member.house && f.maison!==member.house && await one(db,'SELECT 1 FROM eco_modes WHERE cycle=$1 AND house=$2',[n,f.maison]),'transit','Zone ou bénéficiaire indisponible.')
    await db.query(`INSERT INTO war_transit_rights VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(cycle,system,grantor,grantee)
      DO UPDATE SET active=excluded.active,signer=excluded.signer`,[n,f.systeme,member.house,f.maison,f.actif==='oui',a.id])
    return audit(db,a.id,'orbite.transit',f.systeme,f.maison+' · '+f.actif)
  }
  const fleet=await one<Vessel>(db,'SELECT id,house,orbit,depot FROM war_groups WHERE id=$1 AND orbit IS NOT NULL',[f.groupe])
  if(f.operation==='passage') {
    requireThat(await allowed(db,a,'régie') || await allowed(db,a,'réserver-passage','passeurs'),'mandat','Un mandat technique des Passeurs est requis.')
    requireThat(fleet && adjacent(fleet.orbit,f.destination) && ['oui','non'].includes(f.actif),'porte','Choisissez une correspondance attestée.')
    const store=await one(db,'SELECT id FROM fiefs WHERE id=$1 AND system_name=$2',[f.depot,systemById.get(fleet.orbit)!.name])
    requireThat(store,'dépôt','Choisissez un dépôt de Nacre au départ.')
    await db.query(`INSERT INTO war_passages VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(cycle,army) DO UPDATE SET
      origin=excluded.origin,destination=excluded.destination,depot=excluded.depot,registrar=excluded.registrar,active=excluded.active`,
      [n,fleet.id,fleet.orbit,f.destination,f.depot,a.id,f.actif==='oui'])
    return audit(db,a.id,'orbite.réservation',fleet.id,f.destination+' · '+f.actif)
  }
  const right=await commandRight(db,a.id,f.groupe,n)
  requireThat(right && member,'mandat','Le commandement de cette force est requis.')
  if(right.loan)requireThat(f.operation==='ordre' && ['tenir','défendre'].includes(f.ordre),'prêt','Le prêt de station orbitale autorise Tenir et Défendre.')
  const prior=await one(db,'SELECT revision FROM war_orders WHERE cycle=$1 AND army=$2',[n,f.groupe])
  requireThat(/^\d+$/.test(f.version) && Number(f.version)===(prior?.revision??0),'version','Une version plus récente doit être relue.')
  const priority=Number(f.priorite||100)
  requireThat(Number.isInteger(priority)&&priority>=1&&priority<=999,'priorité','La priorité va de 1 à 999.')
  const target=f.cible||'',action=f.ordre,retreats=[f.repli1,f.repli2].filter(Boolean)
  const planets=await rows(db,`SELECT f.id,f.system_name,f.holder,f.controller,
    (c.world IS NOT NULL AND f.holder IS NULL) AS frontier FROM war_sites s JOIN fiefs f ON f.id=s.fief
    LEFT JOIN welcome_worlds w ON w.fief=f.id LEFT JOIN frontier_battle_charters_v51 c ON c.world=f.id
    WHERE (f.holder IS NOT NULL AND f.controller IS NOT NULL OR c.world IS NOT NULL)
    AND f.kind NOT IN ('fermé','protégé') AND f.reserved_for IS NULL AND (coalesce(w.opening='ouvert',true) OR c.world IS NOT NULL)`)
  if(fleet&&f.operation==='ordre'&&!['tenir','défendre'].includes(action))requireThat(!await (await import('./college-watch')).fleetHeld(db,n,fleet.id),'quarantaine','Cette flottille est maintenue en orbite.')
  const planet=planets.find(s=>s.id===target)
  let instructions:Record<string,unknown>
  if(f.operation==='embarquer') {
    const origin=planets.find(s=>s.id===right.place),carrier=await one<Vessel>(db,'SELECT * FROM war_groups WHERE id=$1 AND orbit IS NOT NULL',[f.flottille])
    requireThat(!right.orbital && origin && !origin.frontier && carrier && carrier.orbit===orbitId(origin.system_name) && planet && adjacent(carrier.orbit,orbitId(planet.system_name)??''),
      'transport','Le trajet demande une flottille au départ et une liaison directe.')
    requireThat(action==='marcher'?planet.controller===member.house:action==='attaquer' && planet.controller!==member.house && (right.mode==='Expansion'||planet.holder===member.house),'cible','Cette opération terrestre est indisponible.')
    requireThat(retreats.length===new Set(retreats).size && (!f.repli2||f.repli1) && retreats.every(id=>planets.some(p=>p.id===id && id!==origin.id && p.system_name===origin.system_name && p.controller===member.house)),'repli','Choisissez des replis locaux amis distincts.')
    instructions={action,target,carrier:carrier.id,depot:right.depot,retreats}
  } else {
    requireThat(f.operation==='ordre' && fleet && ['tenir','défendre','naviguer','attaquer','soutenir','bloquer','transporter','réorganiser'].includes(action),'ordre','Ordre orbital inconnu.')
    const controllers=new Map((await rows(db,'SELECT * FROM war_orbit_control')).map(s=>[s.system,s.holder]))
    const crossing=['attaquer','naviguer','soutenir','transporter','réorganiser'].includes(action)
    const destination=action==='transporter' && planet ? orbitId(planet.system_name) : target
    if(crossing) requireThat(destination && adjacent(fleet.orbit,destination),'porte','Seule une liaison directe est admise.')
    if(action==='attaquer') requireThat(right.mode==='Expansion' && controllers.get(target)!==fleet.house,'cible','La conquête orbitale requiert le mode Expansion.')
    if(action==='réorganiser') requireThat(controllers.get(fleet.orbit)===fleet.house,'station','La réorganisation part d’une zone contrôlée par votre Maison.')
    if(action==='naviguer'||action==='réorganiser') requireThat(controllers.get(target)===fleet.house,'cible','La navigation pacifique aboutit dans une zone contrôlée par la Maison.')
    if(action==='bloquer') requireThat(planet && orbitId(planet.system_name)===fleet.orbit && planet.controller!==fleet.house && controllers.get(fleet.orbit)===fleet.house && (right.mode==='Expansion'||planet.holder===fleet.house),'blocus','Choisissez un fief ennemi dans votre zone contrôlée.')
    if(action==='transporter') requireThat(planet && await one(db,'SELECT 1 FROM war_groups g JOIN fiefs f ON f.id=g.place WHERE g.id=$1 AND f.system_name=$2',[f.principal,systemById.get(fleet.orbit)!.name]),'transport','Désignez la légion à embarquer.')
    if(action==='soutenir') requireThat(['attaque','défense'].includes(f.camp) && f.principal!==fleet.id && await one(db,'SELECT 1 FROM war_groups WHERE id=$1 AND orbit IS NOT NULL',[f.principal]),'soutien','Désignez une flottille principale et son opération.')
    requireThat(retreats.length===new Set(retreats).size && (!f.repli2||f.repli1) && retreats.every(id=>adjacent(fleet.orbit,id)&&controllers.get(id)===fleet.house),'repli','Le repli demande une orbite amie adjacente.')
    const depot=f.depot||undefined
    if(depot)requireThat(planets.some(p=>p.id===depot&&p.holder===fleet.house&&p.controller===fleet.house&&orbitId(p.system_name)===fleet.orbit),'dépôt','Choisissez un dépôt légitime du système de départ.')
    const detach=Object.keys(f).filter(k=>k.startsWith('escadre_')&&f[k]==='oui').map(k=>k.slice(8)).sort()
    if(action==='réorganiser'&&detach.length){
      const own=await rows(db,'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL',[fleet.id])
      requireThat(detach.length<=3&&detach.every(id=>own.some(u=>u.id===id)),'escadres','Choisissez uniquement des escadres de cette flottille.')
    }
    instructions={action,depot,...(action==='réorganiser'&&{detach}),target:crossing||action==='bloquer'?target:'',principal:['transporter','soutenir'].includes(action)?field(f,'principal',200):undefined,side:action==='soutenir'?f.camp:undefined,retreats}
  }
  if(draft){
    await db.query(`INSERT INTO war_order_drafts(cycle,army,author,instructions,priority) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(cycle,army,author) DO UPDATE SET instructions=excluded.instructions,priority=excluded.priority,updated_at=now()`,
      [n,f.groupe,a.id,instructions,priority])
    return
  }
  const aura=await prepareWarAura(db,n,f.groupe,instructions)
  await replaceColonyPreparation(db,n,f.groupe)
  if (f.operation==='embarquer' && action==='attaquer' && planet?.frontier) {
    requireThat(aura.cost,'aura-barème','Le coût de la mobilisation doit être fixé avant toute conquête d’un monde neutre.')
    const participants=await one<{units:number}>(db,'SELECT count(*)::int AS units FROM war_units WHERE army=$1 AND retired IS NULL',[f.groupe])
    const units=participants?.units??0
    requireThat(units>0 && units<=3,'transport','Choisissez une formation d’une à trois cohortes.')
    await prepareColonialAssault(db,a,n,Number(f.version)+1,f.groupe,right.house,planet.id,right.depot,1,units)
  }
  await db.query(`INSERT INTO war_orders(cycle,army,revision,issuer,command_revision,warrant_revision,instructions,priority,aura_cost,aura_policy)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(cycle,army) DO UPDATE SET revision=excluded.revision,issuer=excluded.issuer,
    command_revision=excluded.command_revision,warrant_revision=excluded.warrant_revision,instructions=excluded.instructions,
    priority=excluded.priority,aura_cost=excluded.aura_cost,aura_policy=excluded.aura_policy`,
    [n,f.groupe,Number(f.version)+1,a.id,right.revision,right.warrant_revision,instructions,priority,aura.cost,aura.version])
  await db.query('DELETE FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3',[n,f.groupe,a.id])
}

export async function resolveOrbit(db:Db,n:number,sites:MapSite[],fleets:Vessel[],armies:Army[],land:Army[],permissions:Map<string,boolean>,
  reserve:Reserve,groundOrders:Map<string,{instructions:Order & {carrier?:string}}>,modes:Map<string,string>,quota:Set<string>) {
  const { adjacent, orbitId, systems } = await transportNetwork(db)
  const controls=new Map((await rows(db,'SELECT * FROM war_orbit_control ORDER BY system')).map(s=>[String(s.system),String(s.holder)]))
  const before=new Map(controls)
  const rights=await rows(db,'SELECT * FROM war_transit_rights WHERE active AND cycle=$1',[n])
  const passages=await rows<Passage>(db,'SELECT * FROM war_passages WHERE active AND cycle=$1',[n])
  const orders=await rows<Sealed>(db,`SELECT o.* FROM war_orders o JOIN war_groups g ON g.id=o.army
    WHERE o.cycle=$1 AND g.orbit IS NOT NULL ORDER BY o.priority,o.submitted,o.army`,[n])
  const nodes:Site[]=systems.map(s=>({id:s.id,system:'orbite',holder:controls.get(s.id)??'',controller:controls.get(s.id)??'',fort:false,ancestral:null}))
  const accepted=new Map<string,NavalOrder>(), tactical:Record<string,Order>={}, permits=new Map<string,Passage>()
  const berths=new Map<string,number>(), pending=new Map<string,Embarkation>(), actual=new Map<string,Embarkation>()
  const cost=new Map<string,number>(), fallbacks=new Map<string,string[]>()
  const fleetById=new Map(fleets.map(s=>[s.id,s])), maintained=new Map(armies.map(s=>[s.id,s]))
  const planets=new Map(sites.filter(s=>!s.protected).map(s=>[s.id,s]))
  const transit=(map:Map<string,string>,system:string,house:string,opponent?:string)=>{
    const holder=map.get(system)
    return !holder || holder===house || holder===opponent || rights.some(r=>r.system===system && r.grantor===holder && r.grantee===house)
  }
  for(const entry of orders) {
    const fleet=fleetById.get(entry.army),o=entry.instructions
    if(!fleet || !maintained.has(fleet.id) || !permissions.get(fleet.id)) continue
    if(await (await import('./college-watch')).fleetHeld(db,n,fleet.id)&&!['tenir','défendre'].includes(o.action))continue
    const retreat=(o.retreats||[]).filter(s=>adjacent(fleet.orbit,s)&&before.get(s)===fleet.house)
    if(retreat.length && reserve(fleet.house,1)) fallbacks.set(fleet.id,retreat)
    const target=planets.get(o.target)
    if(o.action==='bloquer') {
      if(!target || orbitId(target.system)!==fleet.orbit || before.get(fleet.orbit)!==fleet.house || target.controller===fleet.house ||
        (modes.get(fleet.house)!=='Expansion'&&target.holder!==fleet.house) || !reserve(fleet.house,1)) continue
    } else if(o.action==='réorganiser'&&!o.detach?.length) {
      if(!adjacent(fleet.orbit,o.target)||before.get(fleet.orbit)!==fleet.house||before.get(o.target)!==fleet.house)continue
    } else if(!['tenir','défendre'].includes(o.action)) {
      const dest=o.action==='transporter' ? target && orbitId(target.system) : o.target
      const passage=passages.find(p=>p.army===fleet.id && p.origin===fleet.orbit && p.destination===dest)
      if(!dest || !adjacent(fleet.orbit,dest) || !passage || !transit(before,fleet.orbit,fleet.house)) continue
      let opponent:string|undefined
      if(o.action==='transporter') {
        const passenger=land.find(g=>g.id===o.principal), paired=passenger && groundOrders.get(passenger.id)?.instructions
        if(!passenger || !target || !paired || paired.carrier!==fleet.id || !permissions.get(passenger.id) || paired.target!==target.id ||
           !['attaquer','marcher'].includes(paired.action) || orbitId(planets.get(passenger.origin)?.system??'')!==fleet.orbit ||
           passenger.units.length>maintained.get(fleet.id)!.units.length) continue
        if(paired.action==='attaquer') {
          if(target.controller===passenger.house || (modes.get(passenger.house)!=='Expansion'&&target.holder!==passenger.house)) continue
          opponent=target.controller
        } else if(target.controller!==passenger.house) continue
        if(!transit(before,fleet.orbit,passenger.house)||!transit(before,dest,passenger.house,opponent)) continue
      } else if(o.action==='attaquer') {
        if(modes.get(fleet.house)!=='Expansion' || before.get(dest)===fleet.house) continue
        opponent=before.get(dest)
      } else if(['naviguer','réorganiser'].includes(o.action) && before.get(dest)!==fleet.house) continue
      else if(o.action==='réorganiser' && (before.get(fleet.orbit)!==fleet.house||!o.detach?.every(id=>maintained.get(fleet.id)!.units.some(u=>u.id===id))))continue
      else if(o.action==='soutenir') {
        const principal=fleetById.get(o.principal??'')
        if(principal && !await alliedSupport(db,n,fleet.id,fleet.house,principal.house))continue
        if(!principal||principal.id===fleet.id||!maintained.has(principal.id))continue
        if(o.side==='attaque' && modes.get(fleet.house)==='Conservation' && principal.house!==fleet.house &&
          (quota.has(fleet.house)||modes.get(principal.house)!=='Expansion'))continue
      }
      if(!transit(before,dest,fleet.house,opponent)) continue
      const remaining=berths.get(passage.depot)??await available(db,porters,'N',passage.depot)
      if(!remaining || !reserve(fleet.house,4)) continue
      berths.set(passage.depot,remaining-1)
      permits.set(fleet.id,passage)
      if(o.action==='soutenir' && o.side==='attaque' && modes.get(fleet.house)==='Conservation' && fleetById.get(o.principal!)?.house!==fleet.house) quota.add(fleet.house)
      if(o.action==='transporter') {
        const paired=groundOrders.get(o.principal!)!.instructions
        pending.set(fleet.id,{army:o.principal!,fleet:fleet.id,target:o.target,action:paired.action as 'attaquer'|'marcher'})
      }
    }
    accepted.set(fleet.id,o)
    cost.set(fleet.id,['tenir','défendre','réorganiser'].includes(o.action)?0:1)
    tactical[fleet.id]={action:o.action==='naviguer'?'marcher':['tenir','défendre','attaquer','soutenir'].includes(o.action)?o.action as Order['action']:'tenir',
      target:o.target,principal:o.principal,side:o.side,retreats:fallbacks.get(fleet.id)??[]}
  }
  for(const [id,retreats] of fallbacks) if(!tactical[id]) tactical[id]={action:'tenir',retreats}
  const resolved=resolveLand(nodes,armies,tactical)
  for(const [system,house] of Object.entries(resolved.captures)){
    controls.set(system,house)
    await db.query('INSERT INTO war_orbit_control VALUES($1,$2) ON CONFLICT(system) DO UPDATE SET holder=excluded.holder',[system,house])
  }
  const positions=new Map(resolved.positions.map(p=>[p.id,p]))
  const transfers=new Map<string,number>(),fleetAt=new Map(fleets.map(g=>[g.orbit,g]))
  const donors=fleets.filter(g=>accepted.get(g.id)?.detach?.length)
  const contested=new Set(resolved.held)
  for(const battle of resolved.battles)for(const side of [...battle.attackers,battle.defenders]){
    const participant=side?.group&&fleetById.get(side.group)
    if(participant)contested.add(participant.orbit)
  }
  for(const g of donors){
    const o=accepted.get(g.id)!,units=o.detach!,p=positions.get(g.id),dest=o.target
    const resident=fleetAt.get(dest),arriving=resolved.positions.find(x=>x.place===dest)
    if(!p||p.place!==g.orbit||contested.has(g.orbit)||contested.has(dest)||controls.get(dest)!==g.house
      ||!units.every(u=>p.units.includes(u))||donors.filter(d=>accepted.get(d.id)?.target===dest).length!==1)continue
    if(resident||arriving){
      const consent=resident&&accepted.get(resident.id)
      if(!resident||!arriving||arriving.id!==resident.id||resident.house!==g.house||arriving.units.length+units.length>3
        ||consent?.action!=='réorganiser'||consent.target!==g.orbit||consent.detach?.length)continue
    }else if(units.length===p.units.length)continue
    const target=resident?.id??'détachement-orbital-'+n+'-'+g.id
    if(!resident){
      const depot=sites.find(s=>!s.protected&&s.holder===g.house&&s.controller===g.house&&orbitId(s.system)===dest)
      if(!depot)continue
      await db.query('INSERT INTO war_groups(id,house,orbital,orbit,depot) VALUES($1,$2,true,$3,$4)',[target,g.house,dest,depot.id])
    }
    await db.query('UPDATE war_units SET army=$1 WHERE army=$2 AND id=ANY($3) AND retired IS NULL',[target,g.id,units])
    p.units=p.units.filter(id=>!units.includes(id))
    if(!p.units.length)p.place=null
    if(arriving)arriving.units.push(...units)
    transfers.set(g.id,units.length)
    if(resident)transfers.set(resident.id,-units.length)
    cost.set(g.id,1)
  }
  const invoices=new Map<string,{fleet:Vessel;order:NavalOrder;passage:Passage;fee:number}>()
  for(const fleet of fleets) {
    const p=positions.get(fleet.id),o=accepted.get(fleet.id), held=resolved.held.includes(fleet.orbit)
    const arrival=p?.place&&p.place!==fleet.orbit?sites.find(s=>!s.protected&&s.holder===fleet.house&&s.controller===fleet.house&&orbitId(s.system)===p.place):undefined
    await db.query('UPDATE war_groups SET orbit=$2,depot=coalesce($3,depot) WHERE id=$1',[fleet.id,p?.place??null,arrival?.id??null])
    if(p?.lost.length) await db.query("UPDATE war_units SET retired='perte en orbite' WHERE id=ANY($1)",[p.lost])
    if(p?.dissolved.length) await db.query("UPDATE war_units SET retired='repli orbital impossible' WHERE id=ANY($1)",[p.dissolved])
    const pairing=pending.get(fleet.id),passage=permits.get(fleet.id)
    if(o?.action==='bloquer' && !held && p?.place===fleet.orbit && controls.get(fleet.orbit)===fleet.house) {
      await db.query('INSERT INTO war_blockades VALUES($1,$2,$3,$4)',[n,o.target,fleet.id,fleet.house])
    }
    if(pairing && passage && !held && p?.place===fleet.orbit && p.units.length>=land.find(g=>g.id===pairing.army)!.units.length) {
      const house=land.find(g=>g.id===pairing.army)!.house
      const foe=pairing.action==='attaquer'?planets.get(pairing.target)?.controller:undefined
      if(transit(controls,fleet.orbit,house)&&transit(controls,passage.destination,house,foe) &&
        transit(controls,fleet.orbit,fleet.house)&&transit(controls,passage.destination,fleet.house,foe)) actual.set(pairing.army,pairing)
    }
    const fee=(cost.get(fleet.id)??0)+Number(Boolean(p?.retreat))
    if(o && passage && (o.action==='transporter' || (transfers.get(fleet.id)??0)>0 || o.action==='naviguer' && p?.place===o.target || o.action==='attaquer' && !held || o.action==='soutenir' && !held)) invoices.set(fleet.id,{fleet,order:o,passage,fee})
    else if(fee) await charge(db,n,fleet,fee)
    const battle=resolved.battles.find(b=>b.defenders?.group===fleet.id || b.attackers.some(s=>s.group===fleet.id))
    await db.query('INSERT INTO war_reports VALUES($1,$2,$3,$4)',[n,fleet.id,fleet.house,{orbital:true,origine:fleet.orbit,position:p?.place??null,
      ordre:o?.action??'tenir',...(o?.action==='réorganiser'&&{escadres_transférées:transfers.get(fleet.id)??0}),
      ...(!permissions.get(fleet.id) && orders.some(entry=>entry.army===fleet.id) && {motif:'Ordre écarté au gel. Vérifiez le mandat et la mobilisation.'}),
      repli:p?.retreat??null,bataille:battle?{lieu:battle.site,verdict:battleVerdict(battle,fleet.id)}:null}])
  }
  return {actual,battles:resolved.battles, async settle(dispatched:Set<string>){
    for(const {fleet,order,passage,fee} of invoices.values()) await charge(db,n,fleet,fee,
      order.action!=='transporter'||dispatched.has(order.principal!)?passage:undefined)
  }}
}
async function charge(db:Db,n:number,fleet:Vessel,fee:number,passage?:Passage) {
  const moves:Move[]=[{asset:'C',units:fee,from:houseAccount(fleet.house),to:'puits:manœuvre'}]
  if(passage) moves.push({asset:'C',units:3,from:houseAccount(fleet.house),to:porters},{asset:'N',units:1,fief:passage.depot,from:porters,to:'puits:passage'})
  await post(db,{id:'orbite/'+n+'/'+fleet.id,cycle:n,kind:'manœuvre-orbitale',label:'Opération de la flottille',detail:{house:fleet.house,passage:!!passage}},moves)
}
