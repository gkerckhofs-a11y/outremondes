'use client'
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {parseComptoirCart,type CartLine} from '../lib/comptoirs-cart-rules'

export type CartOffer=Omit<CartLine,'quantity'>&{name:string;shop:string;stock:number;selling:boolean}
type Basket=Record<string,number>
type Pending={reference:string;lines:CartLine[];mode:'direct'|'cart'}
type Stored={basket:Basket;pending:Pending|null}
const empty=():Stored=>({basket:{},pending:null})
const path='/jeu/comptoirs-imperium'
const fmt=(n:number)=>n.toLocaleString('fr-BE')+' C'
type Context={offers:CartOffer[];credits:number;active:boolean;ready:boolean;state:Stored;busy:boolean;message:string;setQuantity:(number:number,quantity:number)=>void;add:(number:number,quantity:number)=>void;buy:(lines:CartLine[],mode:Pending['mode'])=>Promise<void>;retry:()=>Promise<void>}
const Cart=createContext<Context|null>(null)
function useCart(){const c=useContext(Cart);if(!c)throw new Error('Panier indisponible');return c}
function read(key:string):Stored{
 try{
  const v=JSON.parse(localStorage.getItem(key)||'null')
  if(!v||typeof v!=='object')return empty()
  const basket:Basket={}
  for(const [k,n] of Object.entries(v.basket||{})){
   if(/^(?:[1-9]|[1-4][0-9]|50)$/.test(k)&&typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=1000)basket[k]=n
  }
  const p=v.pending,checked=p&&parseComptoirCart(JSON.stringify(p.lines))
  const pending:Pending|null=p&&checked&&typeof p.reference==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(p.reference)&&['direct','cart'].includes(p.mode)?{reference:p.reference,lines:checked.lines,mode:p.mode}:null
  return {basket,pending}
 }catch{return empty()}
}
const lineFor=(o:CartOffer,quantity:number):CartLine=>({number:o.number,quantity,price:o.price,revision:o.revision,version:o.version})

