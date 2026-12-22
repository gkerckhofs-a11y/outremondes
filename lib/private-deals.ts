import {deliveryTerms,checkRoute,storeDelivery,shippingSelect,charter,dispatch,type Delivery} from './commercial-freight'
import {randomUUID} from 'node:crypto'
import {audit,field,notify,one,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {activeMember,authority,available,houseAccount,openForOrders} from './economy-ledger'
import {integer,marketOrder,publicDepots,requestId} from './economy-orders'
import {materials,type Material} from './economy-rules'
import {activeHouseMemberSql} from './house-mandates'
import {houseReviewers} from './house-acts'

type Terms={resource:Material;fief:string;quantity:number;price:number;note:string}
type Deal=Terms&{shipping:Delivery|null;id:string;buyer:string;seller:string;proposer:string;version:number;cycle:number;state:string;
  buyer_signature:string|null;seller_signature:string|null;sale:string|null}

async function access(db:Db,a:Actor){
  const m=await activeMember(db,a.id)
  if(!m||!await one(db,activeHouseMemberSql,[a.id,m.house]))return
  const manage=(await authority(db,a,m.house)).manage,trade=m.skills.includes('NEGOCE')
  if(manage||trade)return {house:m.house as string,manage,trade}
}
async function terms(db:Db,f:Fields):Promise<Terms>{
  const resource=f.matière as Material,fief=field(f,'fief',160)
  requireThat(materials.includes(resource)&&(await publicDepots(db)).includes(fief),'contrat','Choisissez une matière et un dépôt public.')
  return {resource,fief,quantity:integer(f.quantité),price:integer(f.prix),note:field(f,'note',800,false)}
}
async function record(db:Db,a:Actor,id:string,event:string){
  const d=await one<Deal>(db,`SELECT d.*,${shippingSelect} FROM eco_private_deals d WHERE id=$1`,[id])
  requireThat(d,'contrat','Accord introuvable.')
  await db.query(`INSERT INTO eco_private_history(deal,step,actor,event,record)
    SELECT $1,1+count(*)::int,$2,$3,$4 FROM eco_private_history WHERE deal=$1`,[id,a.id,event,d])
  await audit(db,a.id,'commerce.privé.'+event,id)
  for(const house of [d.seller,d.buyer]){
    for(const recipient of await houseReviewers(db,house,'intendance',true))
      if(recipient.account!==a.id)await notify(db,recipient.account,'Contrats privés · '+event+'. Consultez la Bourse des matières.')
  }
}

export async function privateDealAction(db:Db,a:Actor,f:Fields){
  const cycle=await openForOrders(db,integer(f.cycle)),id=requestId(f),m=await access(db,a)
  requireThat(m,'contrat','Négoce ou mandat d’intendance nécessaire.')
  if(f.operation==='proposer'){
    const partner=field(f,'partenaire',160),selling=f.sens==='vente'
    requireThat((selling||f.sens==='achat')&&partner!==m.house&&
      await one(db,"SELECT 1 FROM houses WHERE id=$1 AND listed AND state IN ('historique','reconnu')",[partner]),
      'contrat','Choisissez une autre Maison reconnue.')
    const t=await terms(db,f)
    const inserted=await one(db,`INSERT INTO eco_private_deals(id,cycle,seller,buyer,proposer,resource,fief,quantity,price,note)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
      [id,cycle,selling?m.house:partner,selling?partner:m.house,m.house,t.resource,t.fief,t.quantity,t.price,t.note])
    requireThat(inserted,'contrat','Référence déjà utilisée. Actualisez le carnet.')
    await storeDelivery(db,id,await deliveryTerms(db,{...t,id,cycle,seller:selling?m.house:partner,buyer:selling?partner:m.house},f))
    await record(db,a,id,'proposition')
    return 'Proposition transmise aux deux Maisons.'
  }
  const d=await one<Deal>(db,`SELECT d.*,${shippingSelect} FROM eco_private_deals d WHERE id=$1 AND $2 IN (seller,buyer) FOR UPDATE OF d`,[id,m.house])
  requireThat(d&&d.version===integer(f.version),'contrat','Accord indisponible ou version dépassée. Rechargez le carnet.')
  if(f.operation==='expédier'||f.operation==='rappeler'){
    requireThat(m.manage&&d.state==='transport'&&d.shipping,'transport','Transport indisponible.')
    const recall=f.operation==='rappeler'
    await dispatch(db,a,d,d.shipping,m.house,cycle,recall)
    await record(db,a,id,recall?'convoi rappelé':'expédition demandée')
    return recall?'Convoi rappelé. Les avoirs ont été restitués.':'Expédition demandée pour la clôture.'
  }
  requireThat(d.cycle===cycle&&d.state==='discussion','contrat','Accord indisponible.')
  const selling=m.house===d.seller,own=selling?d.seller_signature:d.buyer_signature
  if(f.operation==='clore'){
    requireThat(!own||m.manage,'mandat','Seul un mandataire peut lever votre engagement.')
    const state=d.proposer===m.house?'retiré':'refusé'
    await db.query('UPDATE eco_private_deals SET state=$2,updated_at=now() WHERE id=$1',[id,state])
    await record(db,a,id,'accord '+state)
    return 'Accord '+state+'. Les réserves sont libérées.'
  }
  if(f.operation==='contrer'){
    requireThat(d.proposer!==m.house&&(!own||m.manage),'contrat','Attendez la réponse de l’autre Maison ou consultez votre mandataire.')
    const t=await terms(db,f)
    const shipping=await deliveryTerms(db,{...d,...t},f)
    const changed=shipping?Object.entries(shipping).some(([key,value])=>d.shipping?.[key as keyof Delivery]!==value):!!d.shipping
    requireThat(changed||t.resource!==d.resource||t.fief!==d.fief||t.price!==d.price||t.quantity!==d.quantity||t.note!==d.note,
      'contrat','Modifiez au moins une condition.')
    await db.query(`UPDATE eco_private_deals SET proposer=$2,resource=$3,fief=$4,quantity=$5,price=$6,note=$7,
      version=version+1,buyer_signature=NULL,seller_signature=NULL,updated_at=now() WHERE id=$1`,
      [id,m.house,t.resource,t.fief,t.quantity,t.price,t.note])
    await storeDelivery(db,id,shipping)
    await record(db,a,id,'contre-proposition')
    return 'Nouvelle version transmise. Les deux signatures sont requises.'
  }
  requireThat(f.operation==='signer'&&f.confirmer==='oui'&&m.manage&&(!selling||m.trade)&&!own,
    'signature','Signature non autorisée ou déjà enregistrée.')
  requireThat((await publicDepots(db)).includes(d.fief),'dépôt','Dépôt indisponible.')
  const seller=selling?a.id:d.seller_signature,buyer=selling?d.buyer_signature:a.id
  if(!seller||!buyer){
    if(d.shipping)await checkRoute(db,d,d.shipping)
    const freight=d.shipping?.payer===(selling?'vendeur':'acheteur')?d.shipping.fee:0
    requireThat((!selling||await available(db,houseAccount(m.house),d.resource,d.fief)>=d.quantity)&&
      await available(db,houseAccount(m.house),'C')>=(selling?0:d.price)+freight,'contrat','Stock ou trésor disponible insuffisant.')
    await db.query('UPDATE eco_private_deals SET seller_signature=$2,buyer_signature=$3,updated_at=now() WHERE id=$1',[id,seller,buyer])
    await record(db,a,id,'première signature')
    return 'Signature enregistrée. Votre part est réservée en attendant la seconde signature.'
  }
  requireThat(seller!==buyer&&await one(db,activeHouseMemberSql,[seller,d.seller])&&await one(db,activeHouseMemberSql,[buyer,d.buyer]),
    'signature','Un signataire a changé de Maison ou de statut.')
  // Libération et règlement indivisibles. Les deux mandats sont revérifiés par marketOrder.
  await db.query('UPDATE eco_private_deals SET seller_signature=NULL,buyer_signature=NULL WHERE id=$1',[id])
  if(d.shipping){
    const s=await access(db,{id:seller,elevated:false}),b=await access(db,{id:buyer,elevated:false})
    requireThat(s?.manage&&s.trade&&b?.manage,'mandat','Les deux mandats et Négoce doivent être valides.')
    await charter(db,a,d,d.shipping,seller,buyer)
    await record(db,a,id,'convoi affrété')
    return 'Prix, fret et cargaison réservés. La Maison organisatrice doit donner le départ.'
  }
  const ref={id:randomUUID(),cycle:String(cycle),compte:'maison'}
  await marketOrder(db,{id:seller,elevated:false},{...ref,operation:'offrir',fief:d.fief,matière:d.resource,quantité:String(d.quantity),prix:String(d.price)})
  await marketOrder(db,{id:buyer,elevated:false},{...ref,operation:'acheter'})
  await db.query(`UPDATE eco_private_deals SET state='exécuté',seller_signature=$2,buyer_signature=$3,sale=$4,updated_at=now() WHERE id=$1`,
    [id,seller,buyer,ref.id])
  await record(db,a,id,'vente exécutée')
  return 'Les deux Maisons ont signé. Prix payé et lot remis au dépôt.'
}

export async function privateDesk(db:Db,a:Actor){
  const m=await access(db,a)
  if(!m)return
  const partners=await rows(db,"SELECT id,name FROM houses WHERE listed AND state IN ('historique','reconnu') AND id<>$1 ORDER BY name",[m.house])
  const deals=await rows<Deal&{partner:string;history:{event:string;record:Deal}[]}>(db,`SELECT d.*,h.name partner,${shippingSelect},
    (SELECT jsonb_agg(jsonb_build_object('event',e.event,'record',e.record) ORDER BY e.step DESC)
     FROM eco_private_history e WHERE e.deal=d.id) history
    FROM eco_private_deals d JOIN houses h ON h.id=CASE WHEN d.seller=$1 THEN d.buyer ELSE d.seller END
    WHERE $1 IN(d.seller,d.buyer) ORDER BY (d.state='discussion') DESC,d.updated_at DESC`,[m.house])
  return {...m,partners,deals}
}
