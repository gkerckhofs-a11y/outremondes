import { audit, field, one, permit, requireThat, rows, type Actor, type Db } from './db'
import { available, economyTest, houseAccount, latestCycle, post, storage, type Move } from './economy-ledger'
import { localFreight } from './economy-rules'
import { availableFrontierCharters, discoveryChartersEnabled } from './frontier-defence'

const installation={C:4,V:2,A:2} as const
const box=(id:string)=>'séquestre:colonie/'+id

type Colony = {id:string;world:string;house:string;army:string;depot:string;requested_cycle:number;charter:string;boarded_rations:number;unloaded:boolean}
type Capture = {id:string;place:string|null}
type CargoPlan = Pick<Colony,'depot'|'world'|'boarded_rations'|'unloaded'>

export async function registerFrontierCharter(db:Db,actor:Actor,world:string,source:string) {
  await permit(db,actor,'régie')
  requireThat(await economyTest(db),'campagne','Cette régie est réservée à la recette.')
  const cycle=await latestCycle(db)
  requireThat(!cycle || cycle.state==='publié','cycle','Une charte s’inscrit entre deux cycles.')
  const eligible=await one(db,`SELECT id,discovery FROM (${availableFrontierCharters}) w WHERE id=$2`,[discoveryChartersEnabled(),world])
  requireThat(eligible,'frontière','La charte exige un monde neutre public, ouvert à l’expansion et doté d’un profil au catalogue.')
  const reference=field({source},'source',300)
  await db.query(`INSERT INTO frontier_charters_v51(world,source,approved_by,discovery) VALUES($1,$2,$3,$4)
    ON CONFLICT(world) DO UPDATE SET source=excluded.source,approved_by=excluded.approved_by,enabled=true,discovery=excluded.discovery`,
    [world,reference,actor.id,eligible.discovery])
  await db.query(`INSERT INTO war_sites(fief,source) VALUES($1,$2) ON CONFLICT(fief) DO NOTHING`,[world,reference])
  await audit(db,actor.id,'frontière.charte',world,reference)
}

function cargo(project:CargoPlan) {
  const place=project.unloaded?project.world:project.depot
  return [
    {asset:'C',units:installation.C+(project.boarded_rations?0:localFreight.cost)},
    {asset:'V',units:installation.V+(project.unloaded?0:project.boarded_rations),fief:place},
    {asset:'A',units:installation.A,fief:place},
  ] as const
}

async function release(db:Db,cycle:number,project:Colony) {
  await post(db,{id:'colonie/'+project.id+'/retour',cycle,kind:'colonie-retour',label:'Réserves du chantier restituées',detail:{world:project.world,house:project.house}},
    cargo(project).map(item=>({...item,from:box(project.id),to:houseAccount(project.house)})))
  await db.query("UPDATE frontier_colonies_v51 SET state='retirée' WHERE id=$1",[project.id])
}

export async function replaceColonyPreparation(db:Db,cycle:number,army:string) {
  const previous=await one<Colony>(db,"SELECT * FROM frontier_colonies_v51 WHERE requested_cycle=$1 AND army=$2 AND state='préparée'",[cycle,army])
  if (previous) await release(db,cycle,previous)
}

