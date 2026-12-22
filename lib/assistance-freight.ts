import { allowed,one,rows,requireThat,type Actor,type Db,type Fields } from './db'
import { available,post,type Move } from './economy-ledger'
import { transportNetwork } from './marches'

type Stops={id:string;giver:string;receiver:string;origin:string|null;destination:string|null}
type Booking={pact:string;cycle:number;leg:'aller'|'retour';depot:string;state:string}
const carriers='guilde:passeurs'
const fuel=(b:Booking)=>'séquestre:fret-passeurs/'+b.pact+'/'+b.cycle+'/'+b.leg

const freightSites=`SELECT f.id,f.system_name,f.holder FROM fiefs f
  WHERE f.holder=f.controller AND f.reserved_for IS NULL AND f.kind NOT IN('fermé','protégé')
    AND NOT EXISTS(SELECT FROM welcome_worlds w WHERE w.fief=f.id AND w.opening<>'ouvert')`
function direct(network:Awaited<ReturnType<typeof transportNetwork>>,start:string,finish:string){
  const a=network.systems.find(s=>s.name===start),b=network.systems.find(s=>s.name===finish)
  return !!a&&!!b&&!!network.neighbours.get(a.id)?.includes(b.id)
}
export async function deliverySites(db:Db,ids:string[],inter:boolean,own:string){
  const sites=await rows<{id:string;holder:string;system_name:string}>(db,`${freightSites}
    AND f.id=ANY($1::text[]) AND (f.holder=$2 OR EXISTS(SELECT FROM houses h WHERE h.id=f.holder AND h.listed AND h.state IN ('historique','reconnu')))`,[ids,own])
  const network=await transportNetwork(db),systems=[...new Set(sites.map(s=>s.system_name))]
  return sites.map(s=>({id:s.id,holder:s.holder,reachable:systems.filter(dest=>dest===s.system_name||inter&&direct(network,s.system_name,dest))}))
}
export async function freightRoute(db:Db,p:Stops){
  const stops=await one<{start:string;finish:string}>(db,`WITH sites AS (${freightSites})
    SELECT a.system_name AS start,b.system_name AS finish FROM sites a CROSS JOIN sites b
    WHERE a.id=$1 AND a.holder=$2 AND b.id=$3 AND b.holder=$4 AND a.id<>b.id`,[p.origin,p.giver,p.destination,p.receiver])
  if(!stops)return
  if(stops.start===stops.finish)return {...stops,inter:false}
  if(direct(await transportNetwork(db),stops.start,stops.finish))return {...stops,inter:true}
}
export const passageRight=async(db:Db,a:Actor)=>await allowed(db,a,'régie')||await allowed(db,a,'réserver-passage','passeurs')
export async function bookFreightPassage(db:Db,a:Actor,id:string,n:number,f:Fields){
  requireThat(await passageRight(db,a),'mandat','Le visa de fret demande un mandat technique des Passeurs.')
  const p=await one(db,'SELECT a.*,r.origin_system,r.destination_system FROM house_assistance a JOIN assistance_routes r ON r.pact=a.id WHERE a.id=$1 FOR UPDATE OF a',[id])
  const leg=p?.state==='signé'?'aller':p?.state==='livré'&&p.kind==='prêt-matières'&&p.due<=n?'retour':null
  requireThat(p&&leg&&leg===f.etape,'convoi','Ce convoi ne demande pas cette étape de passage.')
  const previous=await one<Booking>(db,'SELECT * FROM assistance_passages WHERE pact=$1 AND cycle=$2 AND leg=$3',[id,n,leg])
  if(previous){requireThat(previous.depot===f.depot,'référence','Ce passage possède déjà un dépôt.');return}
  const start=leg==='aller'?p.origin_system:p.destination_system
  requireThat(await one(db,'SELECT 1 FROM fiefs WHERE id=$1 AND system_name=$2',[f.depot,start])&&await available(db,carriers,'N',f.depot)>=1,'nacre','Un dépôt des Passeurs au départ doit fournir une unité de Nacre.')
  const booking={pact:id,cycle:n,leg,depot:f.depot,state:'réservé'} as Booking
  await db.query("INSERT INTO assistance_passages VALUES($1,$2,$3,$4,$5,'réservé')",[id,n,leg,f.depot,a.id])
  await post(db,{id:'fret-allié/visa/'+id+'/'+n+'/'+leg,cycle:n,kind:'réservation-passage',label:'Nacre réservée par les Passeurs',actor:a.id,detail:{contrat:id,étape:leg}},
    [{asset:'N',units:1,from:carriers,to:fuel(booking),fief:f.depot}])
}
export async function freightTerms(db:Db,p:Stops,n:number,leg:Booking['leg']){
  const path=await freightRoute(db,p),agreed=await one(db,'SELECT origin_system,destination_system FROM assistance_routes WHERE pact=$1',[p.id])
  const origin=leg==='aller'?agreed?.origin_system:agreed?.destination_system, destination=leg==='aller'?agreed?.destination_system:agreed?.origin_system
  const legal=!!path&&(agreed?path.inter&&path.start===origin&&path.finish===destination:!path.inter)
  const booking=agreed?await one<Booking>(db,"SELECT * FROM assistance_passages WHERE pact=$1 AND cycle=$2 AND leg=$3 AND state='réservé'",[p.id,n,leg]):undefined
  return {legal,booked:!agreed||!!booking,booking,inter:!!agreed,fee:agreed?3:1,payee:agreed?carriers:'puits:fret'}
}
export async function completeFreightPassage(db:Db,b:Booking|undefined){
  if(!b)return
  const movement:Move={asset:'N',units:1,from:fuel(b),to:'puits:passage',fief:b.depot}
  await post(db,{id:'fret-allié/passage/'+b.pact+'/'+b.cycle+'/'+b.leg,cycle:b.cycle,kind:'passage',label:'Passage du convoi allié',detail:{contrat:b.pact,étape:b.leg}},[movement])
  await db.query("UPDATE assistance_passages SET state='effectué' WHERE (pact,cycle,leg)=($1,$2,$3)",[b.pact,b.cycle,b.leg])
}
export async function releaseUnusedFreight(db:Db,n:number,pact?:string){
  for(const b of await rows<Booking>(db,"SELECT * FROM assistance_passages WHERE cycle=$1 AND state='réservé' AND ($2::uuid IS NULL OR pact=$2) ORDER BY pact,leg",[n,pact??null])){
    await post(db,{id:'fret-allié/rendre-visa/'+b.pact+'/'+n+'/'+b.leg,cycle:n,kind:'restitution',label:'Passage non effectué, Nacre restituée',detail:{contrat:b.pact,étape:b.leg}},
      [{asset:'N',units:1,from:fuel(b),to:carriers,fief:b.depot}])
    await db.query("UPDATE assistance_passages SET state='libéré' WHERE (pact,cycle,leg)=($1,$2,$3)",[b.pact,n,b.leg])
  }
}

export const freightEscrow=(id:string)=>'séquestre:assistance/'+id
export async function reserveCargo(db:Db,a:Actor,cycle:number,p:Stops&{asset:Exclude<Move['asset'],'I'>;units:number},fee:number,payer:string,route:Awaited<ReturnType<typeof freightRoute>>){
  const giver='maison:'+p.giver
  requireThat(route&&p.origin&&await available(db,giver,p.asset,p.origin)>=p.units&&await available(db,payer,'C')>=fee,
    'convoi','Les deux dépôts, la cargaison et les crédits de fret doivent être disponibles.')
  if(route.inter)await db.query('INSERT INTO assistance_routes VALUES($1,$2,$3)',[p.id,route.start,route.finish])
  await post(db,{id:'assistance/réservation/'+p.id,cycle,kind:'convoi d’assistance',label:'Cargaison et fret réservés',actor:a.id,detail:{contrat:p.id}},[
    {asset:p.asset,units:p.units,from:giver,to:freightEscrow(p.id),fief:p.origin},
    {asset:'C',units:fee,from:payer,to:freightEscrow(p.id)}])
}