export function ComptoirCartProvider({character,credits,active,offers,children}:{character:string;credits:number;active:boolean;offers:CartOffer[];children:ReactNode}){
 const key='outreciel:comptoirs:panier:v1:'+character
 const [state,setState]=useState<Stored>(empty),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const lock=useRef(false)
 useEffect(()=>{
  setState(read(key));setReady(true)
  const sync=(e:StorageEvent)=>{if(e.key===key&&!lock.current)setState(read(key))}
  window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync)
 },[key])
 function persist(next:Stored){
  try{localStorage.setItem(key,JSON.stringify(next));setState(next);return true}
  catch{setMessage('Le stockage local du panier est inaccessible. Autorisez-le avant de passer commande.');return false}
 }
 function setQuantity(number:number,quantity:number){
  if(!ready||lock.current||state.pending)return
  const basket={...state.basket}
  if(quantity===0)delete basket[number]
  else if(Number.isInteger(quantity)&&quantity>=1&&quantity<=1000)basket[number]=quantity
  else return
  persist({basket,pending:null})
 }
 function add(number:number,quantity:number){
  if(!active||!ready||lock.current||state.pending)return
  const o=offers.find(x=>x.number===number),sum=(state.basket[number]||0)+quantity
  if(!o?.selling||!Number.isInteger(quantity)||quantity<1||sum>Math.min(1000,o.stock)){setMessage('Quantité indisponible dans cette boutique.');return}
  if(persist({basket:{...state.basket,[number]:sum},pending:null}))setMessage(o.name+' ajouté au panier.')
 }
 async function send(pending:Pending){
  if(lock.current||!ready)return
  lock.current=true;setBusy(true);setMessage('')
  if(!persist({...state,pending})){lock.current=false;setBusy(false);return}
  try{
   const form=new URLSearchParams({operation:'acheter-panier',reference:pending.reference,personnage:character,confirmation:'oui',panier:JSON.stringify(pending.lines),retour:path+'?vue=achats'})
   const response=await fetch('/action/comptoirs-v60',{method:'POST',headers:{Accept:'application/json'},body:form,credentials:'same-origin'})
   const result=await response.json()
   if(response.ok&&result.ok===true){
    const basket={...state.basket}
    if(pending.mode==='cart')for(const line of pending.lines){const remaining=(basket[line.number]||0)-line.quantity;if(remaining>0)basket[line.number]=remaining;else delete basket[line.number]}
    if(persist({basket,pending:null}))window.location.assign(path+'?vue=achats&info='+encodeURIComponent('Achat enregistré. Vos objets sont dans Mes possessions.'))
    else setMessage('Achat confirmé. Le stockage local est inaccessible ; ne recommencez pas avec une nouvelle référence.')
   }else if(response.status===400||response.status===409){
    if(persist({...state,pending:null}))setMessage(typeof result.message==='string'?result.message:'Achat refusé. Rechargez la boutique.')
   }else setMessage('Confirmation non reçue. Réessayez la même commande après reconnexion ou rétablissement du service.')
  }catch{setMessage('Confirmation non reçue. Réessayez la même commande : aucun double débit ne sera créé.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function buy(lines:CartLine[],mode:Pending['mode']){
  if(!active||!ready||state.pending||lock.current)return
  const checked=parseComptoirCart(JSON.stringify(lines))
  if(!checked||checked.total>credits){setMessage('Vérifiez les quantités et vos crédits disponibles.');return}
  await send({reference:crypto.randomUUID(),lines:checked.lines,mode})
 }
 async function retry(){if(state.pending)await send(state.pending)}
 return <Cart.Provider value={{offers,credits,active,ready,state,busy,message,setQuantity,add,buy,retry}}>{children}</Cart.Provider>
}

export function ComptoirCartLink({current}:{current:boolean}){
 const {state,ready}=useCart(),count=Object.values(state.basket).reduce((a,b)=>a+b,0)
 return <a href={path+'?vue=panier'} aria-current={current?'page':undefined}>Mon panier{ready?' ('+count+')':''}</a>
}
export function ComptoirCartNotice(){
 const c=useCart()
 return <div className="comptoir-cart-notice">
  {c.message&&<p role="status">{c.message}</p>}
  {c.state.pending&&<div className="record"><p>Une commande de {fmt(c.state.pending.lines.reduce((a,l)=>a+l.quantity*l.price,0))} attend sa confirmation. Ne passez pas une nouvelle commande.</p><button className="button" type="button" disabled={c.busy} onClick={()=>void c.retry()}>Vérifier / réessayer la commande</button></div>}
 </div>
}
export function ComptoirPurchase({number}:{number:number}){
 const c=useCart(),o=c.offers.find(x=>x.number===number)
 const [raw,setRaw]=useState('1'),quantity=Number(raw)
 if(!o?.selling||o.stock<1||!c.active)return null
 const total=quantity*o.price,valid=Number.isInteger(quantity)&&quantity>=1&&quantity<=Math.min(1000,o.stock)&&total<=1000000
 const locked=!c.ready||c.busy||!!c.state.pending
 return <div className="form comptoir-buy">
  <label>Quantité<input type="number" min={1} max={Math.min(1000,o.stock)} step={1} value={raw} onChange={e=>setRaw(e.target.value)} disabled={locked}/></label>
  {valid?<p aria-live="polite">Total : <strong>{fmt(total)}</strong>{total<=c.credits&&<> · Solde après achat : {fmt(c.credits-total)}</>}</p>:<p>Vérifiez la quantité.</p>}
  {valid&&total>c.credits&&<p>Crédits insuffisants pour cet achat.</p>}
  <div className="comptoir-cart-actions"><button className="button" type="button" disabled={locked||!valid||total>c.credits} onClick={()=>void c.buy([lineFor(o,quantity)],'direct')}>Acheter avec mes crédits</button><button className="button secondary" type="button" disabled={locked||!valid} onClick={()=>c.add(number,quantity)}>Ajouter au panier</button></div>
 </div>
}
export function ComptoirQuickAdd({number}:{number:number}){
 const c=useCart(),o=c.offers.find(x=>x.number===number)
 if(!o?.selling||o.stock<1||!c.active)return null
 return <button className="button" type="button" disabled={!c.ready||c.busy||!!c.state.pending||(c.state.basket[number]||0)>=Math.min(1000,o.stock)} onClick={()=>c.add(number,1)}>Ajouter au panier</button>
}
export function ComptoirCartCheckout(){
 const c=useCart(),entries=Object.entries(c.state.basket).map(([number,quantity])=>({number:Number(number),quantity,offer:c.offers.find(o=>o.number===Number(number))}))
 const lines=entries.flatMap(({offer,quantity})=>offer?[lineFor(offer,quantity)]:[])
 const parsed=parseComptoirCart(JSON.stringify(lines)),total=lines.reduce((sum,l)=>sum+l.price*l.quantity,0)
 const available=entries.every(({offer,quantity})=>!!offer?.selling&&quantity<=offer.stock)
 const locked=!c.ready||c.busy||!!c.state.pending
 if(!c.ready)return <p>Chargement de votre panier…</p>
 if(!entries.length)return <p>Votre panier est vide. <a href={path}>Découvrir les boutiques</a>.</p>
 return <div className="comptoir-cart">
  <ul className="comptoir-register">{entries.map(({number,quantity,offer})=><li key={number}><div><a href={path+'?numero='+number}><strong>{offer?.name??'Référence '+number}</strong></a>{offer&&<><p>{offer.shop} · {fmt(offer.price)} / unité</p><p>{offer.selling?offer.stock+' en stock':'Hors vente'}</p></>}</div><div className="comptoir-cart-actions"><label>Quantité<input aria-label={'Quantité '+(offer?.name??number)} type="number" min={1} max={Math.min(1000,offer?.stock||1000)} step={1} value={quantity} disabled={locked} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=1000)c.setQuantity(number,n)}}/></label><strong>{offer?fmt(offer.price*quantity):'Indisponible'}</strong><button className="button secondary" type="button" disabled={locked} onClick={()=>c.setQuantity(number,0)}>Retirer</button></div></li>)}</ul>
  <p aria-live="polite">Total : <strong>{fmt(total)}</strong> · Ma bourse : {fmt(c.credits)}</p>
  {total<=c.credits&&<p>Solde après achat : {fmt(c.credits-total)}</p>}
  {!available&&<p>Un article est indisponible ou en quantité insuffisante. Modifiez le panier.</p>}
  {!parsed&&<p>Maximum : 1 000 unités et 1 000 000 C par commande.</p>}
  {total>c.credits&&<p>Crédits insuffisants.</p>}
  {!c.active&&<p>Les achats sont fermés pour votre personnage.</p>}
  <button className="button" type="button" disabled={locked||!c.active||!available||!parsed||total>c.credits} onClick={()=>void c.buy(lines,'cart')}>Acheter le panier avec mes crédits</button>
  <p><a href={path}>Continuer mes achats</a></p>
  <small>Les prix et stocks sont vérifiés à la confirmation. Le panier ne réserve pas les marchandises.</small>
 </div>
}
