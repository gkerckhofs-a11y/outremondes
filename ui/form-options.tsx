'use client'
import {useEffect,useRef,type ReactNode} from 'react'

/** Same named controls remain in the native form, even when folded. */
export function FormOptions({label,children,important=false}:{label:string;children:ReactNode;important?:boolean}){
 const ref=useRef<HTMLDetailsElement>(null)
 useEffect(()=>{
   const el=ref.current
   if(!el)return
   const frame=el.closest('.player-frame')
   const media=matchMedia('(max-width: 900px)')
   const sync=()=>{el.open=important||!media.matches||!frame?.classList.contains('mobile-compact')}
   sync()
   const observer=new MutationObserver(sync)
   if(frame)observer.observe(frame,{attributes:true,attributeFilter:['class']})
   media.addEventListener('change',sync)
   return ()=>{observer.disconnect();media.removeEventListener('change',sync)}
 },[important])
 return <details ref={ref} open className="record form-options" onInvalidCapture={()=>{if(ref.current)ref.current.open=true}}>
   <summary>{label}</summary><div className="form-options-fields">{children}</div>
 </details>
}
