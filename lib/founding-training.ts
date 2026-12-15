
import { randomUUID } from 'node:crypto'
import { audit, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, economyTest, houseAccount, latestCycle, post, storage, type Move } from './economy-ledger'
import { foundingHouses, launchMode } from './feudal-v54'
import { configureIndividualModule, type IndividualModule } from './individual-modules'
import { foundingTrial, foundingTrialAt, foundingTrialKey, foundingTrialTerms, grantFoundingTestPlayers, type FoundingTrial } from './founding-test-grants'
import { registerLegion } from './war-cycle'
import { transportNetwork } from './marches'
import { launchSquadron, porters } from './war-orbit'

// Canonical ancestral assignments, as in migration 047. Only profiles established
// by the public catalogue are inferred. Missing profiles stay undetermined.
export const foundingHomeworlds=[
  {house:'aelys',fief:'astrea',profile:null},
  {house:'varkhan',fief:'veyr',profile:'Industriel'},
  {house:'sereim',fief:'halys',profile:null},
  {house:'valdrenn',fief:'meros',profile:'Agricole'},
  {house:'kryos',fief:'kareth',profile:null},
  {house:'ordan',fief:'orvane',profile:null},
] as const
const source='Manœuvres fondatrices V5.4.2 · décision de Régie'
const modules:IndividualModule[]=['distribution','lettres','possessions','voyages','fiscalité','cohortes','renseignement','gloire','assistance','orbite']

export async function prepareFoundingTrial(db:Db,a:Actor,f:Fields) {
  const { orbitId } = await transportNetwork(db)
  await permit(db,a,'régie')
  requireThat(await economyTest(db),'campagne','Les manœuvres sont réservées à la campagne d’essai.')
  requireThat(f.confirmer==='oui','confirmation','Confirmez l’ouverture des manœuvres sur la campagne actuelle.')
  if(await foundingTrial(db))return undefined
  requireThat(await launchMode(db)!=='public','campagne','La dotation fondatrice doit précéder l’ouverture publique.')
  const last=await latestCycle(db)
  requireThat(!last||last.state==='publié','cycle','Le cycle existant doit être clôturé normalement avant cette initialisation.')
  const n=(last?.number??0)+1
  // Check all six before touching any site. No title, control or reservation is transferred.
  for(const home of foundingHomeworlds) {
    const fief=await one(db,`SELECT f.*,h.state house_state,w.opening,r.house registered_house
      FROM fiefs f JOIN houses h ON h.id=f.ancestral LEFT JOIN welcome_worlds w ON w.fief=f.id
      LEFT JOIN eco_world_records r ON r.fief=f.id WHERE f.id=$1`,[home.fief])
    requireThat(fief?.house_state==='historique'&&fief.ancestral===home.house&&fief.holder===home.house&&
      fief.controller===home.house&&!fief.reserved_for&&fief.kind!=='protégé'&&(!fief.opening||fief.opening==='ouvert')&&
      (!fief.registered_house||fief.registered_house===home.house),
      'manoeuvres','Le fief ancestral '+home.fief+' doit être titré et contrôlé par son duché, sans protection ni réservation concurrente.')
    const orbit=orbitId(fief.system_name)
    requireThat(orbit,'manoeuvres','Le système ancestral de '+home.house+' est indisponible.')
    const foreign=await one(db,`SELECT 1 FROM war_groups WHERE (place=$1 OR orbit=$2) AND house<>$3
      UNION ALL SELECT 1 FROM war_orbit_control WHERE system=$2 AND holder<>$3 LIMIT 1`,[home.fief,orbit,home.house])
    requireThat(!foreign,'manoeuvres','Le fief ou l’orbite de '+home.house+' comporte déjà un contrôle ou une force étrangère.')
  }
  // Existing acts, profiles and stocks are kept. Historical homeworlds start with
  // kind "fermé" in the reference catalogue: open only these six confirmed fiefs.
  for(const home of foundingHomeworlds) {
    await db.query("UPDATE fiefs SET kind='attribué' WHERE id=$1 AND kind='fermé'",[home.fief])
    await db.query(`INSERT INTO eco_world_records(fief,house,title_since,source,profile)
      VALUES($1,$2,now(),$3,$4) ON CONFLICT(fief) DO NOTHING`,[home.fief,home.house,source+' · fief ancestral reconnu; profil du catalogue lorsqu’attesté',home.profile])
    if(home.profile)await db.query(`UPDATE eco_world_records SET profile=$2,source=source||' · Profil attesté par le catalogue historique'
      WHERE fief=$1 AND profile IS NULL`,[home.fief,home.profile])
    await db.query('INSERT INTO war_sites(fief,source) VALUES($1,$2) ON CONFLICT DO NOTHING',[home.fief,source])
  }
  // The actual Aura migration guards still enforce that no incompatible PA work
  // survives. Never remove reservations or rewrite historical ledgers.
  const pa=await one(db,"SELECT 1 FROM individual_module_settings WHERE module='pa' AND enabled")
  if(pa)await db.query("UPDATE individual_module_settings SET enabled=false,updated_by=$1,updated_at=now() WHERE module='pa'",[a.id])
  await db.query(`INSERT INTO aura_settings(singleton,enabled) VALUES(true,true)
    ON CONFLICT(singleton) DO UPDATE SET enabled=true,updated_at=now() WHERE NOT aura_settings.enabled`)
  for(const module of modules) {
    if(!await one(db,'SELECT 1 FROM individual_module_settings WHERE module=$1 AND enabled',[module]))
      await configureIndividualModule(db,a,{module,actif:'oui',renforts:'2'})
  }
  // Keep the existing published test prices (3 offensive / 1 support / 3 intelligence).
  for(const code of ['mobilisation-offensive','soutien-offensif','renseignement-exact']) {
    requireThat(await one(db,'SELECT 1 FROM aura_action_policies WHERE code=$1',[code]),'aura-barème','Barème d’essai manquant : '+code)
    await db.query('UPDATE aura_action_policies SET enabled=true WHERE code=$1',[code])
  }
  // Register the usual four-cycle feedback tracker if the period is free.
  let pilot:string|null=null
  const overlapping=await one(db,'SELECT id FROM pilot_sessions WHERE first_cycle<=$2 AND first_cycle+3>=$1',[n,n+foundingTrialTerms.cycles-1])
  if(!overlapping) {
    pilot=randomUUID()
    await db.query('INSERT INTO pilot_sessions(id,first_cycle,opened_by) VALUES($1,$2,$3)',[pilot,n,a.id])
    await db.query('INSERT INTO pilot_houses(pilot,house) SELECT $1,unnest($2::text[])',[pilot,foundingHouses])
  }
  const detail:FoundingTrial={firstCycle:n,lastCycle:n+foundingTrialTerms.cycles-1,registrar:a.id,pilot}
  await post(db,{id:foundingTrialKey,cycle:null,kind:'manoeuvres-fondatrices',label:source,actor:a.id,detail:{...detail}},[])
  await audit(db,a.id,'régie.manoeuvres.préparer','six-duchés',source+' · Cycles '+detail.firstCycle+' à '+detail.lastCycle)
  return n
}

