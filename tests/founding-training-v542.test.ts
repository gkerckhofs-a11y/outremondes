
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { one, pool, rows, transaction, type Actor } from '../lib/db'
import { available, houseAccount, personalAccount, latestCycle, post } from '../lib/economy-ledger'
import { foundingTrial, foundingTrialTerms, grantFoundingTestPlayer } from '../lib/founding-test-grants'
import { foundingTrainingAction } from '../lib/founding-training-action'
import { foundingHomeworlds } from '../lib/founding-training'
import { auraBalance } from '../lib/aura'
import { warAuraAction } from '../lib/war-aura'
import { commandRight, warMap } from '../lib/war-command'
import { navalAction, porters } from '../lib/war-orbit'
import { launchMode } from '../lib/feudal-v54'
import { assignCanonicalPlayer } from '../lib/dynasty-assignment'
import { migrate } from '../lib/setup'
import { makeFixtureActor, freeze, publishStep } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'

test('Manœuvres fondatrices : six duchés, ouverture atomique, dotations uniques, Aura et exercice orbital réel',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_PREMIUM_LAUNCH:'offert'})
  delete process.env.OUTRECIEL_V51_LEGAL
  const db=pool()
  try {
    await migrate()
    const staff:Actor={id:randomUUID(),elevated:true}
    await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,'Régie des manœuvres','-','recette',true,'test')",[staff.id,staff.id+'@example.test'])
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
    const dukes=new Map<string,Awaited<ReturnType<typeof makeFixtureActor>>>()
    for(const home of foundingHomeworlds) {
      const duke=await makeFixtureActor(home.house,'Duc de recette '+home.house,['COMMANDEMENT'])
      dukes.set(home.house,duke)
      const act=await one(db,"INSERT INTO acts(house,kind,actor,details) VALUES($1,'désignation-ducale-v54',$2,'{}') RETURNING id",[home.house,staff.id])
      await db.query('INSERT INTO titles(house,person,act) VALUES($1,$2,$3)',[home.house,duke.person,act!.id])
    }
    const varkhan=dukes.get('varkhan')!,kryos=dukes.get('kryos')!
    // Ordinary credits must survive. First test the all-or-nothing validation.
    await transaction(c=>post(c,{id:'avoir-avant-essai',cycle:null,kind:'essai',label:'Avoir antérieur',detail:{}},[
      {asset:'C',units:7,from:'source:essai',to:houseAccount('varkhan')},
      {asset:'C',units:24,from:'source:essai',to:personalAccount(varkhan.person)},
    ]))
    const start=(a:Actor=staff)=>transaction(c=>foundingTrainingAction(c,a,{operation:'ouvrir',confirmer:'oui'}))
    await assert.rejects(start(varkhan),{code:'mandat_absent'})
    await assert.rejects(start({...staff,elevated:false}),{code:'mandat_absent'})
    await db.query("UPDATE fiefs SET controller='kryos' WHERE id='veyr'")
    await assert.rejects(start(),{code:'manoeuvres'})
    assert.equal(await foundingTrial(db),undefined)
    assert.equal(await latestCycle(db),undefined)
    assert.equal((await one(db,'SELECT count(*)::int n FROM war_sites'))?.n,0)
    await db.query("UPDATE fiefs SET controller='varkhan' WHERE id='veyr'")
    await start()
    const trial=(await foundingTrial(db))!
    assert.equal(trial.firstCycle,1)
    assert.equal(trial.lastCycle,4)
    assert.equal(await launchMode(db),'legacy')
    assert.equal((await latestCycle(db))?.number,1)
    assert.equal((await latestCycle(db))?.trading,true)
    assert.equal((await one(db,"SELECT count(*)::int n FROM individual_cycle_modules WHERE cycle=1 AND module IN ('cohortes','orbite','lettres','distribution')"))?.n,4)
    assert.equal((await one(db,"SELECT count(*)::int n FROM eco_modes WHERE cycle=1 AND mode='Expansion'"))?.n,6)
    assert.equal((await one(db,"SELECT count(*)::int n FROM houses WHERE state='historique' AND mode='Conservation'"))?.n,6)
    assert.equal((await one(db,"SELECT count(*)::int n FROM war_warrants WHERE cycle=1 AND active AND credits=20"))?.n,6)
    assert.equal((await one(db,"SELECT count(*)::int n FROM pilot_readings WHERE pilot=$1 AND cycle=1 AND phase='ouverture'",[trial.pilot]))?.n,6)
    const sites=await warMap(db,1)
    for(const home of foundingHomeworlds) {
      const duke=dukes.get(home.house)!
      const owner=houseAccount(home.house)
      assert.ok(sites.some(s=>s.id===home.fief&&!s.protected))
      assert.ok(await available(db,owner,'C')>=foundingTrialTerms.credits)
      assert.ok(await available(db,owner,'V',home.fief)>=foundingTrialTerms.vivres)
      assert.ok(await available(db,owner,'A',home.fief)>=foundingTrialTerms.alliages)
      assert.ok(await available(db,owner,'N',home.fief)>=foundingTrialTerms.nacre)
      assert.equal(await available(db,porters,'N',home.fief),foundingTrialTerms.passeurs)
      const forces=await rows(db,'SELECT g.id,g.orbital FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL WHERE g.house=$1 ORDER BY g.orbital',[home.house])
      assert.deepEqual(forces.map(g=>g.orbital),[false,true])
      for(const force of forces)assert.ok(await commandRight(db,duke.id,force.id,1))
      assert.equal((await auraBalance(db,duke,duke.person))?.available,20)
      assert.ok(await available(db,personalAccount(duke.person),'C')>=20)
    }
    assert.equal(await available(db,personalAccount(varkhan.person),'C'),24)
    assert.equal((await one(db,"SELECT count(*)::int n FROM eco_operations WHERE kind='dotation-manoeuvres-maison'"))?.n,6)
    assert.equal((await one(db,"SELECT count(*)::int n FROM eco_operations WHERE kind='dotation-manoeuvres-joueur'"))?.n,6)
    // Repeated initialization neither opens another cycle nor reissues a grant.
    await start()
    assert.equal((await latestCycle(db))?.number,1)
    assert.equal((await one(db,"SELECT count(*)::int n FROM war_units"))?.n,12)
    await transaction(c=>post(c,{id:'achat-avant-rattrapage',cycle:1,kind:'essai',label:'Dépense témoin',detail:{}},[
      {asset:'C',units:5,from:personalAccount(varkhan.person),to:'puits:essai'},
    ]))
    assert.equal(await transaction(c=>grantFoundingTestPlayer(c,varkhan.id)),false)
    assert.equal(await available(db,personalAccount(varkhan.person),'C'),19)
    const late=await makeFixtureActor('varkhan','Nouvel inscrit de recette')
    assert.equal(await transaction(c=>grantFoundingTestPlayer(c,late.id)),true)
    assert.equal(await transaction(c=>grantFoundingTestPlayer(c,late.id)),false)
    assert.equal(await available(db,personalAccount(late.person),'C'),20)
    assert.equal((await auraBalance(db,late,late.person))?.available,20)
    await db.query("UPDATE launch_v54 SET mode='fondateurs' WHERE singleton")
    const canonical=randomUUID(), player=randomUUID()
    const sheet={nom:'Personnage canonique de recette',vie:'vivant'}
    await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,'Interprète de recette','-','recette',true,'test')",[player,player+'@example.test'])
    await db.query("INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at,approved_by) VALUES('essai-manoeuvres','recette','[]','[]',now(),$1)",[staff.id])
    await db.query("UPDATE houses SET listed=true WHERE id='varkhan'")
    await db.query("INSERT INTO people(id,house,historical,state,sheet) VALUES($1,'varkhan',false,'distribution',$2)",[canonical,sheet])
    await db.query("INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status) VALUES($1,'ESSAI-MANOEUVRES','essai-manoeuvres','varkhan',$2,$1,'réservé')",[canonical,sheet])
    const attribution={role:canonical,compte:player,motif:'Attribution de recette',confirmer:'oui'}
    await transaction(c=>assignCanonicalPlayer(c,staff,attribution))
    await transaction(c=>assignCanonicalPlayer(c,staff,attribution))
    assert.ok(await available(db,personalAccount(canonical),'C')>=20)
    assert.equal((await auraBalance(db,{id:player,elevated:false},canonical))?.available,20)
    // Exercise a real hostile orbital order using the official engine, not a mock.
    const fleet=(await one(db,"SELECT id FROM war_groups WHERE house='varkhan' AND orbital"))!.id
    const defender=(await one(db,"SELECT id FROM war_groups WHERE house='kryos' AND orbital"))!.id
    await assert.rejects(transaction(c=>navalAction(c,late,{operation:'ordre',ordre:'attaquer',cycle:'1',groupe:fleet,cible:'kareth',version:'0'})),{code:'mandat'})
    await transaction(c=>navalAction(c,staff,{operation:'passage',cycle:'1',groupe:fleet,destination:'kareth',depot:'veyr',actif:'oui'}))
    await transaction(c=>navalAction(c,varkhan,{operation:'ordre',ordre:'attaquer',cycle:'1',groupe:fleet,cible:'kareth',version:'0'}))
    await transaction(c=>navalAction(c,kryos,{operation:'ordre',ordre:'défendre',cycle:'1',groupe:defender,version:'0'}))
    const order=(await one(db,'SELECT aura_cost FROM war_orders WHERE cycle=1 AND army=$1',[fleet]))!
    assert.ok(order.aura_cost>0)
    await transaction(c=>warAuraAction(c,varkhan,{operation:'signer',accord:'oui',cycle:'1',groupe:fleet,version:'1',points:String(order.aura_cost)}))
    await freeze(staff,1)
    assert.equal((await one(db,'SELECT permissions FROM war_freezes WHERE cycle=1'))?.permissions[fleet],true)
    await publishStep(staff,1,'publier')
    assert.ok(await one(db,'SELECT result FROM war_reports WHERE cycle=1 AND army=$1',[fleet]))
    assert.equal((await auraBalance(db,varkhan,varkhan.person))?.available,20-order.aura_cost)
    assert.equal((await one(db,"SELECT count(*)::int n FROM pilot_readings WHERE pilot=$1 AND cycle=1 AND phase='clôture'",[trial.pilot]))?.n,6)
    // New openings do not replenish spent stocks or create replacements.
    await publishStep(staff,2,'ouvrir')
    assert.equal((await one(db,"SELECT count(*)::int n FROM eco_operations WHERE kind='dotation-manoeuvres-maison'"))?.n,6)
    assert.equal((await one(db,"SELECT count(*)::int n FROM eco_operations WHERE kind='dotation-manoeuvres-joueur'"))?.n,8)
    assert.equal((await one(db,"SELECT count(*)::int n FROM war_units"))?.n,12)
    assert.equal((await one(db,"SELECT count(*)::int n FROM war_warrants WHERE cycle=2 AND active"))?.n,6)
    await db.query("UPDATE launch_v54 SET mode='public' WHERE singleton")
    const publicPlayer=await makeFixtureActor('varkhan','Inscrit public de recette')
    assert.equal(await transaction(c=>grantFoundingTestPlayer(c,publicPlayer.id)),false)
  } finally {delete process.env.OUTRECIEL_PREMIUM_LAUNCH;await closeTestPool(db);await cluster.stop()}
})
