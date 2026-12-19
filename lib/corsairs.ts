import {registry} from './course-companies'
import { treatyActions, openRansom, ransomAction, ransomEnabled, settleSales } from './ransoms'
import { createHash } from 'node:crypto'
import { allowed, audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, available, economyTest, houseAccount, latestCycle, personalAccount, post } from './economy-ledger'
import { individualModule, requireIndividualModule } from './individual-modules'
import { isLord } from './war-command'
import { transportNetwork } from './marches'
import { uuid } from './professional'
import {hazards,patrols,traceRaid} from './course-watch'
import {courseDraw} from './course-draw'
import { passageQuote,corridorRisk,splitPrize } from './course-rules'

const box=(id:string)=>'séquestre:rançon/'+id
const roll=(seed:string,person:string,cycle:number,purpose:string)=>createHash('sha256').update([seed,person,cycle,purpose].join('/')).digest().readUInt32BE(0)%100
const integer=(s:string,min:number,max:number)=>{const v=Number(s);requireThat(/^\d+$/.test(s)&&Number.isInteger(v)&&v>=min&&v<=max,'montant','Ce montant dépasse les limites du barème.');return v}
type Incident = {journey:string;cycle:number;person:string;house:string;until_at:Date;state:string;demand:number;offer:number|null;revision:number;expired:boolean}
export async function rollIncident(db:Db,j:{id:string;route:string[];destination?:string},person:{id:string;account:string;house:string},n:number,consent:boolean,acknowledged=false,plan=1) {
  if(j.route.length<2 || !await individualModule(db,'corsaires',n))return
  const sales=await ransomEnabled(db)
  if(sales)requireThat(acknowledged,'capture','Les règles de capture ont changé. Rechargez votre itinéraire avant de partir.')
  if(!sales&&!consent)return
  if(await one(db,`SELECT FROM ransom_sales r JOIN corsair_incidents i USING(journey)
    WHERE i.person=$1 AND r.released>now()-interval '72 hours'`,[person.id]))return
  if(sales&&await one(db,"SELECT FROM people WHERE id=$1 AND active_at>now()-interval '7 days'",[person.id]))return
  if(await one(db,'SELECT 1 FROM corsair_incidents WHERE cycle=$1 AND person=$2 UNION ALL SELECT 1 FROM corsair_draws WHERE journey=$3',[n,person.id,j.id]))return
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('course/cycle/'||$1::text,0))",[n])
  const missions=await rows(db,`SELECT m.id,m.seed,c.* ,m.id AS mandate FROM corsair_commissions m JOIN corsair_companies c ON c.id=m.company
    WHERE m.cycle=$1 AND m.rival=$2 AND c.zone=ANY($3) AND m.scope<>'fret' AND m.cargo_hits+
    (SELECT count(*) FROM corsair_incidents i JOIN corsair_draws d USING(journey) JOIN corsair_commissions other ON other.id=d.commission
      WHERE other.company=c.id AND i.cycle=$1)<least(c.capacity,3) ORDER BY CASE WHEN $4::boolean THEN c.chance END DESC,m.id LIMIT 2`,[n,person.house,j.route,sales])
  if(sales){
    const covered=!!await one(db,'SELECT FROM local_covers WHERE person=$1 AND account=$2 AND cycle=$3 AND active',[person.id,person.account,n])
    const danger=await hazards(db,n)
    const escort=await patrols(db,person.house,n)
    const support=await (await import('./relief-support')).reliefPatrols(db,person.id,n)
    const {thresholds}=passageQuote(plan,1,corridorRisk(j.route,danger),missions.map(m=>m.chance),covered,support(j.destination??"",j.route)||j.route.some(id=>escort.has(id)))
    const draw=courseDraw.next()
    const hit=thresholds.findIndex(limit=>draw<limit)
    const attacker=hit>0?missions[hit-1]:null
    await db.query('INSERT INTO corsair_draws VALUES($1,$2,$3,$4,$5)',[j.id,attacker?.mandate??null,person.id,n,Math.floor(draw/100)])
    if(hit<0)return
    await db.query(`INSERT INTO corsair_incidents(journey,cycle,person,house,until_at,state,demand)
      VALUES($1,$2,$3,$4,now()+interval '24 hours','incident',$5)`,[j.id,n,person.id,person.house,Math.max(1,attacker?.ransom??3)])
    if(attacker)await traceRaid(db,attacker.mandate,j.id,n,'abordage')
    return openRansom(db,j.id)
  }
  const mission=missions[0]
  if(!mission)return
  const outcome=roll(mission.seed,person.id,n,'rencontre')
  await db.query('INSERT INTO corsair_draws VALUES($1,$2,$3,$4,$5)',[j.id,mission.mandate,person.id,n,outcome])
  if(outcome>=mission.chance)return
  await db.query(`INSERT INTO corsair_incidents(journey,cycle,person,house,until_at,state,demand)
    VALUES($1,$2,$3,$4,statement_timestamp()+make_interval(hours=>$5),'incident',$6)`,[j.id,n,person.id,person.house,mission.hours,mission.ransom])

  await db.query("INSERT INTO corsair_notices(journey,person,chapter,company,body) VALUES($1,$2,'rencontre',$3,$4)",[j.id,person.id,mission.name,'Nos voiles vous attendent à la Porte. Vous pouvez tenter de nous échapper, ouvrir la négociation ou quitter la scène.'])
  await notify(db,person.account,'Message de '+mission.name+' · Une rencontre corsaire vous attend dans Voyages civils. Vous pouvez quitter cette scène à tout moment.')
}
async function release(db:Db,i:Incident,why:string,pay:boolean,cycle:number|null) {
  if(i.state==='libéré')return
  const pledges=await rows(db,"SELECT * FROM corsair_pledges WHERE journey=$1 AND state='réservé' ORDER BY id",[i.journey])
  let remaining=pay?i.demand:0
  const contract=pay?await one(db,`SELECT l.sponsor FROM corsair_draws d
    JOIN corsair_commissions l ON l.id=d.commission
    JOIN eco_operations o ON o.id='corsaire/mandat/'||l.id::text
    WHERE d.journey=$1 AND o.detail->>'part'='60'`,[i.journey]):null
  let share=contract?splitPrize(remaining,60).sponsor:0
  for(const p of pledges) {
    const paid=Math.min(remaining,p.units)
    const proceeds=Math.min(share,paid)
    share-=proceeds
    await post(db,{id:'corsaire/solde/'+p.id,cycle,kind:'rançon',label:'Clôture de la contribution',detail:{contribution:p.id}},
      [{asset:'C',units:paid-proceeds,from:box(p.id),to:'puits:corsaires'},...(proceeds?[{asset:'C' as const,units:proceeds,from:box(p.id),to:houseAccount(contract!.sponsor)}]:[]),{asset:'C',units:p.units-paid,from:box(p.id),to:p.payer}])
    await db.query('UPDATE corsair_pledges SET state=$2 WHERE id=$1',[p.id,paid?'payé':'rendu'])
    remaining-=paid
  }
  requireThat(!remaining,'rançon','Le paiement intégral doit être couvert.')
  await db.query("UPDATE corsair_incidents SET state='libéré',outcome=$2,revision=revision+1 WHERE journey=$1",[i.journey,why])
}
export async function expireIncidents(db:Db,cycle:number|null) {
  await settleSales(db)
  const expired=await rows<Incident>(db,"SELECT * FROM corsair_incidents WHERE NOT EXISTS(SELECT FROM ransom_sales r WHERE r.journey=corsair_incidents.journey) AND state<>'libéré' AND until_at<=statement_timestamp() ORDER BY journey FOR UPDATE")
  for(const incident of expired)await release(db,incident,'Délai écoulé',false,cycle)
}
export async function corsairAction(db:Db,a:Actor,f:Fields) {
  requireThat(await economyTest(db),'campagne','Les compagnies corsaires ne sont pas disponibles dans cette campagne.')
  const op=f.operation,member=await activeMember(db,a.id)
  if(op==='chambre'){
    await permit(db,a,'régie')
    requireThat(['ouvrir','fermer'].includes(f.choix),'chambre','Décision inconnue.')
    await db.query('INSERT INTO ransom_settings(enabled) VALUES($1) ON CONFLICT(singleton) DO UPDATE SET enabled=excluded.enabled',[f.choix==='ouvrir'])
    return audit(db,a.id,'chambre.'+f.choix,'corsaires')
  }
  if(treatyActions.includes(op)||op==='enchérir'||op==='libérer-prise')return ransomAction(db,a,f)
  if(op==='pavillon'){
    await permit(db,a,'régie')
    const c=registry.find(b=>b.id===f.pavillon)
    requireThat(c&&(await transportNetwork(db)).systemById.has(f.zone),'zone','Pavillon ou système inconnu.')
    const entry=await one(db,`INSERT INTO corsair_companies(id,name,zone,chance,capacity,price,ransom,hours,registrar,banner)
      VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,$6,24,$7,$8) ON CONFLICT(banner) DO NOTHING RETURNING id`,
      [c.name,f.zone,c.chance,c.capacity,c.price,c.ransom,a.id,c.id])
    if(entry)await audit(db,a.id,'corsaires.pavillon',entry.id)
    return
  }
  if(op==='compagnie'){
    await permit(db,a,'régie')
    requireThat((await transportNetwork(db)).systemById.has(f.zone),'zone','Choisissez un système existant.')
    await db.query('INSERT INTO corsair_companies VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [uuid(f.id),field(f,'nom',100),f.zone,integer(f.chance,0,100),integer(f.capacite,1,20),integer(f.prix,1,20),integer(f.rancon,0,20),integer(f.heures,1,48),a.id])
    return audit(db,a.id,'corsaires.compagnie',f.id)
  }
  if(op==='lettre'){
    const {cycle}=await requireIndividualModule(db,'corsaires',Number(f.cycle))
    requireThat(member && (await isLord(db,member)||await allowed(db,a,'lettre-de-course',member.house)),'mandat','Le titulaire ou son mandataire signe la lettre de course.')
    const house=member.house,id=uuid(f.id),company=uuid(f.compagnie)
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('course/cycle/'||$1::text,0))",[cycle])
    const scope=f.cible||'voyageurs'
    requireThat(scope==='voyageurs'||(['fret','mixte'].includes(scope)&&await ransomEnabled(db)),'lettre','Choisissez une cible disponible.')
    const previous=await one(db,'SELECT * FROM corsair_commissions WHERE id=$1',[id])
    if(previous){requireThat(previous.scope===scope && previous.company===company && previous.signer===a.id && previous.rival===f.rivale && previous.cycle===cycle,'référence','Lettre déjà employée.');return}
    const mode=await one(db,'SELECT mode FROM eco_modes WHERE house=$1 AND cycle=$2',[house,cycle])
    const rival=await one(db,"SELECT id FROM houses WHERE id=$1 AND listed AND state IN ('historique','reconnu')",[f.rivale])
    const c=await one(db,'SELECT * FROM corsair_companies WHERE id=$1',[company])
    requireThat(c && rival && rival.id!==house && mode?.mode==='Expansion','lettre','La lettre de course exige une Maison en Expansion et une Maison rivale reconnue.')
    requireThat(!await one(db,'SELECT 1 FROM corsair_commissions WHERE cycle=$1 AND company=$2',[cycle,company]),'compagnie','Cette compagnie est déjà engagée pour ce cycle.')
    requireThat(!await one(db,'SELECT 1 FROM corsair_commissions WHERE cycle=$1 AND sponsor=$2 OFFSET 1',[cycle,house]),'limite','Deux compagnies au maximum par Maison et par cycle.')
    requireThat(await available(db,houseAccount(house),'C')>=c.price,'crédits','Le budget ne couvre pas la lettre de course.')
    await db.query('INSERT INTO corsair_commissions(id,cycle,company,sponsor,rival,signer,scope) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,cycle,company,house,rival.id,a.id,scope])
    await post(db,{id:'corsaire/mandat/'+id,cycle,kind:'lettre de course',label:'Prestation confidentielle',actor:a.id,detail:{house,part:60}},[{asset:'C',units:c.price,from:houseAccount(house),to:'puits:corsaires'}])
    return
  }
  const i=await one<Incident>(db,'SELECT *,until_at<=statement_timestamp() AS expired FROM corsair_incidents WHERE journey=$1 FOR UPDATE',[uuid(f.voyage)])
  requireThat(!await one(db,'SELECT FROM ransom_sales WHERE journey=$1',[f.voyage]),'chambre','Consultez la Chambre des Rançons.')
  const staff=await allowed(db,a,'régie'),mine=!!member && member.id===i?.person
  const delegate=member && i && member.house===i.house && (await authority(db,a,i.house)).manage
  requireThat(i && (mine||delegate||staff),'incident','Cette intrigue est indisponible.')
  const now=await latestCycle(db),cycle=now?.state==='publié'?null:now?.number??null
  if(i.state==='libéré')return
  if(i.expired) return release(db,i,'Délai écoulé',false,cycle)
  if(op==='sortir'){requireThat(mine||staff,'incident','Le voyageur peut quitter la scène.');return release(db,i,'Retrait de la scène',false,cycle)}
  if(op==='contribuer'){
    requireThat(member && (mine||delegate),'mandat','Cette contribution demande un participant habilité.')
    const payer=f.compte==='personnel'?personalAccount(member.id):f.compte==='maison'&&delegate?houseAccount(member.house):''
    const units=integer(f.montant,1,20),id=uuid(f.id)
    const prior=await one(db,'SELECT * FROM corsair_pledges WHERE id=$1',[id])
    if(prior){requireThat(prior.journey===i.journey&&prior.payer===payer&&prior.units===units&&prior.actor===a.id,'référence','Contribution déjà engagée.');return}
    const pledged=Number((await one(db,"SELECT coalesce(sum(units),0) AS n FROM corsair_pledges WHERE journey=$1 AND state='réservé'",[i.journey]))!.n)
    requireThat(i.state==='captif' && payer && pledged+units<=i.demand && await available(db,payer,'C')>=units,'fonds','La bourse et la demande restante doivent couvrir la contribution.')
    await db.query('INSERT INTO corsair_pledges(id,journey,actor,payer,units) VALUES($1,$2,$3,$4,$5)',[id,i.journey,a.id,payer,units])
    await post(db,{id:'corsaire/contribution/'+id,cycle,kind:'contribution-rançon',label:'Contribution réservée',actor:a.id,detail:{contribution:id}},[{asset:'C',units,from:payer,to:box(id)}])
    if(pledged+units===i.demand)await release(db,i,'Rançon versée',true,cycle)
    return
  }
  requireThat(i.revision===Number(f.version),'version','La scène a évolué. Relisez son état.')
  if(op==='reddition'||op==='évasion'){
    requireThat(mine&&i.state==='incident','incident','Cette réponse appartient au voyageur.')
    const mission=await one(db,'SELECT m.seed,c.name FROM corsair_draws d JOIN corsair_commissions m ON m.id=d.commission JOIN corsair_companies c ON c.id=m.company WHERE d.journey=$1',[i.journey])
    if(op==='évasion' && roll(mission!.seed,i.person,i.cycle,'évasion')<50)return release(db,i,'Évasion narrative',false,cycle)
    if(!i.demand)return release(db,i,'Passage accordé',false,cycle)
    await db.query("UPDATE corsair_incidents SET state='captif',revision=revision+1 WHERE journey=$1",[i.journey])
    // Le signataire ne reçoit que l'identité de jeu et la Maison, après capture effective.
    await db.query(`INSERT INTO notifications(account,body)
      SELECT l.signer,'Prise confirmée · '||p.name||' · Maison '||h.name
      FROM corsair_draws d JOIN corsair_commissions l ON l.id=d.commission
      JOIN pro_players p ON p.id=d.person JOIN houses h ON h.id=p.house
      WHERE d.journey=$1 AND EXISTS(SELECT FROM pro_players signer WHERE signer.account=l.signer AND signer.house=l.sponsor)`,[i.journey])
    const body=mission!.name+' propose une libération contre '+i.demand+' crédits. Consultez le registre des voyages.'
    await db.query(`INSERT INTO corsair_notices(journey,person,chapter,company,body) SELECT $4,p.id,'négociation',$5,$2 FROM pro_players p WHERE p.id=$1 OR
      EXISTS(SELECT FROM titles t WHERE t.house=$3 AND t.person=p.id AND t.ended_at IS NULL) ON CONFLICT DO NOTHING`,[i.person,body,i.house,i.journey,mission!.name])
    await db.query(`INSERT INTO notifications(account,body) SELECT DISTINCT p.account,$2 FROM pro_players p WHERE p.id=$1 OR
      EXISTS(SELECT FROM titles t WHERE t.house=$3 AND t.person=p.id AND t.ended_at IS NULL)`,[i.person,body,i.house])
  } else if(op==='négocier'){
    requireThat((mine||delegate)&&i.state==='captif','rançon','La Maison ou le voyageur peut proposer un montant.')
    await db.query('UPDATE corsair_incidents SET offer=$2,revision=revision+1 WHERE journey=$1',[i.journey,integer(f.montant,0,i.demand)])
  } else {
    requireThat(staff&&i.offer!==null&&op==='accepter-offre','médiation','Le greffe arbitre la réponse de la compagnie.')
    if(i.offer===0)return release(db,i,'Médiation',false,cycle)
    await db.query('UPDATE corsair_incidents SET demand=offer,offer=NULL,revision=revision+1 WHERE journey=$1',[i.journey])
    const already=Number((await one(db,"SELECT coalesce(sum(units),0) AS n FROM corsair_pledges WHERE journey=$1 AND state='réservé'",[i.journey]))!.n)
    if(already>=i.offer)await release(db,{...i,demand:i.offer},'Accord de libération',true,cycle)
  }
}
export async function corsairDesk(db:Db,a:Actor,staff:boolean){
  if(staff)await permit(db,a,'régie')
  const m=await activeMember(db,a.id),n=(await latestCycle(db))?.number??0,active=await individualModule(db,'corsaires',n)
  const delegate=m && (await authority(db,a,m.house)).manage
  const signer=!!m && (await isLord(db,m)||await allowed(db,a,'lettre-de-course',m.house))
  const incidents=await rows(db,`SELECT i.journey,i.person,i.house,i.state,i.demand,i.offer,i.revision,i.outcome,i.until_at,
    i.until_at>statement_timestamp() AS live,c.name,p.name AS traveller,coalesce((SELECT sum(units) FROM corsair_pledges WHERE journey=i.journey AND state='réservé'),0)::int AS pledged
    FROM corsair_incidents i JOIN corsair_draws d USING(journey) JOIN corsair_commissions l ON l.id=d.commission
    JOIN corsair_companies c ON c.id=l.company JOIN pro_players p ON p.id=i.person
    WHERE NOT EXISTS(SELECT FROM ransom_sales r WHERE r.journey=i.journey) AND ($1 OR i.person=$2 OR (i.house=$3 AND $4 AND i.state<>'incident')) ORDER BY i.until_at DESC,i.journey`,[staff,m?.id??null,m?.house??null,!!delegate])
  const companies=active||staff?await rows(db,'SELECT id,name,zone,price,ransom,hours,chance,banner FROM corsair_companies ORDER BY name,id'):[]
  const letters=staff||signer?await rows(db,`SELECT m.cycle,m.scope,m.cargo_hits,h.name AS rival,c.name AS company FROM corsair_commissions m JOIN houses h ON h.id=m.rival
    JOIN corsair_companies c ON c.id=m.company WHERE m.sponsor=$1 OR $2 ORDER BY m.cycle DESC,m.id`,[m?.house??null,staff]):[]
  return {m,n,active,delegate,signer,incidents,companies,letters}
}
