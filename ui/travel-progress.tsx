'use client'
import { useEffect, useState } from 'react'

export function TravelProgress({departedAt,arriveAt,serverNow}:{departedAt:string;arriveAt:string;serverNow:number}){
  const [now,setNow]=useState(serverNow)
  useEffect(()=>{
    const start=performance.now()
    const timer=setInterval(()=>setNow(serverNow+performance.now()-start),1000)
    return ()=>clearInterval(timer)
  },[serverNow])
  const from=Date.parse(departedAt),until=Date.parse(arriveAt)
  const progress=Math.min(100,Math.max(0,(now-from)/Math.max(1,until-from)*100))
  const seconds=Math.max(0,Math.ceil((until-now)/1000))
  return <div className="travel-list-progress"><progress aria-label="Progression temporelle du voyage" max={100} value={progress}/><p role="timer">{seconds?'Temps restant estimé · '+Math.floor(seconds/60)+' min '+String(seconds%60).padStart(2,'0')+' s':'Heure d’arrivée atteinte. Actualisez le suivi.'}</p></div>
}
