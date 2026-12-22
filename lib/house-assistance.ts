import {freightDelivery,freightRiskEnabled} from './economy-freight'
import {finishDelivery,passageCost} from './commercial-freight'
import { transportNetwork } from './marches'
import { freightEscrow as escrow,reserveCargo,bookFreightPassage,completeFreightPassage,freightRoute,freightTerms,releaseUnusedFreight } from './assistance-freight'
import { field,one,rows,requireThat,audit,type Actor,type Db,type Fields } from './db'
import { activeMember,available,houseAccount,post,storage } from './economy-ledger'
import { requireIndividualModule } from './individual-modules'
import { uuid } from './professional'
import type { Material } from './economy-rules'

const kinds=['don-crédits','prêt-crédits','don-matières','prêt-matières','appui','prêt-groupe','cession']
type Pact={raid_seed:string|null;protection:number|null;id:string;cycle:number;giver:string;receiver:string;kind:string;units:number;asset:'C'|Material;army:string|null;origin:string|null;destination:string|null;due:number;terms:string;signer:string;countersigner:string|null;state:string;remainder:number}
const amount=(raw:string,min:number,max:number)=>{
  const n=Number(raw);requireThat(/^\d+$/.test(raw)&&Number.isSafeInteger(n)&&n>=min&&n<=max,'montant','Montant ou échéance invalide.');return n
}
const titular=async(db:Db,account:string,house:string)=>Boolean(await one(db,`SELECT 1 FROM titles t JOIN pro_players p ON p.id=t.person WHERE t.ended_at IS NULL AND t.house=$2 AND p.house=t.house AND p.account=$1`,[account,house]))
async function qualified(db:Db,p:Pact){
  return await titular(db,p.signer,p.giver) && !!p.countersigner && await titular(db,p.countersigner,p.receiver)
}
async function groupAvailable(db:Db,p:Pact){
  return one(db,`SELECT g.*,f.system_name AS system,count(u.id)::int AS strength FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    LEFT JOIN fiefs f ON f.id=g.place WHERE g.id=$1 AND g.house=$2 AND (g.place IS NOT NULL OR g.orbit IS NOT NULL) GROUP BY g.id,f.system_name`,[p.army,p.giver])
}
async function deliverGroup(db:Db,p:Pact,n:number){
  const g=await groupAvailable(db,p)
  const depot=await one(db,`SELECT f.system_name FROM fiefs f JOIN war_sites s ON s.fief=f.id LEFT JOIN welcome_worlds w ON w.fief=f.id
    WHERE f.id=$1 AND f.holder=$2 AND f.controller=$2 AND f.reserved_for IS NULL AND f.kind NOT IN('fermé','protégé') AND coalesce(w.opening='ouvert',true)`,[p.destination,p.receiver])
  const system=g?.orbital?(await transportNetwork(db)).systemById.get(g.orbit)?.name:g?.system
  requireThat(g && depot && depot.system_name===system,'station','Le groupe reste à sa position et demande un dépôt légitime du bénéficiaire dans ce système.')
  const present=await one(db,"SELECT controller FROM fiefs WHERE id=$1",[g.place])
  if(!g.orbital)requireThat([p.giver,p.receiver].includes(present?.controller),'station','Une cession demande un stationnement accepté par les deux Maisons.')
  else requireThat((await one(db,'SELECT holder FROM war_orbit_control WHERE system=$1',[g.orbit]))?.holder===p.giver,'orbite','La flottille doit contrôler sa zone.')
  requireThat(!await one(db,"SELECT 1 FROM house_assistance WHERE army=$1 AND kind='prêt-groupe' AND state='signé'",[p.army]),'prêt','Le groupe est déjà prêté.')
  requireThat(!await one(db,'SELECT 1 FROM war_upkeep_choices c JOIN war_units u ON u.id=c.unit WHERE u.army=$1 AND c.cycle=$2 AND c.release',[p.army,n]),'entretien','Révoquez les licenciements prévus avant de transférer le groupe.')
  const limit=await one(db,'SELECT m.mode,c.maximum,c.squadrons FROM eco_modes m LEFT JOIN war_caps c USING(house) WHERE m.cycle=$1 AND m.house=$2',[n,p.receiver])
  if(limit?.mode==='Conservation'){
    const own=await one(db,'SELECT count(*)::int n FROM war_units u JOIN war_groups g ON g.id=u.army WHERE u.retired IS NULL AND g.house=$1 AND g.orbital=$2',[p.receiver,g.orbital])
    const borrowed=await one(db,"SELECT count(*)::int n FROM house_assistance a JOIN war_groups g ON g.id=a.army JOIN war_units u ON u.army=g.id AND u.retired IS NULL WHERE a.receiver=$1 AND a.state='signé' AND a.kind='prêt-groupe' AND g.orbital=$2",[p.receiver,g.orbital])
    requireThat(own!.n+borrowed!.n+g.strength<=(g.orbital?limit.squadrons:limit.maximum),'plafond','Le plafond opérationnel de Conservation est atteint.')
  }
  if(p.kind==='cession'){
    await db.query('UPDATE war_groups SET house=$2,depot=$3 WHERE id=$1',[p.army,p.receiver,p.destination])
    if(g.orbital)await db.query('UPDATE war_orbit_control SET holder=$2 WHERE system=$1',[g.orbit,p.receiver])
    await db.query('DELETE FROM war_commands WHERE cycle=$1 AND army=$2',[n,p.army])
  }
  await db.query('DELETE FROM war_orders WHERE cycle=$1 AND army=$2',[n,p.army])
}

