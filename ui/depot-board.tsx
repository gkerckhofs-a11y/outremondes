import { resources,names,materials } from '../lib/economy-rules'
import { balances,depotForecast,projectGaps } from '../lib/depot-forecast'
import { storage,type TitledWorld } from '../lib/economy-ledger'
import { pool,rows } from '../lib/db'
import { Medal } from './resource-medal'
import type { Position, Work } from '../lib/depot-forecast'

const quantity=(n:number)=>n.toLocaleString('fr-BE')
const depot=(id:string)=>'/jeu/intendance#depot-'+encodeURIComponent(id)
export function Resources({stock}:{stock:Position[]}){
  const summary=balances(stock)
  return <dl className="im-totals">{resources.map(key=>{
    const {available,reserved}=summary[key]
    return <div key={key}><dt><Medal kind={key} size={52}/>{names[key]}</dt>
      <dd><b>{quantity(available)}</b> disponible{available>1?'s':''}</dd>
      <dd>{quantity(reserved)} en réserve</dd></div>
  })}</dl>
}
export function Gauges({lines}:{lines:ReturnType<typeof depotForecast>}){
  return <div className="im-gauges">{lines.map(({key,available,reserved,space:s})=>{
    const warning=s?.loss?'loss':s&&s.used>=s.cap?'full':s&&s.used>=s.cap*.85?'near':'ok'
    return <div key={key} className="im-line" data-level={warning}>
      <div className="im-row"><strong><Medal kind={key} size={32}/>{names[key]}</strong>
        {s&&<span>{s.used} / {s.cap} · {Math.round(s.used*100/s.cap)} %</span>}</div>
      {s&&<div className="im-meter" role="meter" aria-label={'Occupation du dépôt · '+names[key]} aria-valuemin={0} aria-valuemax={s.cap} aria-valuenow={Math.min(s.used,s.cap)} aria-valuetext={s.used+' sur '+s.cap}>
        {[available,reserved,s.other].map((n,i)=><i key={i} style={{width:100*n/s.cap+'%'}}/>)}
      </div>}
      <div className="im-key"><span>{available} disponible{available>1?'s':''}</span><span>{reserved} en réserve</span>
      {s&&<>{s.other>0&&<span className="im-other">{s.other} {s.other>1?'autres stocks':'autre stock'}</span>}<span className="im-free">{s.free} libre{s.free>1?'s':''}</span></>}</div>
      {s&&<div className="im-preview">
        {s.production===null?'Rendement non confirmé':<>Production prévue +{s.production}</>}
        {s.nextCap!==s.cap&&<> · capacité future {s.nextCap}</>}
        {!!s.loss?<b> · Perte possible de {s.loss} {s.loss===1?'unité':'unités'}</b>:warning==='full'?<b> · Dépôt plein</b>:warning==='near'?<b> · Presque plein</b>:null}
      </div>}
    </div>
  })}</div>
}

// Called only after houseBudgetForecast has verified the accounting mandate.
export async function DepotBoard({home,stock,worlds,cycle}:{home:string;stock:Position[];worlds:TitledWorld[];cycle:number}){
  const db=pool(), owned=worlds.filter(w=>w.holder===home&&w.controller===home)
  const [works,broken,orders,receipts,spaces]=await Promise.all([
    rows<Work>(db,"SELECT task,building,state,fief FROM eco_projects WHERE cycle=$1 AND house=$2 AND state IN ('préparé','exécuté')",[cycle,home]),
    rows(db,"SELECT fief FROM eco_buildings WHERE fief=ANY($1::text[]) AND kind='entrepôt' AND damaged AND active_from<=$2",[owned.map(w=>w.id),cycle]),
    rows(db,"SELECT state,count(*)::int n FROM eco_freight WHERE house=$1 AND state IN ('en transit','préparé') GROUP BY state",[home]),
    rows(db,"SELECT detail FROM eco_operations WHERE cycle=$1 AND kind='production' AND detail->>'house'=$2",[cycle,home]),
    Promise.all(owned.map(w=>storage(db,w.id,cycle)))
  ])
  const gaps=projectGaps(stock,works)
  const alerts:{label:string;href:string;urgent:boolean}[]=[]
  const journal='/jeu/ma-maison?onglet=intendance&salon=journal&cycle='+cycle
  const depots=owned.map((w,i)=>{
    const lines=depotForecast(w,home,stock,spaces[i],works)
    const add=(msg:string)=>alerts.push({label:w.name+' · '+msg,href:depot(w.id),urgent:true})
    if(broken.some(r=>r.fief===w.id))add('Entrepôt endommagé')
    const gap=gaps.alloy.get(w.id)
    if(gap)add('Projets en attente · manque de '+gap+(gap===1?' unité d’alliages':' unités d’alliages'))
    for(const {space:s,key} of lines)if(s){
      if(s.loss)add(names[key]+' · '+s.loss+(s.loss===1?' unité menacée':' unités menacées')+' au prochain cycle')
      else if(s.used>=s.cap)add(names[key]+' · dépôt plein')
    }
    return {w,lines}
  })
  if(gaps.credits)alerts.unshift({label:'Projets en attente · manque de '+gaps.credits+(gaps.credits===1?' crédit':' crédits'),href:'/jeu/intendance',urgent:true})
  for(const order of orders)alerts.push({label:(order.state==='préparé'?'Convois préparés':'Convois en transit')+' · '+order.n,href:'/jeu/convois',urgent:false})
  const received=receipts.filter(({detail:d})=>d.gross>d.admin||materials.some(k=>d.received?.[k]>0))
  if(received.length)alerts.push({label:'Production reçue ce cycle · '+received.length+(received.length===1?' fief':' fiefs'),href:journal+'&nature=production',urgent:false})
  return <div className="im-board">
    <div className="im-title"><h2>Réserves de la Maison</h2><span>Cycle {cycle}</span></div>
    <Resources stock={stock}/>
    {!!alerts.length&&<div className="im-alerts"><h3>Bulletin de l’intendant</h3>{alerts.map(({label,href,urgent},i)=><a key={i} href={href} data-urgent={urgent}><span>{label}</span><span aria-hidden="true">→</span></a>)}</div>}
    {!!depots.length&&<div className="im-index"><h3>Occupation des dépôts</h3>
      {depots.map(({w,lines})=><a href={depot(w.id)} key={w.id}><strong>{w.name}</strong>{lines.map(({key,space:s})=>s&&<span key={key} title={names[key]}><Medal size={24} kind={key}/><span className="im-sr">{names[key]} </span>{s.used}/{s.cap}<i style={{width:100*s.used/s.cap+'%'}} data-risk={!!s.loss||!s.free}/></span>)}</a>)}
      <small>Occupation totale, autres stocks compris. Prévisions à stocks et contrôle constants, avant les mouvements à venir.</small></div>}
    <a className="im-link" href="/jeu/intendance">Intendance et dépôts →</a>
  </div>
}