// Called by the normal opening calculation, after standard grants and before
// production. Forecast rolls this entire operation back. The ledger prevents
// replenishment after spending, losses, restart or repeated requests.
export async function openFoundingResources(db:Db,n:number) {
  const trial=await foundingTrialAt(db,n)
  if(!trial)return undefined
  if(n===trial.firstCycle)for(const home of foundingHomeworlds) {
    const id='manoeuvres-fondatrices/maison/'+home.house
    if(await one(db,'SELECT 1 FROM eco_operations WHERE id=$1',[id]))continue
    const owner=houseAccount(home.house)
    const {used,cap}=await storage(db,home.fief,n)
    const t=foundingTrialTerms
    const credits=Math.max(0,t.credits-await available(db,owner,'C'))
    const v=Math.max(0,t.vivres-await available(db,owner,'V',home.fief))
    const a=Math.max(0,t.alliages-await available(db,owner,'A',home.fief))
    const nacre=Math.max(0,t.nacre-await available(db,owner,'N',home.fief))
    const passes=Math.max(0,t.passeurs-await available(db,porters,'N',home.fief))
    requireThat(used.V+v<=cap.V&&used.A+a<=cap.A&&used.N+nacre+passes<=cap.N,
      'capacité','Le dépôt de '+home.house+' ne peut recevoir la dotation sans dépasser sa capacité. Libérez le stock existant.')
    const from='source:manoeuvres-fondatrices'
    const moves:Move[]=[{asset:'C',units:credits,from,to:owner},
      {asset:'V',units:v,from,to:owner,fief:home.fief},{asset:'A',units:a,from,to:owner,fief:home.fief},
      {asset:'N',units:nacre,from,to:owner,fief:home.fief},{asset:'N',units:passes,from,to:porters,fief:home.fief}]
    await post(db,{id,cycle:n,kind:'dotation-manoeuvres-maison',label:'Trésor et dépôts des manœuvres fondatrices',actor:trial.registrar,
      detail:{house:home.house,fief:home.fief,credits,v,a,nacre,passeurs:passes}},moves)
    await db.query(`INSERT INTO eco_buildings(fief,kind,active_from,source) VALUES($1,'chantier naval',$2,$3)
      ON CONFLICT(fief,kind) DO NOTHING`,[home.fief,n,id])
  }
  const players=await grantFoundingTestPlayers(db,n)
  return {players,cycle:n,lastCycle:trial.lastCycle}
}

export async function foundingExerciseModes(db:Db,n:number) {
  if(!await foundingTrialAt(db,n))return
  // Temporary free trial permission, not a forged vote or a lasting house mode.
  await db.query("UPDATE eco_modes SET mode='Expansion' WHERE cycle=$1 AND house=ANY($2::text[])",[n,foundingHouses])
}

export async function openFoundingForces(db:Db,n:number) {
  const trial=await foundingTrialAt(db,n)
  if(!trial)return undefined
  const land:string[]=[],fleet:string[]=[]
  for(const home of foundingHomeworlds) {
    // Import ordinary founding legions first (openWar). If a duchy already has
    // an active force, it keeps it; only missing forces are supplied once.
    if(n===trial.firstCycle) {
      if(!await one(db,`SELECT 1 FROM war_units u JOIN war_groups g ON g.id=u.army
        WHERE g.house=$1 AND NOT g.orbital AND u.retired IS NULL LIMIT 1`,[home.house])) {
        await registerLegion(db,n,home.house,home.fief,'manoeuvres-fondatrices-'+home.house)
        land.push(home.house)
      }
      if(!await one(db,`SELECT 1 FROM war_units u JOIN war_groups g ON g.id=u.army
        WHERE g.house=$1 AND g.orbital AND u.retired IS NULL LIMIT 1`,[home.house])) {
        await launchSquadron(db,n,home.house,home.fief,'manoeuvres-fondatrices-'+home.house)
        fleet.push(home.house)
      }
    }
    await db.query(`INSERT INTO war_warrants(cycle,house,decision,credits,registrar)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(cycle,house) DO NOTHING`,[n,home.house,
      source+' · enveloppe d’exercice (sans scrutin simulé)',foundingTrialTerms.budget,trial.registrar])
  }
  return {land,fleet,mandats:foundingHouses.length}
}
