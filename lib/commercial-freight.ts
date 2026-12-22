import {randomUUID} from 'node:crypto'
import {field,one,requireThat,type Db,type Actor,type Fields} from './db'
import {available,houseAccount,post} from './economy-ledger'
import {localFreight,type Material} from './economy-rules'
import {freightRoute,freightEscrow,reserveCargo,releaseUnusedFreight} from './assistance-freight'
import {freightRiskEnabled} from './economy-freight'
import {individualModule} from './individual-modules'
import {freightQuote} from './course-rules'
import {closedFreight} from './college-watch'
import {publicDepots} from './economy-orders'

type Side='vendeur'|'acheteur'
type Trade={id:string;cycle:number;buyer:string;seller:string;fief:string;quantity:number;resource:Material;price:number}
export type Shipment={destination:string;organizer:Side;payer:Side;risk:Side;protection:number|null;departure:string;arrival:string;fee:number}
export type Delivery=Shipment&{pact:string|null;received:number|null;paid:number|null;waiting:string|null;status:string|null;raid_report:string|null;visa:boolean}
export const passageCost=(plan:number|null,base:number)=>plan==null?base:freightQuote(plan,base,10).cost
const priceEscrow=(id:string)=>'séquestre:vente-livrée/'+id
const party=(d:Trade,s:Side)=>s==='vendeur'?d.seller:d.buyer
const stops=(d:Trade,destination:string)=>({id:d.id,giver:d.seller,receiver:d.buyer,origin:d.fief,destination})
export async function deliveryTerms(db:Db,d:Trade,f:Fields){
  if(!f.destination)return null
  const destination=field(f,'destination',160)
  requireThat(d.quantity<=localFreight.capacity&&(await publicDepots(db)).includes(destination),'livraison','Choisissez un dépôt public et un lot de huit unités au maximum.')
  const route=await freightRoute(db,stops(d,destination))
  requireThat(route&&(!route.inter||await individualModule(db,'assistance',d.cycle)),'livraison','Départ et arrivée doivent appartenir aux Maisons concernées, dans un même système ou par Porte directe ouverte au fret.')
  const side=(key:string):Side=>{
    const v=f[key]
    requireThat(v==='vendeur'||v==='acheteur','livraison','Précisez les responsabilités des deux Maisons.')
    return v
  }
  const exposed=await freightRiskEnabled(db,d.cycle)
  requireThat(exposed?/^[1-4]$/.test(f.protection):!f.protection,'livraison','Actualisez les protections disponibles.')
  const protection=exposed?Number(f.protection):null
  return {destination,organizer:side('organisation'),payer:side('payeur'),risk:side('risque'),protection,
    departure:route.start,arrival:route.finish,fee:passageCost(protection,route.inter?3:1)}
}
export async function storeDelivery(db:Db,id:string,t:Shipment|null){
  await db.query('DELETE FROM eco_deliveries WHERE deal=$1 AND pact IS NULL',[id])
  if(t)await db.query(`INSERT INTO eco_deliveries(deal,destination,organizer,payer,risk,protection,departure,arrival,fee)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,t.destination,t.organizer,t.payer,t.risk,t.protection,t.departure,t.arrival,t.fee])
}
export const shippingSelect=`(SELECT to_jsonb(l)||jsonb_build_object('status',p.state,'raid_report',p.raid_report,'visa',
  EXISTS(SELECT FROM assistance_passages v WHERE v.pact=l.pact AND v.state='réservé'))
  FROM eco_deliveries l LEFT JOIN house_assistance p ON p.id=l.pact WHERE l.deal=d.id) AS shipping`
export async function checkRoute(db:Db,d:Trade,t:Shipment){
  const route=await freightRoute(db,stops(d,t.destination))
  requireThat(route&&route.start===t.departure&&route.finish===t.arrival&&(await publicDepots(db)).includes(t.destination)
    &&(!route.inter||await individualModule(db,'assistance',d.cycle))&&
    (t.protection!==null)===await freightRiskEnabled(db,d.cycle),'route','Les conditions du trajet ont changé. Renégociez la livraison.')
  return route
}
export async function charter(db:Db,a:Actor,d:Trade,t:Shipment,seller:string,buyer:string,id:string=randomUUID()){
  const route=await checkRoute(db,d,t)
  await db.query(`INSERT INTO house_assistance(id,cycle,giver,receiver,kind,units,asset,origin,destination,due,terms,signer,countersigner,protection,raid_seed,state)
    VALUES($1,$2,$3,$4,'vente-matières',$5,$6,$7,$8,$2,'Transport commercial',$9,$10,$11,gen_random_uuid(),'affrété')`,
    [id,d.cycle,d.seller,d.buyer,d.quantity,d.resource,d.fief,t.destination,seller,buyer,t.protection])
  await reserveCargo(db,a,d.cycle,{...stops(d,t.destination),id,asset:d.resource,units:d.quantity},t.fee,houseAccount(party(d,t.payer)),route)
  requireThat(await available(db,houseAccount(d.buyer),'C')>=d.price,'trésor','Le trésor doit couvrir le prix et sa part du fret.')
  await post(db,{id:'livraison/prix/'+id,cycle:d.cycle,kind:'réservation',label:'Prix en attente de livraison',actor:a.id,detail:{contrat:d.id}},
    [{asset:'C',units:d.price,from:houseAccount(d.buyer),to:priceEscrow(id)}])
  await db.query('UPDATE eco_deliveries SET pact=$2 WHERE deal=$1',[d.id,id])
  await db.query("UPDATE eco_private_deals SET state='transport',seller_signature=$2,buyer_signature=$3,updated_at=now() WHERE id=$1",[d.id,seller,buyer])
}
export async function finishDelivery(db:Db,pact:string,n:number,received:number|null){
  const row=await one(db,`SELECT d.*,l.payer,l.risk,l.fee FROM eco_deliveries l JOIN eco_private_deals d ON d.id=l.deal
    WHERE l.pact=$1 AND d.state='transport' FOR UPDATE OF d`,[pact])
  requireThat(row,'transport','Livraison déjà close.')
  const paid=received===null?0:row.risk==='acheteur'?row.price:Math.floor(row.price*received/row.quantity)
  const from=priceEscrow(pact)
  await post(db,{id:'livraison/solde/'+pact,cycle:n,kind:'vente livrée',label:received===null?'Remboursement avant départ':'Règlement à destination',detail:{contrat:row.id,received,paid}},[
    {asset:'C',units:paid,from,to:houseAccount(row.seller)},
    {asset:'C',units:row.price-paid,from,to:houseAccount(row.buyer)}])
  await db.query('UPDATE eco_deliveries SET received=$2,paid=$3,waiting=NULL WHERE pact=$1',[pact,received,paid])
  await db.query('UPDATE eco_private_deals SET state=$2,updated_at=now() WHERE id=$1',[row.id,received===null?'rappelé':'livré'])
  await db.query(`INSERT INTO notifications(account,body) SELECT DISTINCT account,$3 FROM pro_players
    WHERE (account=$1 AND house=$4) OR (account=$2 AND house=$5)`,[row.seller_signature,row.buyer_signature,
      received===null?'Transport annulé et avoirs restitués.':'Transport résolu. Consultez le règlement dans vos contrats privés.',row.seller,row.buyer])
}
export async function dispatch(db:Db,a:Actor,d:Trade,t:Delivery,house:string,n:number,recall:boolean){
  requireThat(t.pact&&(['affrété','signé'].includes(t.status??''))&&(house===party(d,t.organizer)||recall&&n>d.cycle),
    'transport','Décision réservée à la Maison organisatrice avant le départ.')
  if(!recall){
    requireThat(t.status==='affrété'&&await freightRoute(db,stops(d,t.destination))&&!await closedFreight(db,n,d.fief,t.destination),
      'transport','Départ déjà demandé, trajet indisponible ou sous quarantaine.')
    await db.query("UPDATE house_assistance SET state='signé' WHERE id=$1",[t.pact])
    return
  }
  const from=freightEscrow(t.pact)
  await post(db,{id:'assistance/rappel/'+t.pact,cycle:n,actor:a.id,kind:'restitution',label:'Rappel commercial avant départ',detail:{contrat:d.id}},[
    {asset:d.resource,units:d.quantity,from,to:houseAccount(d.seller),fief:d.fief},
    {asset:'C',units:t.fee,from,to:houseAccount(party(d,t.payer))}])
  await releaseUnusedFreight(db,n,t.pact)
  await db.query("UPDATE house_assistance SET state='retiré' WHERE id=$1",[t.pact])
  await finishDelivery(db,t.pact,n,null)
}
