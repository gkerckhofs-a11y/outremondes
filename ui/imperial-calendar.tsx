'use client'
import {useState} from 'react'
const styles={'bar': 'imperial-bar', 'calendar': 'imperial-calendar', 'grid': 'imperial-grid', 'heading': 'imperial-heading', 'item': 'imperial-item'}

type Entry={key:string;title:string;href:string;at:string;format?:string;reply?:string;audience?:string}
const zone='Europe/Brussels'
const iso=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
const clock=new Intl.DateTimeFormat('fr-BE',{timeZone:zone,hour:'2-digit',minute:'2-digit'})
const full=new Intl.DateTimeFormat('fr-BE',{timeZone:zone,dateStyle:'full'})
const monthLabel=new Intl.DateTimeFormat('fr-BE',{month:'long',year:'numeric',timeZone:'UTC'})
const pad=(n:number)=>String(n).padStart(2,'0')
const filters=['Tout','Invitations','Maison','Cérémonies','Échéances']
function matches(e:Entry,filter:string){
 if(filter==='Invitations')return e.reply==='invité'
 if(filter==='Maison')return e.audience==='maison'||e.format==='Conseil de Maison'
 if(filter==='Cérémonies')return ['Mariage','Funérailles','Investiture','Audience seigneuriale','Bal','Banquet diplomatique'].includes(e.format||'')
 if(filter==='Échéances')return !e.format
 return true
}
export function ImperialCalendar({items,now}:{items:Entry[];now:string}){
 const today=iso.format(new Date(now))
 const [month,setMonth]=useState(today.slice(0,7))
 const [day,setDay]=useState('')
 const [filter,setFilter]=useState('Tout')
 const [year,m]=month.split('-').map(Number)
 const start=new Date(Date.UTC(year,m-1,1))
 const offset=(start.getUTCDay()+6)%7
 const days=new Date(Date.UTC(year,m,0)).getUTCDate()
 const all=items.filter(e=>matches(e,filter)).map(e=>({...e,date:iso.format(new Date(e.at))})).sort((a,b)=>a.at.localeCompare(b.at))
 const visible=all.filter(e=>e.date.startsWith(day||month))
 const go=(target:string)=>{setMonth(target);setDay('')}
 const shift=(n:number)=>go(new Date(Date.UTC(year,m-1+n,1)).toISOString().slice(0,7))
 return <section className={'panel '+styles.calendar} id="calendrier-imperial">
  <h2>Calendrier impérial</h2>
  <p>Rendez-vous à venir et échéances de votre personnage · Heure de Bruxelles</p>
  <div className={styles.bar}>
   <label>Afficher <select value={filter} onChange={e=>{setFilter(e.target.value);setDay('')}}>{filters.map(f=><option key={f}>{f}</option>)}</select></label>
   <button type="button" onClick={()=>go(today.slice(0,7))}>Ce mois-ci</button>
   {all.length>0&&<button type="button" onClick={()=>go(all[0].date.slice(0,7))}>Prochain rendez-vous</button>}
  </div>
  <div className={styles.heading}>
   <button type="button" aria-label="Mois précédent" onClick={()=>shift(-1)}>‹</button>
   <h3 aria-live="polite">{monthLabel.format(start)}</h3>
   <button type="button" aria-label="Mois suivant" onClick={()=>shift(1)}>›</button>
  </div>
  <div className={styles.grid}>
   {['Lu','Ma','Me','Je','Ve','Sa','Di'].map(d=><span key={d}>{d}</span>)}
   {Array.from({length:days},(_,i)=>{
    const date=month+'-'+pad(i+1)
    const count=all.filter(e=>e.date===date).length
    return <button key={date} type="button" style={i===0?{gridColumnStart:offset+1}:undefined}
      aria-label={full.format(new Date(date+'T12:00Z'))+' · '+count+' au calendrier'}
      aria-current={date===today?'date':undefined} aria-pressed={day===date}
      disabled={!count} onClick={()=>setDay(day===date?'':date)}>
       {i+1}{count>0&&<small>◆ {count}</small>}
    </button>
   })}
  </div>
  {day&&<button type="button" onClick={()=>setDay('')}>Voir tout le mois</button>}
  <div aria-live="polite">
   {!visible.length&&<p>Aucune date à venir pour cette sélection.</p>}
   {visible.map((e,i)=><div key={e.key}>
    {visible[i-1]?.date!==e.date&&<h4>{full.format(new Date(e.at))}</h4>}
    <a className={styles.item} href={e.href}><time dateTime={e.at}>{clock.format(new Date(e.at))}</time>
      <span>{e.title}<small>{e.format||'Échéance'}{e.reply==='invité'?' · Réponse attendue':e.reply==='accepté'?' · Participation confirmée':''}</small></span></a>
   </div>)}
  </div>
 </section>
}