export async function assistanceAction(db:Db,a:Actor,f:Fields){
  const {cycle}=await requireIndividualModule(db,'assistance',Number(f.cycle)),id=uuid(f.id)
  if(f.operation==='visa')return bookFreightPassage(db,a,id,cycle,f)
  const m=await activeMember(db,a.id)
  requireThat(m && await titular(db,a.id,m.house),'mandat','Le titulaire actuel signe pour sa Maison.')
  let p=await one<Pact>(db,'SELECT * FROM house_assistance WHERE id=$1 FOR UPDATE',[id])
  requireThat(p?.kind!=='vente-matières','contrat','Utilisez le contrat privé pour cette livraison.')
  if(f.operation==='proposer'){
    const kind=f.type,receiver=field(f,'maison',160),terms=field(f,'clauses',1000),group=['appui','prêt-groupe','cession'].includes(kind),material=kind.endsWith('matières')
    requireThat(kinds.includes(kind) && receiver!==m.house && await one(db,"SELECT 1 FROM houses WHERE id=$1 AND listed AND state IN('historique','reconnu')",[receiver]),'traité','Choisissez une Maison reconnue et un contrat disponible.')
    const units=group?0:amount(f.quantite,1,material?8:100000),asset=material?f.ressource:'C',due=kind.startsWith('prêt-')?amount(f.echeance,kind==='prêt-groupe'?cycle:cycle+1,cycle+26):cycle
    requireThat(!material||['A','V','N'].includes(asset),'stock','Choisissez une matière stratégique.')
    const army=group?field(f,'groupe',200):null,origin=material?field(f,'origine',160):null,destination=material||['cession','prêt-groupe'].includes(kind)?field(f,'destination',160):null
    const exposed=material&&await freightRiskEnabled(db,cycle)
    requireThat(exposed?/^[1-4]$/.test(f.protection):!f.protection,'convoi','Actualisez les conditions de passage avant la proposition.')
    const protection=exposed?Number(f.protection):null
    if(p){requireThat(p.protection===protection&&p.cycle===cycle && p.signer===a.id && p.receiver===receiver && p.kind===kind && p.units===units && p.asset===asset && p.army===army && p.origin===origin && p.destination===destination && p.due===due && p.terms===terms,'référence','Contrat différent sous cette référence.');return}
    if(material)requireThat(await freightRoute(db,{id,giver:m.house,receiver,origin,destination}),'route','Choisissez deux dépôts légitimes du même système ou reliés par une Porte directe.')
    if(group)requireThat(await one(db,'SELECT 1 FROM war_groups WHERE id=$1 AND house=$2 AND (place IS NOT NULL OR orbit IS NOT NULL)',[army,m.house]),'groupe','Choisissez un groupe actif de votre Maison.')
    await db.query(`INSERT INTO house_assistance(id,cycle,giver,receiver,kind,units,asset,army,origin,destination,due,terms,signer,protection,raid_seed)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,CASE WHEN $14::smallint IS NOT NULL THEN gen_random_uuid() END)`,[id,cycle,m.house,receiver,kind,units,asset,army,origin,destination,due,terms,a.id,protection])
    await db.query("INSERT INTO notifications(account,body) SELECT p.account,'Un traité vous attend au Conseil des alliances.' FROM titles t JOIN pro_players p ON p.id=t.person WHERE t.house=$1 AND t.ended_at IS NULL",[receiver])
    return
  }
  requireThat(p && [p.giver,p.receiver].includes(m.house),'traité','Traité indisponible.')
  if(f.operation==='rappeler'){
    requireThat(p.giver===m.house && p.kind.endsWith('matières') && ['retiré','signé'].includes(p.state) && await one(db,'SELECT 1 FROM assistance_routes WHERE pact=$1',[id]),'convoi','Seul l’expéditeur peut rappeler une cargaison en attente de passage.')
    if(p.state==='retiré')return
    const owner=houseAccount(p.giver)
    await post(db,{id:'assistance/rappel/'+id,cycle,kind:'restitution',label:'Cargaison rappelée avant départ',actor:a.id,detail:{contrat:id}},[
      {asset:p.asset,units:p.units,from:escrow(id),to:owner,fief:p.origin!},{asset:'C',units:passageCost(p.protection,3),from:escrow(id),to:owner}])
    await db.query("UPDATE house_assistance SET state='retiré' WHERE id=$1",[id])
    await releaseUnusedFreight(db,cycle,id)
    return
  }
  if(f.operation==='retirer'||f.operation==='refuser'){
    const expected=f.operation==='retirer'?p.giver:p.receiver,state=f.operation==='retirer'?'retiré':'refusé'
    requireThat(m.house===expected && (p.state==='offert'||p.state===state),'traité','Ce traité a déjà été décidé.')
    await db.query('UPDATE house_assistance SET state=$2 WHERE id=$1',[id,state]);return
  }
  requireThat(f.operation==='signer' && m.house===p.receiver,'mandat','Seule la Maison destinataire peut contresigner.')
  if(p.countersigner===a.id && p.state!=='offert')return
  requireThat(p.state==='offert'&&p.cycle===cycle&&await titular(db,p.signer,p.giver),'traité','La proposition et son signataire doivent être en vigueur.')
  p={...p,countersigner:a.id}
  const giver=houseAccount(p.giver),receiver=houseAccount(p.receiver)
  if(p.kind.endsWith('matières')){
    const route=await freightRoute(db,p),fee=passageCost(p.protection,route?.inter?3:1)
    await reserveCargo(db,a,cycle,p,fee,giver,route)
  }else if(p.kind==='don-crédits'||p.kind==='prêt-crédits'){
    requireThat(await available(db,giver,'C')>=p.units,'fonds','Les crédits engagés doivent être disponibles.')
    await post(db,{id:'assistance/versement/'+id,cycle,kind:p.kind,label:'Assistance signée',detail:{contrat:id}},[{asset:'C',units:p.units,from:giver,to:receiver}])
  }else if(p.kind==='appui')requireThat(await groupAvailable(db,p),'groupe','Le groupe offert est indisponible.')
  else await deliverGroup(db,p,cycle)
  await db.query('UPDATE house_assistance SET countersigner=$2,state=$3,remainder=$4 WHERE id=$1',[id,a.id,['cession','don-crédits'].includes(p.kind)?'exécuté':'signé',p.kind==='prêt-crédits'?p.units:0])
  await audit(db,a.id,'assistance.signer',id,p.kind)
}

