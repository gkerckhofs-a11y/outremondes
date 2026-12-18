'use client'
import {Flagship} from './flagship'
import {registry} from '../lib/course-companies'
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
  const captain=registry.find(c=>c.id===s.banner)
  return <section aria-label="Statut du personnage" className="panel" style={{order:-1,gridColumn:'1 / -1',overflow:'hidden',border:'1px solid #bc9756',background:'#0a1729',color:'#f9edd8'}}>
    {guard&&<img alt="" src="/art/course/geoles.webp" style={{width:'100%',height:'clamp(115px,20vw,240px)',objectFit:'cover',objectPosition:'center 56%',borderRadius:8}}/>}
    <h2 style={{color:'#ffd996'}}>Prisonnier</h2>
    <p>{auction?'Votre liberté est aux enchères. Prochaine offre minimale · '+s.price+' crédits.':guard?'Vous êtes sous la garde de la Maison '+s.prison+'.':'Vous êtes retenu par une compagnie corsaire.'}</p>
    <p>{auction?'Clôture des enchères':guard?'Libération au plus tard':'Fin de la scène'} · <time dateTime={s.deadline}>{new Date(s.deadline).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'})}</time> (Bruxelles)
    {minutes!==null&&<strong> · {minutes?Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0')+' min':'Actualisation…'}</strong>}</p>
    <nav className="actions">
      <a className="button" href="/jeu/missives">Envoyer une missive</a>
      <a className="button secondary" href={auction?'/jeu/corsaires#prise-'+s.journey:guard?'/jeu/corsaires#geoles':'/jeu/corsaires'}>{auction?'Racheter ma liberté':guard?'Voir ma détention':'Négocier ma libération'}</a>
    </nav>
    <details open={auction} style={{marginTop:16}}>
      <summary>Récit de l’abordage · {s.company||'Pirates indépendants'}</summary>
      {captain?<div style={{display:'flex',flexWrap:'wrap',gap:16,alignItems:'center',marginTop:12}}>
        <img src={captain.portrait} alt={captain.captain} style={{width:'min(100%,174px)',aspectRatio:'3/4',objectFit:'cover',border:'1px solid #bc9756',borderRadius:8}}/>
        <div style={{flex:'1 1 200px'}}><strong style={{color:'#ffd996'}}>Capitaine {captain.captain}</strong><br/><em>{captain.ship}</em><p>{captain.boarding}</p><Flagship {...captain}/></div>
      </div>:<><img alt="" src="/art/course/abordage.webp" style={{width:'100%',maxHeight:220,objectFit:'cover',borderRadius:8}}/>
      <p>{s.company?'Le pavillon de la compagnie se déploie derrière la verrière. Une escorte vous conduit à bord du bâtiment corsaire.':'Un bâtiment sans pavillon se détache du flanc de votre transport. Depuis sa soute, vous voyez les feux de votre convoi s’éloigner. Les pirates se disputent déjà le prix de votre liberté.'}</p></>}
    </details>
  </section>
}
