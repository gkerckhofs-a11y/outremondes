'use client'
import {useEffect} from 'react'

export function NexusVisit(){
  useEffect(()=>{
    function record(){
      if(document.visibilityState!=='visible')return
      document.removeEventListener('visibilitychange',record)
      void fetch('/action/visite-nexus',{method:'POST',headers:{Accept:'application/json'},
        body:new URLSearchParams({retour:'/jeu'}),keepalive:true}).catch(()=>{})
    }
    document.addEventListener('visibilitychange',record)
    record()
    return ()=>document.removeEventListener('visibilitychange',record)
  },[])
  return null
}
