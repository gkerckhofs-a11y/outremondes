'use client'

import { useEffect, useId, useRef, useState } from 'react'

export function LegalAgeDialog() {
  const title=useId()
  const dialog=useRef<HTMLDialogElement>(null)
  const attestation=useRef<HTMLInputElement>(null)
  const pendingSubmit=useRef<{button: HTMLElement | null} | null>(null)
  const [confirmed,setConfirmed]=useState(false)

  useEffect(()=>{
    const form=attestation.current?.form
    if(!form)return
    const requestAge=(event:SubmitEvent)=>{
      if(attestation.current?.value==='oui')return
      event.preventDefault()
      pendingSubmit.current={button:event.submitter}
      dialog.current?.showModal()
    }
    form.addEventListener('submit',requestAge)
    return ()=>form.removeEventListener('submit',requestAge)
  },[])

  function confirm() {
    const input=attestation.current
    if(!input)return
    input.value='oui'
    setConfirmed(true)
    const submit=pendingSubmit.current
    pendingSubmit.current=null
    dialog.current?.close()
    if(submit)input.form?.requestSubmit(submit.button || undefined)
    else input.form?.querySelector<HTMLInputElement>('input[name="conditions"]')?.focus()
  }

  return <div className="legal-age">
    <input ref={attestation} type="hidden" name="majeur" value={confirmed?'oui':''}/>
    {confirmed ? <p role="status">Majorité confirmée.</p> :
      <button className="button secondary" type="button" onClick={()=>dialog.current?.showModal()}>
        Confirmer mon âge
      </button>}
    <dialog ref={dialog} aria-labelledby={title} className="legal-age-dialog" onClose={()=>{pendingSubmit.current=null}}>
      <h2 id={title}>Avez-vous 18 ans révolus ?</h2>
      <p>Le jeu en ligne est réservé aux personnes majeures.</p>
      <div className="actions">
        <button className="button" type="button" onClick={confirm}>Oui, j’ai 18 ans révolus</button>
        <button className="button secondary" type="button" onClick={()=>dialog.current?.close()}>
          Annuler
        </button>
      </div>
    </dialog>
  </div>
}
