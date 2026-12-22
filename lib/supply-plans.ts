import {randomUUID} from 'node:crypto'
import {audit,notify,one,Refus,requireThat,rows,type Actor,type Db} from './db'
import {charter,shippingSelect,storeDelivery} from './commercial-freight'
import {activeMember,authority,available,houseAccount} from './economy-ledger'
import {marketOrder,publicDepots} from './economy-orders'
import {activeHouseMemberSql} from './house-mandates'
import {houseReviewers} from './house-acts'
import type {Deal} from './private-deals'

export type Plan={cycles:number;seller_stop:boolean;buyer_stop:boolean}
export type Due={cycle:number;state:string;reason:string|null;status:string|null;received:number|null;paid:number|null}
export const planSelect=`(SELECT to_jsonb(p) FROM eco_supply_plans p WHERE p.contract=d.id) AS plan`
export const dueSelect=`(SELECT jsonb_agg(jsonb_build_object('cycle',x.cycle,'state',x.state,'reason',x.reason,
 'status',i.state,'received',l.received,'paid',l.paid) ORDER BY x.cycle)
 FROM eco_supply_dues x LEFT JOIN eco_private_deals i ON i.id=x.deal
 LEFT JOIN eco_deliveries l ON l.deal=i.id WHERE x.contract=d.id) AS dues`

export async function planDuration(db:Db,id:string,count:number){
  if(count===1)await db.query('DELETE FROM eco_supply_plans WHERE contract=$1',[id])
  else await db.query(`INSERT INTO eco_supply_plans(contract,cycles) VALUES($1,$2)
    ON CONFLICT(contract) DO UPDATE SET cycles=excluded.cycles`,[id,count])
}

// Les termes et les deux signatures sont lus sur le contrat initial, jamais sur le formulaire de relance.
export async function executeSigned(db:Db,a:Actor,d:Deal,seller:string,buyer:string,operation:string=randomUUID()){
  requireThat(seller!==buyer&&await one(db,activeHouseMemberSql,[seller,d.seller])&&await one(db,activeHouseMemberSql,[buyer,d.buyer]),
    'signature','Un signataire a changé de Maison ou de statut.')
  const s={id:seller,elevated:false},b={id:buyer,elevated:false}
  requireThat((await authority(db,s,d.seller)).manage&&(await activeMember(db,seller))?.skills.includes('NEGOCE'),
    'mandat','Le mandat ou la compétence Négoce du vendeur est à vérifier.')
  requireThat((await authority(db,b,d.buyer)).manage,'mandat','Le mandat de l’acheteur est à vérifier.')
  requireThat((await publicDepots(db)).includes(d.fief),'dépôt','Dépôt de départ indisponible.')
  await db.query('UPDATE eco_private_deals SET seller_signature=NULL,buyer_signature=NULL WHERE id=$1',[d.id])
  requireThat(await available(db,houseAccount(d.seller),d.resource,d.fief)>=d.quantity,'stock','Stock du vendeur insuffisant au dépôt prévu.')
  const t=d.shipping
  if(t?.payer==='vendeur')requireThat(await available(db,houseAccount(d.seller),'C')>=t.fee,'fret','Fret non couvert par le vendeur.')
  requireThat(await available(db,houseAccount(d.buyer),'C')>=d.price+(t?.payer==='acheteur'?t.fee:0),'crédits','Crédits disponibles insuffisants pour l’acheteur.')
  if(t)return charter(db,a,d,t,seller,buyer,operation)
  const ref={id:operation,cycle:String(d.cycle),compte:'maison'}
  await marketOrder(db,s,{...ref,operation:'offrir',fief:d.fief,matière:d.resource,quantité:String(d.quantity),prix:String(d.price)})
  await marketOrder(db,b,{...ref,operation:'acheter'})
  await db.query(`UPDATE eco_private_deals SET state='exécuté',seller_signature=$2,buyer_signature=$3,sale=$4,updated_at=now() WHERE id=$1`,
    [d.id,seller,buyer,operation])
}

export async function startPlan(db:Db,d:Deal){
  if(!d.plan)return
  await db.query(`INSERT INTO eco_supply_dues(contract,cycle,reference,state,deal)
    VALUES($1,$2,$1,'engagée',$1)`,[d.id,d.cycle])
  // Références fixées avant les simulations pour reproduire exactement les séquestres du bilan.
  await db.query(`INSERT INTO eco_supply_dues(contract,cycle)
    SELECT $1,n FROM generate_series($2::int+1,$2::int+$3::int-1) n`,[d.id,d.cycle,d.plan.cycles])
}

