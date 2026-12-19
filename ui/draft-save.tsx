'use client'
import {useEffect,useRef,useState} from 'react'

export function DraftSave({step}:{step:number}){
  const marker=useRef<HTMLParagraphElement>(null)
  const [message,setMessage]=useState('Sauvegarde automatique du brouillon')
  useEffect(()=>{
    const form=marker.current?.closest('form')
    if(!form)return
    const revision=form.querySelector<HTMLInputElement>('input[name="revision"]')!
    let timer:number|undefined,dirty=false,privateChange=false,disposed=false
    let pending:Promise<void>|undefined
    const save=async()=>{
      if(!dirty||disposed||pending)return
      dirty=false
      const data=new FormData(form)
      for(const field of form.querySelectorAll('fieldset:has([name="situation"]) [name]'))
        data.delete(field.getAttribute('name')!)
      data.set('choix','autosave')
      setMessage('Enregistrement en cours…')
      try{
        const res=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},body:data})
        const result=await res.json()
        if(!res.ok||!result.ok)throw Error(result.message||'Vérifiez votre connexion.')
        revision.value=String(Number(data.get('revision'))+1)
        if(!disposed&&!dirty)setMessage('Brouillon enregistré à '+new Date().toLocaleTimeString('fr-BE'))
      }catch(error){
        dirty=true
        if(!disposed)setMessage('Modifications non enregistrées. '+(error instanceof Error?error.message:'Réessayez.'))
        window.clearTimeout(timer)
      }
    }
    const queue=()=>{
      window.clearTimeout(timer)
      timer=window.setTimeout(()=>{
        if(pending){queue();return}
        pending=save().finally(()=>{pending=undefined})
      },1500)
    }
    const change=(e:Event)=>{
      if((e.target as Element).closest('fieldset:has([name="situation"])')){
        privateChange=true
        setMessage('Déclaration modifiée. Utilisez « Enregistrer et continuer ».')
        return
      }
      dirty=true
      setMessage('Modifications en attente…')
      queue()
    }
    const submit=(e:SubmitEvent)=>{
      window.clearTimeout(timer)
      if(pending){
        e.preventDefault()
        const button=e.submitter
        void pending.then(()=>{if(!disposed)form.requestSubmit(button)})
      }else dirty=privateChange=false
    }
    const warn=(e:BeforeUnloadEvent)=>{
      if(dirty||pending||privateChange){e.preventDefault();e.returnValue=true}
    }
    form.addEventListener('input',change)
    form.addEventListener('submit',submit)
    window.addEventListener('beforeunload',warn)
    return ()=>{
      disposed=true
      window.clearTimeout(timer)
      form.removeEventListener('input',change)
      form.removeEventListener('submit',submit)
      window.removeEventListener('beforeunload',warn)
    }
  },[])
  return <p ref={marker} role="status">{message}{step===2&&<><br/>La déclaration de situation reste à confirmer avec le bouton d’enregistrement.</>}</p>
}
