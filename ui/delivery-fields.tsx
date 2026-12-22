'use client'
import {useState} from 'react'
import {freightPlans,freightQuote} from '../lib/course-rules'
import {localFreight} from '../lib/economy-rules'
import type {Shipment} from '../lib/commercial-freight'

export function DeliveryFields({depots,origin,initial,risk,partners,parties,sites,house}:{
  sites:{id:string;holder:string;reachable:string[]}[];house:string;partners:{id:string;name:string}[];parties?:{seller:string;buyer:string};depots:{id:string;name:string;system:string}[];origin?:string;initial?:Shipment|null;risk:boolean}){
  const [partner,setPartner]=useState(''),[mode,setMode]=useState('')
  const seller=parties?.seller??(mode==='vente'?house:partner),buyer=parties?.buyer??(mode==='vente'?partner:house)
  const [start,setStart]=useState(origin??''),[end,setEnd]=useState(initial?.destination??'')
  const [plan,setPlan]=useState(initial?.protection??1)
  const from=depots.find(d=>d.id===start),to=depots.find(d=>d.id===end)
  const departure=sites.find(s=>s.id===start&&s.holder===seller)
  const destinations=depots.filter(w=>departure?.reachable.includes(w.system)&&sites.some(s=>s.id===w.id&&s.holder===buyer))
  const inter=from&&to&&from.system!==to.system
  const side=(label:string,name:string,value:string)=><label>{label}<select name={name} defaultValue={value}>
    <option value="vendeur">Maison vendeuse</option><option value="acheteur">Maison acheteuse</option>
  </select></label>
  return <>
    {!parties&&<>
      <label>Maison partenaire<select name="partenaire" required value={partner} onChange={e=>{setPartner(e.target.value);setEnd('')}}>
        <option value="">Choisir une Maison</option>{partners.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}
      </select></label>
      <label>Notre Maison souhaite<select name="sens" required value={mode} onChange={e=>{setMode(e.target.value);setEnd('')}}>
        <option value="">Choisir…</option><option value="achat">Acheter</option><option value="vente">Vendre</option>
      </select></label>
    </>}
    <label>Dépôt convenu<select name="fief" required value={start} onChange={e=>{setStart(e.target.value);setEnd('')}}>
      <option value="">Choisir le dépôt de départ</option>
      {depots.map(w=><option key={w.id} value={w.id}>{w.name} · {w.system}</option>)}
    </select></label>
    <label>Livraison du lot<select name="destination" value={end} onChange={e=>setEnd(e.target.value)}>
      <option value="">Remise au dépôt, sans transport</option>
      {end&&!destinations.some(w=>w.id===end)&&<option value={end}>Destination à réexaminer</option>}
      {destinations.map(w=><option key={w.id} disabled={w.id===start} value={w.id}>Livrer à {w.name} · {w.system}</option>)}
    </select></label>
    {from&&seller&&buyer&&!destinations.length&&<small>Pas de trajet direct disponible entre ces Maisons depuis ce dépôt. La remise sur place reste possible.</small>}
    {to&&<div className="gx-transport">
      <p>Jusqu’à {localFreight.capacity} unités. Chaque Maison doit détenir et contrôler son dépôt. Entre systèmes, une Porte directe et un visa des Passeurs sont nécessaires.</p>
      {side('Qui organise le départ ?','organisation',initial?.organizer??'vendeur')}
      {side('Qui paie le fret ?','payeur',initial?.payer??'vendeur')}
      {side('Qui assume les pertes ?','risque',initial?.risk??'vendeur')}
      <p>Si le vendeur assume les pertes, il reçoit le prix au prorata des unités livrées, arrondi au crédit inférieur. Si l’acheteur les assume, le prix intégral reste dû après le départ.</p>
      {risk&&<label>Protection<select name="protection" value={plan} onChange={e=>setPlan(Number(e.target.value))}>
        {freightPlans.map((p,i)=>i>0&&<option key={i} value={i}>{p.name}</option>)}
      </select></label>}
      {from&&<output>{inter?'Passage intersystème · 1 N des Passeurs':'Trajet local'} · Fret estimé {freightQuote(risk?plan:1,inter?3:localFreight.cost,10).cost} C</output>}
    </div>}
  </>
}
