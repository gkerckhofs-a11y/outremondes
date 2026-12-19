'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Ceremony({children}:{children:ReactNode}){
  const [open,setOpen]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    if(open)dialog.current?.showModal()
  },[open])
  return <>
    <button className="button secondary" type="button" onClick={()=>setOpen(true)}>Ouvrir la cérémonie</button>
    {open&&createPortal(<dialog className="honour-stage" ref={dialog} onClose={()=>setOpen(false)} aria-label="Investiture impériale">
      <div className="honour-controls">
        <button type="button" onClick={()=>window.print()}>Imprimer le décret</button>
        <button type="button" onClick={()=>dialog.current?.close()}>Fermer</button>
      </div>
      <article className="honour-decree">{children}</article>
    </dialog>,document.body)}
  </>
}
