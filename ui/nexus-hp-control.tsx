'use client'
import {useState,useId} from 'react'

export function NexusHpControl({hp}:{hp:number}){
 const [remaining,setRemaining]=useState(hp)
 const id=useId()
 const lost=hp-remaining
 return <div className="nexus-hp-control">
   <label htmlFor={id}>PV restants après la blessure : <strong>{remaining}/{hp}</strong></label>
   <input id={id} name="pv" type="range" min={0} max={hp} step={1} value={remaining}
     aria-valuetext={remaining+' PV restants, '+lost+' PV perdus'} onChange={e=>setRemaining(Number(e.target.value))}/>
   <div className="nexus-hp-caption"><span>0 PV</span><span>{hp} PV actuels</span></div>
   {remaining===0&&<p role="status">Hors combat, sans stase mortelle automatique. Demandez les premiers soins.</p>}
   <input type="hidden" name="confirmation" value="oui"/>
   <button className="button secondary" type="submit" disabled={lost<=0}>{lost>0?'Confirmer la perte de '+lost+' PV':'Déclarer une blessure'}</button>
   <small>Ce curseur ne rend jamais de PV. Les PV perdus doivent être soignés.</small>
 </div>
}
