'use client'
import {useEffect,useState} from 'react'
import {useRouter} from 'next/navigation'
import type { CaptivityStatus } from '../lib/ransoms'

export function CaptivityStatusCard({status:s}:{status:CaptivityStatus}){
  const router=useRouter()
  const [minutes,setMinutes]=useState<number|null>(null)
  useEffect(()=>{
    const tick=()=>{
      const left=Math.max(0,Math.ceil((Date.parse(s.deadline)-Date.now())/60000))
      setMinutes(left)
      if(!left)router.refresh()
    }
    tick()
    const timer=setInterval(tick,60000)
    return ()=>clearInterval(timer)
  },[s.deadline,router])
  const auction=s.phase==='enchères',guard=s.phase==='garde'
  return <section aria-label="Statut du personnage" className="panel" style={{order:-1,gridColumn:'1 / -1',overflow:'hidden',border:'1px solid #bc9756',background:'#0a1729',color:'#f9edd8'}}>
    <img alt="" src="/art/course/geoles.webp" style={{width:'100%',height:'clamp(115px,20vw,240px)',objectFit:'cover',objectPosition:'center 56%',borderRadius:8}}/>
    <h2 style={{color:'#ffd996'}}>Prisonnier</h2>
    <p>{auction?'Votre liberté est aux enchères. Prochaine offre minimale · '+s.price+' crédits.':guard?'Vous êtes sous la garde de la Maison '+s.prison+'.':'Vous êtes retenu par une compagnie corsaire.'}</p>
    <p>{auction?'Clôture des enchères':guard?'Libération au plus tard':'Fin de la scène'} · <time dateTime={s.deadline}>{new Date(s.deadline).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'})}</time> (Bruxelles)
    {minutes!==null&&<strong> · {minutes?Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0')+' min':'Actualisation…'}</strong>}</p>
    <nav className="actions">
      <a className="button" href="/jeu/missives">Envoyer une missive</a>
      <a className="button secondary" href={auction?'/jeu/corsaires#prise-'+s.journey:guard?'/jeu/corsaires#geoles':'/jeu/corsaires'}>{auction?'Racheter ma liberté':guard?'Voir ma détention':'Négocier ma libération'}</a>
    </nav>
  </section>
}
