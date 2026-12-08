import { audit, field, one, permit, requireThat, rows, type Actor, type Db } from './db'
import { available, economyTest, houseAccount, latestCycle, post, storage, type Move } from './economy-ledger'
import { localFreight } from './economy-rules'
import { openFrontierWorlds } from './frontier-defence'

const installation={C:4,V:2,A:2} as const
const reservedCredits=installation.C+localFreight.cost
const box=(id:string)=>'séquestre:colonie/'+id

type Colony = {id:string;world:string;house:string;army:string;depot:string;requested_cycle:number;charter:string}
type Capture = {id:string;place:string|null}

export async function registerFrontierCharter(db:Db,actor:Actor,world:string,source:string) {
  await permit(db,actor,'régie')
  requireThat(await economyTest(db),'campagne','Cette régie est réservée à la recette.')
  const cycle=await latestCycle(db)
  requireThat(!cycle || cycle.state==='publié','cycle','Une charte s’inscrit entre deux cycles.')
  const eligible=await one(db,`SELECT id FROM (${openFrontierWorlds}) w WHERE id=$1`,[world])
  requireThat(eligible,'frontière','La charte concerne une cible d’expansion neutre et publique.')
  const reference=field({source},'source',300)
  await db.query(`INSERT INTO frontier_charters_v51(world,source,approved_by) VALUES($1,$2,$3)
    ON CONFLICT(world) DO UPDATE SET source=excluded.source,approved_by=excluded.approved_by,enabled=true`,
    [world,reference,actor.id])
  await db.query(`INSERT INTO war_sites(fief,source) VALUES($1,$2) ON CONFLICT(fief) DO NOTHING`,[world,reference])
  await audit(db,actor.id,'frontière.charte',world,reference)
}

