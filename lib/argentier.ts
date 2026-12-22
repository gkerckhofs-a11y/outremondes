import {names,type Material} from './economy-rules'
import {one,type Db,type Actor} from './db'
import {activeHouseMemberSql} from './house-mandates'
import {authority,economyTest,houseAccount,latestCycle} from './economy-ledger'
import {localOffers} from './economy-orders'
import {publicWorlds} from './atlas'
import {marketHistory,orderBook} from './galactic-market'
import {privateDesk} from './private-deals'
import {houseBudgetForecast} from './house-budget-forecast'

export async function cabinetScope(db:Db,a:Actor){
  if(!await economyTest(db))return
  const p=await one<{house:string;profession:string}>(db,"SELECT house,profession FROM people WHERE account=$1 AND state='actif'",[a.id])
  if(!p?.house||!await one(db,activeHouseMemberSql,[a.id,p.house]))return
  const rights=await authority(db,a,p.house)
  if(rights.read||p.profession==='BANQUIER_COURTIER')return {...rights,house:p.house}
}

// Une lettre personnelle ou une délégation de distribution ne vaut pas mandat sur le trésor.
export async function cabinet(db:Db,a:Actor){
  const scope=await cabinetScope(db,a)
  if(!scope)return
  const {house,read,manage}=scope
  const budget=read?await houseBudgetForecast(db,a,house):undefined
  const cycle=budget?.cycle??await latestCycle(db)
  const places=new Map((await publicWorlds(db)).map(w=>[w.id,w.name]))
  const known=[...places.keys()]
  const quotes=await marketHistory(db,known)
  const desk=await privateDesk(db,a)
  const n=Number(cycle?.number)
  const orders=manage&&cycle?.trading?(await orderBook(db,n,known,house)).filter(o=>o.house===house&&o.state==='ouvert'):[]
  const offers=manage&&cycle?.trading?(await localOffers(db,n,known)).filter(o=>o.seller===houseAccount(house)):[]
  const {needs,tasks}=commercialFollowUp(desk,n,!!cycle?.trading,places)
  const shortages=stockGaps([...needs.values()],budget?.stock??[]).map(x=>({
    ...x,place:places.get(x.fief)??'Dépôt indisponible',cycle:n+1
  }))
  return {shortages,quotes,read,manage,forecast:budget?.forecast,contracts:!!desk,tasks:tasks.sort((a,b)=>a.priority-b.priority),
    orders,offers,stock:budget?.stock??[]}
}

// Comparaison à stock constant, avant production et sans supposer la livraison des achats.
export function stockGaps(needs:{resource:Material;fief:string;units:number}[],stock:Record<string,unknown>[]){
  return needs.map(x=>{
    const free=Number(stock.find(s=>s.resource===x.resource&&s.fief===x.fief)?.available??0)
    return {...x,free,missing:x.units-free}
  }).filter(x=>x.missing>0)
}

export function commercialFollowUp(desk:Awaited<ReturnType<typeof privateDesk>>,n:number,trading:boolean,places:Map<string,string>){
  const house=desk?.house,manage=desk?.manage
  const needs=new Map<string,{resource:Material;fief:string;units:number}>()
  const tasks:{id:string;label:string;detail:string;href:string;priority:number}[]=[]
  for(const d of desk?.deals??[]){
    const selling=d.seller===house
    const t=d.shipping
    const detail=d.partner+' · '+(selling?'Vente':'Achat')+' · '+d.quantity+' u. · '+names[d.resource]+' · '+(places.get(d.fief)??'Dépôt indisponible')+' · '+d.price+' C'
    const add=(label:string,priority:number,extra='')=>tasks.push({id:d.id+'-'+label,label,priority,
      detail:detail+(extra?' · '+extra:''),href:'/jeu/comptoirs#vente-'+d.id})
    if(d.cycle===n&&trading&&d.state==='discussion'){
      const signed=selling?d.seller_signature:d.buyer_signature
      add(signed?'Signature du partenaire attendue':manage&&(!selling||desk?.trade)?'À examiner avant signature':'À transmettre au mandataire',signed?3:1)
    }
    if(d.state==='transport'&&t){
      const ours=t.organizer===(selling?'vendeur':'acheteur')
      add(t.status==='affrété'?(ours?'Départ à ordonner':'Départ attendu du partenaire'):
        t.waiting??(t.departure!==t.arrival&&!t.visa?'Visa des Passeurs attendu':'Départ prévu à la clôture'),ours?1:3,'Cycle '+d.cycle)
    }
    if(d.dues){
      for(const x of d.dues){
        if(x.state==='en attente')add('Échéance bloquée',0,x.reason??'')
        if(x.state==='prévue'&&x.cycle===n+1){
          add('Cycle '+x.cycle+' · Lot à prévoir',4,t?'Fret '+t.fee+' C · '+t.payer:'Remise au dépôt')
          if(selling&&manage){
            const key=d.resource+'/'+d.fief
            needs.set(key,{resource:d.resource,fief:d.fief,units:(needs.get(key)?.units??0)+d.quantity})
          }
        }
        if(x.cycle===n&&['manquée','suspendue'].includes(x.state))add('Échéance '+x.state,2,x.reason??'')
      }
      if(d.plan&&d.plan.seller_stop!==d.plan.buyer_stop)
        add((selling?d.plan.seller_stop:d.plan.buyer_stop)?'Résiliation demandée':'Demande de résiliation reçue',1)
    }
  }
  return {needs,tasks}
}
