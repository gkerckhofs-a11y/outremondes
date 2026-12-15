import { publicWorlds } from './atlas'
import { individualModule } from './individual-modules'
import { transportNetwork } from './marches'
import { publicSystem, discoveryShareTotal, prepareCollectiveDiscovery } from './collective-discoveries'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { civilPresence } from './civil-travel'
import { economyTest, openForOrders, personalAccount, post } from './economy-ledger'
import { profile, uuid, type Professional } from './professional'
import { collectiveBudget, releaseCollectiveFunding } from './collective-budget'

export async function collectiveRendezvous(db: Db, expedition: string, person: string) {
  const mission = await one(db,`SELECT m.world FROM collective_missions_v51 m
    JOIN collective_expeditions_v51 e ON e.id=m.expedition
    JOIN collective_crew_v51 c ON c.expedition=e.id
    WHERE e.id=$1 AND c.person=$2 AND c.consent='accepté' AND e.state IN ('préparation','en route')`,[expedition,person])
  if (!mission) return null
  const members = await rows(db,`SELECT c.person,coalesce(nullif(p.sheet->>'nom',''),'Personnage') AS name,
    CASE WHEN active.id IS NULL THEN 'Indisponible'
         WHEN j.destination=$2 THEN 'En route vers le rendez-vous'
         WHEN j.id IS NULL AND l.world=$2 THEN 'Sur place'
         ELSE 'Attendu' END AS status
    FROM collective_crew_v51 c JOIN people p ON p.id=c.person
    LEFT JOIN pro_players active ON active.id=p.id LEFT JOIN civil_locations l ON l.person=p.id
    LEFT JOIN civil_journeys j ON j.person=p.id AND j.state='en cours'
    WHERE c.expedition=$1 AND c.consent='accepté' ORDER BY name,c.person`,[expedition,mission.world])
  const mine = members.find(member=>member.person===person)
  let travelHref:string|null=null
  if (mine?.status==='Attendu' && await individualModule(db,'voyages')) {
    const [world] = await publicWorlds(db,mission.world)
    if (world && (await transportNetwork(db)).systems.some(system=>system.name===world.system)) {
      travelHref='/jeu/voyages?destination='+encodeURIComponent(world.id)
    }
  }
  return {members,travelHref}
}

