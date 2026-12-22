'use client'
import {useState,type ReactNode} from 'react'
import {materials,names,localFreight,type Material} from '../lib/economy-rules'
import type {Quote} from '../lib/galactic-market'
const unit=(q:Quote)=>q.credits/q.units
function change(latest:Quote,previous:Quote){
  return (unit(latest)/unit(previous)-1)*100
}


const number=new Intl.NumberFormat('fr-BE',{maximumFractionDigits:2})
const rate=(n:number)=>n<0.01?'< 0,01':number.format(n)
const price=(n:number)=>rate(n)+' C/u'
function movement(n:number){
  return n===0?'Stable':(n>0?'↗ +':'↘ −')+rate(Math.abs(n))+' %'
}
function Course({asset,history}:{asset:Material;history:Quote[]}){
  const [last,prior]=history
  const peak=Math.max(...history.map(unit))
  const diff=prior?change(last,prior):null
  return <article className="gx-quote" data-asset={asset}>
    <h3>{names[asset]}</h3>
    {last?<><strong>{price(unit(last))}</strong>
      <span className={diff===null||!diff?'':diff>0?'gx-up':'gx-down'}>{diff===null?'Premier cours':movement(diff)+' depuis le cycle '+prior.cycle}</span>
      <small>Cycle {last.cycle} · {last.units} unité{last.units>1?'s':''} vendue{last.units>1?'s':''}</small>
    </>:<><strong>Sans cours</strong><small>En attente de la première vente</small></>}
    {last&&<details><summary>Historique des ventes</summary>
      {history.map(q=><div key={q.cycle} className="gx-bar">
        <b>Cycle {q.cycle}</b> · {price(unit(q))}<br/>{q.sales} vente{q.sales>1?'s':''} · {q.units} u. · {q.credits} C
        <i style={{width:100*unit(q)/peak+'%'}}/>
      </div>)}
    </details>}
  </article>
}
type Lot={id:string;quantity:number;price:number;resource:Material;name:string;mine:boolean;form:ReactNode}
export function Board({history,lots,open}:{history:Quote[];lots:Lot[];open:boolean}){
  const [asset,setAsset]=useState(''),[depot,setDepot]=useState(''),[order,setOrder]=useState('prix')
  const results=lots.filter(l=>(!asset||asset===l.resource)&&(!depot||depot===l.name)&&(order!=='moi'||l.mine))
  if(order==='prix')results.sort((a,b)=>a.price/a.quantity-b.price/b.quantity)
  if(order==='total')results.sort((a,b)=>a.price-b.price)
  return <>
    <div className="gx-quotes">{materials.map(k=><Course key={k} asset={k} history={history.filter(q=>q.resource===k)}/>)}</div>
    <details className="gx-help"><summary>Comment lire les cours et organiser le transport ?</summary>
      <p>Pour chaque matière, on divise les crédits payés par les unités vendues dans les dépôts publics. La tendance compare les deux derniers cycles avec ventes. Le cours du cycle ouvert reste provisoire. L’historique couvre jusqu’à huit cycles avec ventes. Les prix affichés sont arrondis au centième.</p>
      <p>Vous achetez le lot entier au prix annoncé, sans taxe. Il reste sur place et peut être revendu. Seuls les stocks de Maison peuvent partir par convoi local, depuis un fief détenu et contrôlé vers un autre dépôt admissible du même système. Un convoi transporte jusqu’à {localFreight.capacity} unités à partir de {localFreight.cost} C. Les passages des Passeurs pour l’assistance entre Maisons relèvent d’un accord distinct.</p>
    </details>
    <section className="panel" id="offres"><h2>Offres au dépôt</h2>
      {!open?<p>Les échanges reprendront à l’ouverture du prochain cycle.</p>:!lots.length?<p>Aucune offre ferme en cours.</p>:<>
        <div className="gx-tools form">
          <label>Matière<select value={asset} onChange={e=>setAsset(e.target.value)}><option value="">Toutes les matières</option>{materials.map(k=><option key={k} value={k}>{names[k]}</option>)}</select></label>
          <label>Dépôt<select value={depot} onChange={e=>setDepot(e.target.value)}><option value="">Tous les dépôts</option>{[...new Set(lots.map(l=>l.name))].sort().map(d=><option key={d}>{d}</option>)}</select></label>
          <label>Afficher par<select value={order} onChange={e=>setOrder(e.target.value)}><option value="prix">Prix unitaire croissant</option><option value="total">Prix du lot croissant</option><option value="date">Plus récentes</option><option value="moi">Mes offres uniquement</option></select></label>
        </div>
        <p role="status">{results.length} lot{results.length>1?'s':''} · Achat au dépôt, sans livraison ni taxe.</p>
        {!results.length&&<button type="button" className="button secondary" onClick={()=>{setAsset('');setDepot('');setOrder('prix')}}>Réinitialiser les filtres</button>}
        {results.map(l=><article className="gx-lot" key={l.id}>
          <div><small>{l.mine?'Votre offre · ':''}Dépôt de {l.name}</small>
            <h3>{names[l.resource]} · {l.quantity} u.</h3>
            <b>{price(l.price/l.quantity)}</b> · {l.price} C le lot</div>
          {l.form}
        </article>)}
      </>}
      <a href="/jeu/politique?vue=lettre">Négocier par missive</a>
    </section>
  </>
}
export function Sale({max}:{max:number}){
  const [units,setUnits]=useState(0),[total,setTotal]=useState(0)
  return <>
    <label>Unités dans le lot<input type="number" required name="quantité" min={1} max={max} onChange={e=>setUnits(e.target.valueAsNumber)}/></label>
    <label>Prix du lot en crédits<input type="number" required name="prix" min={1} max={2147483647} onChange={e=>setTotal(e.target.valueAsNumber)}/></label>
    <output>{units>0&&units<=max&&total>0&&total<=2147483647&&Number.isInteger(units)&&Number.isInteger(total)?price(total/units)+' · '+(max-units)+' u. restantes':'Indiquez les deux montants pour calculer le prix unitaire.'}</output>
  </>
}
export function Buyer({personal,treasury,cost,route}:{personal:number;treasury:number|null;cost:number;route:boolean}){
  const [account,setAccount]=useState(treasury===null?'personnage':'')
  const balance=account==='maison'?treasury:account?personal:null
  return <>
    <label>Compte payeur<select required name="compte" value={account} onChange={e=>setAccount(e.target.value)}>
      {treasury!==null&&<option value="">Choisir un compte</option>}
      <option value="personnage">Ma bourse · {personal} C</option>
      {treasury!==null&&<option value="maison">Trésor de la Maison · {treasury} C</option>}
    </select></label>
    <div aria-live="polite">
      {account==='personnage'?'Stock personnel sur place. Aucun convoi de Maison.':route?<>Pour la Maison, départ local possible sous réserve de financement. <a href="/jeu/convois">Voir les convois</a></>:'Aucun départ local possible pour votre Maison depuis ce dépôt.'}
      {balance!==null&&<b>{balance<cost?'Il manque '+(cost-balance)+' C.':'Solde après achat · '+(balance-cost)+' C'}</b>}
    </div>
    <button className="button" disabled={balance!==null&&balance<cost}>Acheter ce lot pour {cost} C</button>
  </>
}
