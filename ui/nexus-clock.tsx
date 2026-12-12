'use client'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {useRouter} from 'next/navigation'
function format(ms:number){const s=Math.ceil(Math.max(0,ms)/1000);return Math.floor(s/60).toString().padStart(2,'0')+':'+(s%60).toString().padStart(2,'0')}
function useServerClock(serverNow:number){
  const [instant,setInstant]=useState(serverNow)
  useEffect(()=>{const base=performance.now();const tick=()=>setInstant(serverNow+performance.now()-base);tick();const id=setInterval(tick,250);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick)}},[serverNow])
  return instant
}
export function NexusStasisClock({serverNow,nextAt,deadline}:{serverNow:number;nextAt:number;deadline:number}){
  const t=useServerClock(serverNow),router=useRouter(),refresh=useRef(0)
  useEffect(()=>{if(t>=nextAt&&refresh.current!==nextAt){refresh.current=nextAt;router.refresh()}},[t,nextAt,router])
  useEffect(()=>{const id=setInterval(()=>router.refresh(),5000);return()=>clearInterval(id)},[router])
  return <div className="nexus-clock" role="status"><p>Prochaine échéance vitale : <strong>{format(nextAt-t)}</strong></p><p>Survie estimée sans nouveau don : <strong>{format(deadline-t)}</strong></p><small>La Régie et le serveur font foi, même si ce téléphone est éteint.</small></div>
}
export function ShieldControl({item,reference,serverNow,activeUntil,cooldownUntil,eligible}:{item:string;reference:string;serverNow:number;activeUntil:number;cooldownUntil:number;eligible:boolean}){
  const t=useServerClock(serverNow),router=useRouter(),audio=useRef<AudioContext|null>(null),alerted=useRef(0)
  const [pending,setPending]=useState(false),[message,setMessage]=useState('')
  const active=activeUntil>t,recharge=cooldownUntil>t
  useEffect(()=>{
    if(activeUntil&&t>=activeUntil&&alerted.current!==activeUntil&&activeUntil>serverNow-1000){
      alerted.current=activeUntil;setMessage('Le bouclier est désactivé.')
      try{
        const key='nexus-shield-'+item+'-'+activeUntil
        if(sessionStorage.getItem(key))return
        sessionStorage.setItem(key,'1')
        const ctx=audio.current
        if(ctx?.state==='running'){
          const osc=ctx.createOscillator(),gain=ctx.createGain()
          osc.frequency.value=740;gain.gain.value=.18;osc.connect(gain);gain.connect(ctx.destination)
          osc.start();osc.stop(ctx.currentTime+.5)
        }
        if('vibrate' in navigator)navigator.vibrate([150,80,150])
      }catch{}
      router.refresh()
    }
  },[activeUntil,t,serverNow,item,router])
  useEffect(()=>{if(!active)return;const id=setInterval(()=>router.refresh(),15000);return()=>clearInterval(id)},[active,router])
  async function change(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(pending)return
    const data=new FormData(e.currentTarget)
    setPending(true);setMessage('')
    try{
      if(!active){try{audio.current??=new AudioContext();await audio.current.resume()}catch{setMessage('Son non disponible sur cet appareil. Le compte à rebours reste valide.')}}
      const response=await fetch('/action/nexus-v1',{method:'POST',body:data,headers:{accept:'application/json'},credentials:'same-origin'})
      const body=await response.json()
      if(!response.ok||!body.ok)throw Error(body.message||'Action non confirmée.')
      router.refresh()
    }catch(error){setMessage(error instanceof Error?error.message:'Action non confirmée.')}
    finally{setPending(false)}
  }
  return <div className="nexus-shield">
    <p className="nexus-shield-status" role="status">{active?'Bouclier actif · '+format(activeUntil-t):recharge?'Recharge · '+format(cooldownUntil-t):eligible?'Disponible':'Indisponible'}</p>
    <p><small>Protection fictionnelle, cinq minutes sur dix. Aucun point d’armure supplémentaire. Le son dépend de l’appareil.</small></p>
    <form action="/action/nexus-v1" method="post" className="form" onSubmit={change}>
      <input type="hidden" name="retour" value="/personnage?onglet=nexus"/>
      <input type="hidden" name="reference" value={reference}/>
      <input type="hidden" name="objet" value={item}/>
      <input type="hidden" name="operation" value={active?'arreter-bouclier':'activer-bouclier'}/>
      <button className="button" disabled={pending||!active&&(!eligible||recharge)}>{active?'Désactiver le bouclier':'Activer le bouclier'}</button>
    </form>
    {message&&<p role="alert">{message}</p>}
  </div>
}