export async function authorizeCollectiveMission(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  requireThat(process.env.OUTRECIEL_V51_COLLECTIVE==='1' && await economyTest(db),'campagne','Les expéditions collectives ne sont pas ouvertes pour cette campagne.')
  const id=uuid(f.id), e=await one(db,'SELECT * FROM collective_expeditions_v51 WHERE id=$1 FOR UPDATE',[id])
  requireThat(e?.state==='préparation','mission','Le projet doit être en préparation.')
  const lead=await one(db,'SELECT stages FROM pro_leads WHERE id::text=$1',[e.scenario])
  requireThat(lead?.stages?.length===3 && await one(db,'SELECT 1 FROM fiefs WHERE id=$1',[f.monde]),'mission','Une piste préparée et un lieu existant sont nécessaires.')
  requireThat(!await one(db,'SELECT 1 FROM collective_missions_v51 WHERE expedition=$1',[id]),'mission','La mission est déjà autorisée ; sa version est figée.')
  await db.query('INSERT INTO collective_missions_v51(expedition,world,stages,registrar,source) VALUES($1,$2,$3,$4,$5)',[id,f.monde,JSON.stringify(lead.stages),a.id,field(f,'source',300)])
  for (const phase of [1,2,3]) {
    const choices=['a','b'].map(option=>({option,label:field(f,'choix_'+phase+'_'+option,180,false),
      result:field(f,'issue_'+phase+'_'+option,1200,false)}))
    if (choices.every(choice=>!choice.label && !choice.result)) continue
    requireThat(choices.every(choice=>choice.label && choice.result) &&
      choices[0].label.toLowerCase()!==choices[1].label.toLowerCase(),
      'scène','Renseignez deux choix différents et leurs issues pour cette phase.')
    for (const choice of choices) await db.query(`INSERT INTO collective_scene_choices_v51(expedition,phase,option,label,result)
      VALUES($1,$2,$3,$4,$5)`,[id,phase,choice.option,choice.label,choice.result])
  }
  const secret=await one<{world:string;system_name:string}>(db,`SELECT d.world,w.system_name FROM secrets_expedition_requests r
    JOIN secrets_localizations l ON l.id=r.localization JOIN secrets_destinations d ON d.id=l.destination JOIN fiefs w ON w.id=d.world
    WHERE r.lead=$1 AND r.state='prepared'`,[e.scenario])
  const kind=secret && !await publicSystem(db,secret.system_name)?'système':'monde'
  if(secret){
    requireThat(!f.cible||f.cible===secret.world,'secrets-cible','La destination doit correspondre à la localisation reconnue.')
    requireThat(!f.type_decouverte||!f.cible||f.type_decouverte===kind,'secrets-cible','Le type de découverte doit correspondre au registre actuel.')
  }
  await prepareCollectiveDiscovery(db,secret?{...f,cible:secret.world,type_decouverte:kind}:f,id,f.monde)
  await audit(db,a.id,'collectif-mission-autorisée',id)
}
async function localCrew(db:Db,e:Record<string,any>,world:string) {
  const crew=await rows(db,"SELECT person FROM collective_crew_v51 WHERE expedition=$1 AND consent='accepté' ORDER BY person",[e.id])
  requireThat(crew.length>=2 && crew.length<=6,'équipage','Deux à six membres doivent avoir accepté.')
  for(const c of crew) {
    const active=await profile(db,c.person), presence=await civilPresence(db,c.person)
    requireThat(active && presence.world===world && !presence.enRoute,'présence','Chaque membre doit être disponible sur le lieu de la mission. Les déplacements suivent le parcours de voyage.')
  }
  return crew
}
export async function collectiveMissionAction(db:Db,a:Actor,p:Professional,e:Record<string,any>,f:Fields) {
  const mission=await one(db,'SELECT * FROM collective_missions_v51 WHERE expedition=$1',[e.id])
  requireThat(mission,'mission','Le scénario doit être autorisé avant l’appareillage.')
  if (f.operation === 'collectif-demander-publication') {
    requireThat(e.leader === p.id && f.accord === 'oui', 'mandat', 'Le chef doit confirmer la demande de publication.')
    const requested = await one(db, `UPDATE collective_discoveries_v51 SET publication_requested_at=now()
      WHERE expedition=$1 AND recognized_at IS NOT NULL AND publication_requested_at IS NULL AND published_at IS NULL RETURNING expedition`, [e.id])
    requireThat(requested, 'découverte', 'Aucune découverte reconnue à publier.')
    return
  }
  if(['collectif-pause','collectif-prêt'].includes(f.operation)) {
    requireThat(e.state==='en route','mission','Seule une mission en cours peut être mise en pause ou reprise.')
    if(f.operation==='collectif-pause') await db.query(`INSERT INTO collective_pauses_v51(expedition,person) VALUES($1,$2)
      ON CONFLICT(expedition,person) DO UPDATE SET active=true,paused_at=now(),resumed_at=NULL`,[e.id,p.id])
    else {
      requireThat(await one(db,'SELECT 1 FROM collective_pauses_v51 WHERE expedition=$1 AND person=$2 AND active',[e.id,p.id]),'pause','Vous n’avez pas de demande de pause en cours.')
      await db.query("UPDATE collective_replacements_v51 SET state='annulé' WHERE expedition=$1 AND outgoing=$2 AND state='proposé'",[e.id,p.id])
      await db.query('UPDATE collective_pauses_v51 SET active=false,resumed_at=now() WHERE expedition=$1 AND person=$2',[e.id,p.id])
    }
    return
  }
  const n=await openForOrders(db,Number(f.cycle))
  if(f.operation==='collectif-retour') {
    requireThat(e.leader===p.id && e.state==='en route','mandat','Le chef confirme le retour anticipé.')
    await db.query("UPDATE collective_replacements_v51 SET state='annulé' WHERE expedition=$1 AND state='proposé'",[e.id])
    await releaseCollectiveFunding(db,a,e.id,n)
    await db.query("UPDATE collective_expeditions_v51 SET state='retour' WHERE id=$1",[e.id]);return
  }
  requireThat(!await one(db,'SELECT 1 FROM collective_pauses_v51 WHERE expedition=$1 AND active',[e.id]),'pause','La mission est en pause. Chaque membre concerné doit confirmer sa disponibilité avant la reprise.')
  const crew=await localCrew(db,e,mission.world)
  if(f.operation==='collectif-départ') {
    requireThat(e.leader===p.id && p.profession==='EXPLORATEUR' && e.state==='préparation' && f.accord==='oui','départ','Le chef habilité doit confirmer l’appareillage.')
    requireThat(!e.proposed_leader && !await one(db,"SELECT 1 FROM collective_crew_v51 WHERE expedition=$1 AND consent='invité'",[e.id]),'équipage','Les invitations et la relève doivent être résolues avant le départ.')
    const total = await discoveryShareTotal(db,e.id), shares=await rows(db,'SELECT * FROM collective_reward_shares_v51 WHERE expedition=$1',[e.id])
    requireThat(shares.length===crew.length && shares.every(s=>s.signed_at && crew.some(c=>c.person===s.person)) && shares.reduce((n,s)=>n+s.points,0)===total,'partage',`Chaque membre doit signer le partage de ${total} points avant le départ.`)
    const funds=await rows(db,"SELECT * FROM collective_funding_v51 WHERE expedition=$1 AND state='réservé' ORDER BY id",[e.id])
    for(const [asset,cost] of Object.entries(collectiveBudget)) requireThat(funds.filter(x=>x.asset===asset).reduce((n,x)=>n+x.units,0)===cost,'budget','Le budget doit être intégralement réservé.')
    for(const x of funds) {
      requireThat(crew.some(c=>c.person===x.person),'budget','Un contributeur n’appartient plus à l’équipage.')
      if(x.asset==='I') {
        const r=await one(db,"SELECT 1 FROM aura_reservations WHERE reference=$1 AND person=$2 AND amount=$3 AND state='reserved'",['collectif/'+x.id,x.person,x.units])
        requireThat(r,'budget','Une contribution d’Aura n’est plus disponible.')
        await post(db,{id:'collectif/départ/'+x.id,cycle:n,kind:'aura-engagement',label:'Appareillage collectif',actor:a.id,detail:{expedition:e.id,contribution:x.id}},[{asset:'I',units:x.units,from:personalAccount(x.person),to:'puits:aura'}])
        await db.query("UPDATE aura_reservations SET state='committed',resolved_at=now() WHERE reference=$1",['collectif/'+x.id])
        await db.query("UPDATE collective_funding_v51 SET state='engagé',spent=units WHERE id=$1",[x.id])
      } else requireThat(x.asset==='C'||x.fief===mission.world,'dépôt','Les matières doivent être réunies au lieu de mission avant le départ.')
    }
    await db.query("UPDATE collective_expeditions_v51 SET state='en route',phase=1 WHERE id=$1",[e.id]);return
  }
  requireThat(e.state==='en route','mission','La mission n’est pas en cours.')
  if(f.operation==='collectif-contribuer-phase') {
    requireThat(['CARTOGRAPHIE','NAVIGATION','ANALYSE','RECHERCHE'].includes(f.competence) && p.skills.includes(f.competence),'compétence','Choisissez une compétence que vous possédez.')
    await db.query('INSERT INTO collective_contributions_v51(expedition,phase,person,skill) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[e.id,e.phase,p.id,f.competence]);return
  }
  requireThat(f.operation==='collectif-confirmer-phase' && e.leader===p.id,'mandat','Le chef confirme la décision du groupe.')
  const contributions=await rows(db,'SELECT c.person,c.skill,p.skills FROM collective_contributions_v51 c JOIN pro_players p ON p.id=c.person WHERE c.expedition=$1 AND c.phase=$2',[e.id,e.phase])
  const valid=contributions.filter(c=>c.skills.includes(c.skill)&&crew.some(m=>m.person===c.person))
  requireThat(valid.some(c=>c.skill==='CARTOGRAPHIE' && valid.some(o=>o.person!==c.person && ['NAVIGATION','ANALYSE','RECHERCHE'].includes(o.skill))),'compétences','Deux personnages distincts doivent contribuer : Cartographie et Navigation, Analyse ou Recherche.')
  const choices=await rows(db,'SELECT option,label,result FROM collective_scene_choices_v51 WHERE expedition=$1 AND phase=$2',[e.id,e.phase])
  const choice=choices.find(option=>option.option===f.choix)
  requireThat(choices.length ? Boolean(choice) : !f.choix,'scène','Confirmez un choix de la phase en cours.')
  for(const [asset,cost] of [['C',2],['V',1],['A',1]] as const) {
    let remaining:number=cost
    for(const x of await rows(db,"SELECT * FROM collective_funding_v51 WHERE expedition=$1 AND asset=$2 AND state='réservé' ORDER BY id",[e.id,asset])) {
      const units=Math.min(remaining,x.units-x.spent)
      if(!units)continue
      await post(db,{id:`collectif/phase/${e.id}/${e.phase}/${x.id}`,cycle:n,kind:'expédition',label:'Phase de mission confirmée',actor:a.id,detail:{expedition:e.id,phase:e.phase}},[{asset,units,from:'séquestre:collectif/'+x.id,to:'puits:expédition',fief:x.fief??undefined}])
      await db.query("UPDATE collective_funding_v51 SET spent=spent+$2,state=CASE WHEN spent+$2=units THEN 'engagé' ELSE state END WHERE id=$1",[x.id,units]);remaining-=units
    }
    requireThat(remaining===0,'budget','La réserve de cette phase est insuffisante.')
  }
  await db.query('INSERT INTO collective_log_v51(expedition,phase,result,choice_label) VALUES($1,$2,$3,$4)',[e.id,e.phase,choice?.result??mission.stages[e.phase-1],choice?.label??null])
  await db.query("UPDATE collective_expeditions_v51 SET phase=least(3,phase+1),state=CASE WHEN phase=3 THEN 'retour' ELSE state END WHERE id=$1",[e.id])
}