function cargo(project:Pick<Colony,'depot'>) {
  return [
    {asset:'C',units:reservedCredits},
    {asset:'V',units:installation.V,fief:project.depot},
    {asset:'A',units:installation.A,fief:project.depot},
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
  house:string,world:string,depot:string,militaryCredits:number) {
  const charter=await one(db,`SELECT c.source FROM frontier_charters_v51 c JOIN fiefs f ON f.id=c.world
    JOIN fiefs d ON d.id=$2 AND d.system_name=f.system_name AND d.holder=$3 AND d.controller=$3
    WHERE c.world=$1 AND c.enabled AND f.holder IS NULL AND f.controller IS DISTINCT FROM $3
      AND NOT atlas_accueil_v51(f.id) AND atlas_visible_v51(f.id)`,[world,depot,house])
  requireThat(charter,'charte','Une charte ouverte et un dépôt légitime du système sont nécessaires.')
  const id=[cycle,army,revision].join('/')
  const owner=houseAccount(house)
  requireThat(await available(db,owner,'C')>=reservedCredits+militaryCredits,'colonie-fonds',
    'Le chantier et le fret demandent cinq crédits, en plus de la mobilisation et de l’occupation.')
  for (const asset of ['V','A'] as const) requireThat(await available(db,owner,asset,depot)>=installation[asset],'colonie-stock',
    'Le dépôt doit couvrir deux unités de vivres et deux alliages pour l’installation.')
  await db.query(`INSERT INTO frontier_colonies_v51(id,world,house,army,depot,requested_cycle,requested_by,charter)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,world,house,army,depot,cycle,actor.id,charter.source])
  await post(db,{id:'colonie/'+id+'/réserve',cycle,kind:'colonie-reserve',label:'Installation et fret local réservés',actor:actor.id,detail:{world,house}},
    cargo({depot}).map(item=>({...item,from:owner,to:box(id)})))
}

export async function colonialPreparationValid(db:Db,cycle:number,army:string,world:string) {
  return Boolean(await one(db,`SELECT 1 FROM frontier_colonies_v51 p JOIN frontier_charters_v51 c ON c.world=p.world
    JOIN fiefs d ON d.id=p.depot JOIN fiefs f ON f.id=p.world AND f.system_name=d.system_name
    WHERE p.requested_cycle=$1 AND p.army=$2 AND p.world=$3 AND p.state='préparée'
      AND c.enabled AND c.source=p.charter AND d.holder=p.house AND d.controller=p.house
      AND f.holder IS NULL AND f.controller IS DISTINCT FROM p.house`,[cycle,army,world]))
}

export async function reconcileColonialAssaults(db:Db,cycle:number,captures:Record<string,string>,positions:Capture[]) {
  for (const project of await rows<Colony>(db,`SELECT p.* FROM frontier_colonies_v51 p JOIN fiefs f ON f.id=p.world
    WHERE p.state='chantier' AND (f.holder IS NOT NULL OR f.controller IS DISTINCT FROM p.house) ORDER BY p.id`))
    await release(db,cycle,project)
  for (const project of await rows<Colony>(db,`SELECT * FROM frontier_colonies_v51
    WHERE requested_cycle=$1 AND state='préparée' ORDER BY id`,[cycle])) {
    if (captures[project.world]===project.house && positions.some(p=>p.id===project.army && p.place===project.world))
      await db.query("UPDATE frontier_colonies_v51 SET state='chantier',captured_cycle=$2 WHERE id=$1",[project.id,cycle])
    else await release(db,cycle,project)
  }
}

export async function closeFrontierColonies(db:Db,cycle:number) {
  const results: {monde:string;maison:string;état:string}[]=[]
  const projects=await rows<Colony & {holder:string|null;controller:string|null;valid:boolean;profile:string}>(db,`
    SELECT p.*,f.holder,f.controller,w.profile,(c.enabled AND c.source=p.charter AND w.opening='ouvert') AS valid
    FROM frontier_colonies_v51 p JOIN frontier_charters_v51 c ON c.world=p.world JOIN fiefs f ON f.id=p.world
    JOIN welcome_worlds w ON w.fief=f.id WHERE p.state='chantier' AND p.captured_cycle<$1 ORDER BY p.world`,[cycle])
  for (const project of projects) {
    const {id,world,house,depot}=project
    if (project.holder || project.controller!==house) {
      await release(db,cycle,project)
      results.push({monde:world,maison:house,état:'contrôle perdu'})
      continue
    }
    const delivered=project.valid && await one(db,`SELECT 1 FROM fiefs d JOIN fiefs f ON f.system_name=d.system_name
      WHERE d.id=$1 AND f.id=$2 AND d.holder=$3 AND d.controller=$3
      AND EXISTS(SELECT FROM war_groups g JOIN war_units u ON u.army=g.id
        WHERE g.place=f.id AND g.house=$3 AND u.retired IS NULL AND u.paid_at=$4)
      AND NOT EXISTS(SELECT FROM war_blockades WHERE cycle=$4 AND fief IN (f.id,d.id) AND house<>$3)`,
      [depot,world,house,cycle])
    const stock=delivered && await storage(db,world,cycle)
    if (!stock || stock.used.V+installation.V>stock.cap.V || stock.used.A+installation.A>stock.cap.A) {
      results.push({monde:world,maison:house,état:'chantier en attente'})
      continue
    }
    const materials=([['V',installation.V],['A',installation.A]] as const)
    const transit='transit:colonie/'+id
    const logistics:Move[]=[{asset:'C',units:localFreight.cost,from:box(id),to:'puits:fret-local'},
      ...materials.map(([asset,units])=>({asset,units,from:box(id),to:transit,fief:depot}))]
    await post(db,{id:'colonie/'+id+'/départ',cycle,kind:'colonie-fret',label:'Départ du fret local du chantier',detail:{world,house,depot}},logistics)
    await post(db,{id:'colonie/'+id+'/livraison',cycle,kind:'colonie-livraison',label:'Livraison du chantier',detail:{world,house}},
      materials.map(([asset,units])=>({asset,units,from:transit,to:box(id),fief:depot,arrival:world})))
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