async function inform(db:Db,d:{seller:string;buyer:string},cycle:number,label:string){
  for(const house of [d.seller,d.buyer])for(const p of await houseReviewers(db,house,'intendance',true))
    await notify(db,p.account,'Approvisionnement · cycle '+cycle+' · '+label+' Consultez les contrats privés de la Bourse.')
}
async function runDue(db:Db,id:string,n:number,retry=false){
  const row=await one<Deal&{reference:string;operation:string;previous:string|null;due_state:string}>(db,`
    SELECT d.*,${shippingSelect},${planSelect},x.reference,x.operation,x.reason previous,x.state due_state
    FROM eco_supply_dues x JOIN eco_private_deals d ON d.id=x.contract
    WHERE x.contract=$1 AND x.cycle=$2 AND x.state IN ('prévue','en attente') FOR UPDATE OF x`,[id,n])
  requireThat(row&&row.seller_signature&&row.buyer_signature&&(!retry||row.due_state==='en attente'),'échéance','Aucune échéance à traiter pour ce cycle.')
  const child={...row,id:row.reference,cycle:n,plan:null}
  await db.query('SAVEPOINT supply_due')
  try{
    requireThat(!await one(db,`SELECT 1 FROM eco_supply_dues x JOIN eco_private_deals d ON d.id=x.deal
      WHERE x.contract=$1 AND d.state='transport'`,[id]),'retard','Un convoi précédent est encore en attente.')
    await db.query(`INSERT INTO eco_private_deals(id,cycle,seller,buyer,proposer,version,fief,resource,quantity,price,note)
      SELECT $2,$3,seller,buyer,proposer,version,fief,resource,quantity,price,note FROM eco_private_deals WHERE id=$1`,[id,child.id,n])
    await storeDelivery(db,child.id,row.shipping)
    await executeSigned(db,{id:row.buyer_signature,elevated:false},child,row.seller_signature,row.buyer_signature,row.operation)
    await db.query(`UPDATE eco_supply_dues SET deal=reference,state='engagée',reason=NULL WHERE contract=$1 AND cycle=$2`,[id,n])
    await db.query('RELEASE SAVEPOINT supply_due')
  }catch(err){
    await db.query('ROLLBACK TO SAVEPOINT supply_due')
    await db.query('RELEASE SAVEPOINT supply_due')
    if(!(err instanceof Refus))throw err
    const reason=err.message
    await db.query("UPDATE eco_supply_dues SET state='en attente',reason=$3 WHERE contract=$1 AND cycle=$2",[id,n,reason])
    if(row.previous!==reason)await inform(db,row,n,reason)
    return false
  }
  await inform(db,row,n,row.shipping?'Convoi à expédier.':'Lot remis et paiement effectué.')
  await audit(db,null,'approvisionnement.exécution',id,String(n))
  return true
}
export async function openSupplies(db:Db,n:number){
  const dues=await rows(db,"SELECT contract FROM eco_supply_dues WHERE cycle=$1 AND state='prévue' ORDER BY contract",[n])
  let done=0
  for(const due of dues)if(await runDue(db,due.contract,n))done++
  return dues.length?{engagées:done,enAttente:dues.length-done}:null
}
export async function freezeSupplies(db:Db,n:number){
  for(const d of await rows<{contract:string;seller:string;buyer:string}>(db,`SELECT x.contract,d.seller,d.buyer,x.reason FROM eco_supply_dues x
    JOIN eco_private_deals d ON d.id=x.contract WHERE x.cycle=$1 AND x.state='en attente' ORDER BY x.contract`,[n])){
    const blocked=await one(db,`SELECT 1 FROM eco_supply_dues x JOIN eco_private_deals d ON d.id=x.deal
      WHERE x.contract=$1 AND d.state='transport'`,[d.contract])
    const state=blocked?'suspendue':'manquée'
    await db.query('UPDATE eco_supply_dues SET state=$3 WHERE contract=$1 AND cycle=$2',[d.contract,n,state])
    await inform(db,d,n,'Échéance '+state+'.')
  }
}
export async function planAction(db:Db,a:Actor,d:Deal,n:number,op:string,house:string){
  requireThat(d.plan&&d.seller_signature&&d.buyer_signature,'contrat','Aucun échéancier signé.')
  if(op==='relancer'){
    const done=await runDue(db,d.id,n,true)
    await audit(db,a.id,'approvisionnement.relance',d.id,String(n))
    return done?'Échéance engagée.':'Échéance encore en attente. Consultez le motif.'
  }
  requireThat(await one(db,"SELECT 1 FROM eco_supply_dues WHERE contract=$1 AND state IN ('prévue','en attente')",[d.id]),'contrat','Aucune échéance restante.')
  const seller=house===d.seller
  const stop=op==='résilier'
  requireThat((seller?d.plan.seller_stop:d.plan.buyer_stop)!==stop,'contrat','Décision déjà enregistrée.')
  const flags=await one(db,`UPDATE eco_supply_plans SET ${seller?'seller_stop':'buyer_stop'}=$2 WHERE contract=$1 RETURNING *`,[d.id,stop])
  const closed=flags?.seller_stop&&flags.buyer_stop
  if(closed)await db.query("UPDATE eco_supply_dues SET state='annulée' WHERE contract=$1 AND state IN ('prévue','en attente')",[d.id])
  const msg=closed?'Les deux Maisons ont résilié les échéances restantes.':stop?'Résiliation demandée.':'Demande de résiliation retirée.'
  await audit(db,a.id,'approvisionnement.'+op,d.id)
  await inform(db,d,n,msg)
  return msg
}