export async function settleAssistance(db:Db,n:number,stage:'avant-entretien'|'après-combats'){
  const notes=[]
  if(stage==='après-combats')await db.query("UPDATE house_assistance SET state='échu' WHERE cycle<=$1 AND state='offert'",[n])
  for(const p of await rows<Pact>(db,"SELECT * FROM house_assistance WHERE state IN('signé','livré') AND cycle<=$1 ORDER BY cycle,id",[n])){
    const giver=houseAccount(p.giver),receiver=houseAccount(p.receiver)
    if(stage==='avant-entretien'&&p.kind==='prêt-crédits'&&p.due<=n){
      const paid=Math.min(p.remainder,await available(db,receiver,'C'))
      if(paid)await post(db,{id:'assistance/remboursement/'+p.id+'/'+n,cycle:n,kind:'remboursement',label:'Remboursement du prêt de Maison',detail:{contrat:p.id}},[{asset:'C',units:paid,from:receiver,to:giver}])
      await db.query("UPDATE house_assistance SET remainder=remainder-$2,state=CASE WHEN remainder=$2 THEN 'exécuté' ELSE state END WHERE id=$1",[p.id,paid]);notes.push({contrat:p.id,versé:paid,reste:p.remainder-paid})
    }else if(stage==='après-combats'&&p.kind==='prêt-matières'&&p.state==='livré'&&n>=p.due){
      const asset=p.asset as Material,capacity=await storage(db,p.origin!,n),reverse={...p,giver:p.receiver,receiver:p.giver,origin:p.destination,destination:p.origin}
      const blocked=await one(db,'SELECT 1 FROM war_blockades WHERE cycle=$1 AND fief=$2',[n,p.origin])
      const quantity=Math.min(p.remainder,await available(db,receiver,asset,p.destination!),capacity.cap[asset]-capacity.used[asset])
      if(await (await import('./college-watch')).closedFreight(db,n,p.origin!,p.destination!))continue
      const route=await freightTerms(db,reverse,n,'retour')
      if(quantity>0 && !blocked && route.legal && route.booked && await available(db,receiver,'C')>=route.fee){
        const transit='transit:retour-allié/'+p.id
        await post(db,{id:'assistance/retour/'+p.id+'/'+n,cycle:n,kind:'fret allié',label:'Retour de matières prêtées',detail:{contrat:p.id}},[{asset,units:quantity,from:receiver,to:transit,fief:p.destination!},{asset:'C',units:route.fee,from:receiver,to:route.payee}])
        await post(db,{id:'assistance/retour-livré/'+p.id+'/'+n,cycle:n,kind:'livraison alliée',label:'Restitution au prêteur',detail:{contrat:p.id}},[{asset,units:quantity,from:transit,to:giver,fief:p.destination!,arrival:p.origin!}])
        await db.query("UPDATE house_assistance SET remainder=remainder-$2,state=CASE WHEN remainder=$2 THEN 'exécuté' ELSE state END WHERE id=$1",[p.id,quantity])
        await completeFreightPassage(db,route.booking)
        notes.push({contrat:p.id,restitué:quantity})
      }
    }else if(stage==='après-combats'&&p.kind.endsWith('matières')&&p.state==='signé'){
      const trade=p.kind==='vente-matières'?await one(db,'SELECT organizer FROM eco_deliveries WHERE pact=$1',[p.id]):null
      const wait=async(reason:string)=>{
        if(trade)await db.query('UPDATE eco_deliveries SET waiting=$2 WHERE pact=$1',[p.id,reason])
        notes.push({contrat:p.id,attente:true})
      }
      if(await (await import('./college-watch')).closedFreight(db,n,p.origin!,p.destination!)){
        if(trade)await wait('Quarantaine totale')
        continue
      }
      const route=await freightTerms(db,p,n,'aller')
      const ship=route.legal&&(!!trade||await qualified(db,p)),block=await one(db,'SELECT 1 FROM war_blockades WHERE cycle=$1 AND fief=$2',[n,p.destination])
      const capacity=await storage(db,p.destination!,n),asset=p.asset as Material,accept=ship&&route.booked&&!block&&capacity.used[asset]+p.units<=capacity.cap[asset]
      if(trade&&!accept){
        await wait(!ship?'Itinéraire devenu indisponible':block?'Blocus à l’arrivée':capacity.used[asset]+p.units>capacity.cap[asset]?'Capacité de stockage insuffisante':'Visa des Passeurs requis')
        continue
      }
      if(route.inter&&ship&&!accept){await wait('Passage en attente');continue}
      let received=p.units
      const extra=passageCost(p.protection,route.fee)-route.fee
      if(accept){
        const transit='transit:assistance/'+p.id
        await post(db,{id:'assistance/départ/'+p.id,cycle:n,kind:'fret allié',label:'Départ du convoi allié',detail:{contrat:p.id}},[{asset,units:p.units,from:escrow(p.id),to:transit,fief:p.origin!},{asset:'C',units:route.fee,from:escrow(p.id),to:route.payee},{asset:'C',units:extra,from:escrow(p.id),to:'puits:escorte'}])
        const lot={V:0,A:0,N:0}
        lot[asset]=p.units
        const delivery=await freightDelivery(db,n,{origin:p.origin!,destination:p.destination!,house:trade?.organizer==='acheteur'?p.receiver:p.giver,protection:p.protection,raid_seed:p.raid_seed},lot,transit,receiver)
        received-=delivery.lost[asset]
        if(delivery.reason){
          const report=delivery.reason+' · Quantité reçue '+received+' / '+p.units
          await db.query('UPDATE house_assistance SET raid_report=$2 WHERE id=$1',[p.id,report])
          await db.query("INSERT INTO notifications(account,body) SELECT DISTINCT account,'Convoi entre Maisons · '||$3 FROM pro_players WHERE account IN ($1,$2) AND house IN ($4,$5)",[p.signer,p.countersigner,report,p.giver,p.receiver])
        }
        await post(db,{id:'assistance/remise/'+p.id,cycle:n,kind:'livraison alliée',label:'Arrivée au dépôt allié',detail:{contrat:p.id}},delivery.moves)
        await completeFreightPassage(db,route.booking)
        if(trade)await finishDelivery(db,p.id,n,received)
      }else await post(db,{id:'assistance/restitution/'+p.id,cycle:n,kind:'restitution',label:'Convoi allié suspendu et rendu',detail:{contrat:p.id}},[{asset,units:p.units,from:escrow(p.id),to:giver,fief:p.origin!},{asset:'C',units:route.fee+extra,from:escrow(p.id),to:giver}])
      const loan=accept&&received>0&&p.kind==='prêt-matières'
      await db.query('UPDATE house_assistance SET state=$2,remainder=$3 WHERE id=$1',[p.id,loan?'livré':accept?'exécuté':'retiré',loan?received:0]);notes.push({contrat:p.id,livré:!!accept,...(accept&&received!==p.units?{reçu:received}:{})})
    }else if(stage==='après-combats'&&['prêt-groupe','appui'].includes(p.kind)&&p.due<=n){
      await db.query("UPDATE house_assistance SET state='échu' WHERE id=$1",[p.id]);notes.push({contrat:p.id,échu:true})
    }
  }
  if(stage==='après-combats')await releaseUnusedFreight(db,n)
  return notes
}
export async function alliedSupport(db:Db,n:number,army:string,giver:string,receiver:string) {
  if(giver===receiver || !await one(db,"SELECT 1 FROM individual_cycle_modules WHERE module='assistance' AND cycle=$1",[n]))return true
  const p=await one<Pact>(db,"SELECT * FROM house_assistance WHERE kind IN('appui','prêt-groupe') AND cycle<=$1 AND due>=$1 AND army=$2 AND giver=$3 AND receiver=$4 AND state='signé'",[n,army,giver,receiver])
  return !!p && await qualified(db,p)
}
export async function operatingLoan(db:Db,n:number,army:string) {
  const p=await one<Pact>(db,"SELECT * FROM house_assistance WHERE kind='prêt-groupe' AND army=$1 AND cycle<=$2 AND due>=$2 AND state='signé'",[army,n])
  return p && await qualified(db,p)?p:undefined
}