export async function prepareColonialAssault(db:Db,actor:Actor,cycle:number,revision:number,army:string,
  house:string,world:string,depot:string,militaryCredits:number,boardedRations=0) {
  const charter=await one(db,`SELECT c.source FROM frontier_battle_charters_v51 c JOIN fiefs f ON f.id=c.world
    JOIN fiefs d ON d.id=$2 AND (d.system_name=f.system_name)<>$4 AND d.holder=$3 AND d.controller=$3
    JOIN war_groups g ON g.id=$5 JOIN fiefs origin ON origin.id=g.place AND origin.system_name=d.system_name
    WHERE c.world=$1 AND f.holder IS NULL AND f.controller IS DISTINCT FROM $3`,[world,depot,house,boardedRations>0,army])
  requireThat(charter,'charte','Une charte ouverte et un dépôt légitime pour l’assaut sont nécessaires.')
  const id=[cycle,army,revision].join('/')
  const owner=houseAccount(house)
  const budget=cargo({world,depot,boarded_rations:boardedRations,unloaded:false})
  for (const item of budget) requireThat(await available(db,owner,item.asset,'fief' in item?item.fief:undefined)
    >=item.units+(item.asset==='C'?militaryCredits:0),'colonie-stock','Les avoirs disponibles ne couvrent pas le chantier, son transport et les vivres prévus.')
  await db.query(`INSERT INTO frontier_colonies_v51(id,world,house,army,depot,requested_cycle,requested_by,charter,boarded_rations)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,world,house,army,depot,cycle,actor.id,charter.source,boardedRations])
  await post(db,{id:'colonie/'+id+'/réserve',cycle,kind:'colonie-reserve',label:'Ressources du chantier réservées',actor:actor.id,detail:{world,house}},
    budget.map(item=>({...item,from:owner,to:box(id)})))
}

export async function colonialPreparationValid(db:Db,cycle:number,army:string,world:string) {
  const project=await one<Colony>(db,`SELECT p.* FROM frontier_colonies_v51 p JOIN frontier_battle_charters_v51 c ON c.world=p.world
    JOIN fiefs d ON d.id=p.depot JOIN fiefs f ON f.id=p.world AND (f.system_name=d.system_name)=(p.boarded_rations=0)
    WHERE p.requested_cycle=$1 AND p.army=$2 AND p.world=$3 AND p.state='préparée'
      AND c.source=p.charter AND d.holder=p.house AND d.controller=p.house
      AND f.holder IS NULL AND f.controller IS DISTINCT FROM p.house`,[cycle,army,world])
  if (!project?.boarded_rations) return Boolean(project)
  const stock=await storage(db,world,cycle)
  return stock.used.V+installation.V+project.boarded_rations<=stock.cap.V &&
    stock.used.A+installation.A<=stock.cap.A
}

const materials=([['V',installation.V],['A',installation.A]] as const)
async function deliver(db:Db,cycle:number,project:Colony) {
  const {id,world,house,depot,boarded_rations:rations}=project
  const transit='transit:colonie/'+id
  const dispatch:Move[]=materials.map(([asset,units])=>({asset,units:units+(asset==='V'?rations:0),from:box(id),to:transit,fief:depot}))
  if (!rations) dispatch.push({asset:'C',units:localFreight.cost,from:box(id),to:'puits:fret-local'})
  await post(db,{id:'colonie/'+id+'/départ',cycle,kind:'colonie-fret',label:rations?'Matériel embarqué avec les cohortes':'Départ du fret local du chantier',detail:{world,house,depot}},dispatch)
  const unloading:Move[]=materials.map(([asset,units])=>({asset,units,from:transit,to:box(id),fief:depot,arrival:world}))
  if (rations) unloading.push({asset:'V',units:rations,from:transit,to:houseAccount(house),fief:depot,arrival:world})
  await post(db,{id:'colonie/'+id+'/livraison',cycle,kind:'colonie-livraison',label:'Livraison du chantier',detail:{world,house}},unloading)
}

export async function reconcileColonialAssaults(db:Db,cycle:number,captures:Record<string,string>,positions:Capture[]) {
  for (const project of await rows<Colony>(db,`SELECT p.* FROM frontier_colonies_v51 p JOIN fiefs f ON f.id=p.world
    WHERE p.state='chantier' AND (f.holder IS NOT NULL OR f.controller IS DISTINCT FROM p.house) ORDER BY p.id`))
    await release(db,cycle,project)
  for (const project of await rows<Colony>(db,`SELECT * FROM frontier_colonies_v51
    WHERE requested_cycle=$1 AND state='préparée' ORDER BY id`,[cycle])) {
    if (captures[project.world]===project.house && positions.some(p=>p.id===project.army && p.place===project.world)) {
      if (project.boarded_rations) await deliver(db,cycle,project)
      await db.query("UPDATE frontier_colonies_v51 SET state='chantier',captured_cycle=$2,unloaded=$3 WHERE id=$1",
        [project.id,cycle,Boolean(project.boarded_rations)])
    } else await release(db,cycle,project)
  }
}

export async function closeFrontierColonies(db:Db,cycle:number) {
  const results: {monde:string;maison:string;état:string}[]=[]
  const projects=await rows<Colony & {holder:string|null;controller:string|null;valid:boolean;profile:string}>(db,`
    SELECT p.*,f.holder,f.controller,c.profile,c.source=p.charter AS valid
    FROM frontier_colonies_v51 p LEFT JOIN frontier_battle_charters_v51 c ON c.world=p.world JOIN fiefs f ON f.id=p.world
    WHERE p.state='chantier' AND p.captured_cycle<$1 ORDER BY p.world`,[cycle])
  for (const project of projects) {
    const {id,world,house,depot}=project
    if (project.holder || project.controller!==house) {
      await release(db,cycle,project)
      results.push({monde:world,maison:house,état:'contrôle perdu'})
      continue
    }
    const ready=project.valid && await one(db,`SELECT 1 FROM fiefs d CROSS JOIN fiefs f
      WHERE d.id=$1 AND f.id=$2
      AND EXISTS(SELECT FROM war_groups g JOIN war_units u ON u.army=g.id
        WHERE g.place=f.id AND g.house=$3 AND u.retired IS NULL AND u.paid_at=$4)
      AND ($5 OR (f.system_name=d.system_name AND d.holder=$3 AND d.controller=$3
        AND NOT EXISTS(SELECT FROM war_blockades WHERE cycle=$4 AND fief IN (f.id,d.id) AND house<>$3)))`,
      [depot,world,house,cycle,project.unloaded])
    const stock=ready && await storage(db,world,cycle)
    if (!stock || (!project.unloaded && (stock.used.V+installation.V>stock.cap.V || stock.used.A+installation.A>stock.cap.A))) {
      results.push({monde:world,maison:house,état:'chantier en attente'})
      continue
    }
    if (!project.unloaded) await deliver(db,cycle,project)
    await post(db,{id:'colonie/'+id+'/investiture',cycle,kind:'colonie-investiture',label:'Investiture de la colonie',detail:{world,house,charter:project.charter}},
      [{asset:'C',units:installation.C,from:box(id),to:'puits:colonie'},
        ...materials.map(([asset,units])=>({asset,units,from:box(id),to:'puits:colonie',fief:world}))])
    await db.query("UPDATE fiefs SET holder=$2,kind='titré' WHERE id=$1 AND holder IS NULL AND controller=$2",[world,house])
    // The title date derives from the cycle opening, so a replay and its forecast agree.
    await db.query(`INSERT INTO eco_world_records(fief,house,title_since,source,profile)
      VALUES($1,$2,(SELECT starts FROM eco_cycles WHERE number=$3),$4,$5)`,[world,house,cycle,'colonie/'+id,project.profile])
    await db.query("UPDATE frontier_colonies_v51 SET state='investie',invested_cycle=$2 WHERE id=$1",[id,cycle])
    results.push({monde:world,maison:house,état:'investie'})
  }
  return results
}
