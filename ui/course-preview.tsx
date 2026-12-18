'use client'
import {useState} from 'react'
import {freightPlans,freightQuote,freightLoss,splitPrize} from '../lib/course-rules'

export function FreightPreview(){
  const [danger,setDanger]=useState(10), [hostile,setHostile]=useState(20)
  const [plan,setPlan]=useState(3)
  const {cost,basisPoints}=freightQuote(plan,4,danger,[hostile])
  const loss=freightLoss(20,plan,5000), prize=splitPrize(loss,60)
  return <section>
    <p>Simulation sans effet sur les convois. Un marchand expédie 20 unités pour un tarif de base de 4 crédits.</p>
    <label>Danger naturel · {danger} % <input type="range" min="0" max="25" value={danger} onChange={e=>setDanger(Number(e.target.value))}/></label>
    <label>Menace corsaire · {hostile} % <input type="range" min="0" max="30" value={hostile} onChange={e=>setHostile(Number(e.target.value))}/></label>
    <label>Protection <select value={plan} onChange={e=>setPlan(Number(e.target.value))}>
      {freightPlans.map((p,i)=><option key={p.name} value={i}>{p.name}</option>)}
    </select></label>
    <p aria-live="polite"><strong>{cost} crédits · {(basisPoints/100).toLocaleString('fr-BE')} % de risque</strong><br/>
    Exemple de prise corsaire · {20-loss} unités livrées, {prize.sponsor} au commanditaire et {prize.company} à la compagnie.</p>
  </section>
}
