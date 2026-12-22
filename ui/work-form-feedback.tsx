'use client'
import {useEffect} from 'react'

type Field=HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement
function fieldOf(e:Event){
  const field=e.target
  if(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement||field instanceof HTMLSelectElement){
    if(field.form?.matches('.work-form'))return field
  }
}

function issue(field:Field){
  const v=field.validity
  if(v.valueMissing)return field instanceof HTMLSelectElement?'Choisissez une option.':
    field instanceof HTMLInputElement&&field.type==='checkbox'?'Cochez cette case pour continuer.':'Renseignez ce champ.'
  if(field instanceof HTMLInputElement){
    if(v.badInput)return 'Saisissez une valeur valide.'
    if(v.rangeUnderflow)return 'Minimum autorisé · '+field.min
    if(v.rangeOverflow)return 'Maximum autorisé · '+field.max
    if(v.stepMismatch&&field.type==='number'&&field.step==='1')return 'Saisissez un nombre entier.'
  }
  return field.validationMessage
}

let sequence=0
function describe(e:Event){
  const field=fieldOf(e)
  const label=field?.closest('label')
  if(!field||!label)return
  let message=label.querySelector<HTMLElement>('.work-error')
  if(e.type==='invalid'&&field.form){
    // Laisser le navigateur valider et les volets FormOptions s’ouvrir.
    // Une seule indication par champ, sans la bulle qui masque le champ suivant.
    e.preventDefault()
    if(field.form.querySelector(':invalid:not(fieldset)')===field)
      requestAnimationFrame(()=>{if(field.isConnected&&!field.validity.valid)field.focus()})
    if(!message){
      message=document.createElement('span')
      message.id='work-error-'+(++sequence)
      message.className='work-error'
      // La référence explicite donne la description sans changer le nom du champ.
      message.setAttribute('aria-hidden','true')
      label.append(message)
      field.setAttribute('aria-invalid','true')
      field.setAttribute('aria-describedby',((field.getAttribute('aria-describedby')||'')+' '+message.id).trim())
    }
  }
  if(message){
    if(field.validity.valid){
      const ids=field.getAttribute('aria-describedby')?.split(/\s+/).filter(id=>id!==message.id)
      if(ids?.length)field.setAttribute('aria-describedby',ids.join(' '))
      else field.removeAttribute('aria-describedby')
      field.removeAttribute('aria-invalid')
      message.remove()
    }else message.textContent=issue(field)
  }
  if(field instanceof HTMLTextAreaElement&&field.maxLength>0){
    label.dataset.count=field.value.length+' / '+field.maxLength
    label.toggleAttribute('data-limit',field.value.length>=field.maxLength)
  }
}

export function WorkFormFeedback(){
  useEffect(()=>{
    const pending=new Map<HTMLFormElement,number>()
    function release(form:HTMLFormElement){
      window.clearTimeout(pending.get(form))
      pending.delete(form)
      form.removeAttribute('aria-busy')
      const status=form.querySelector('.work-status')
      if(status)status.textContent=''
    }
    function clear(){for(const form of pending.keys())release(form)}
    function submit(e:SubmitEvent){
      const form=e.target
      if(!(form instanceof HTMLFormElement)||!form.matches('.work-form')||e.defaultPrevented)return
      if(pending.has(form)){e.preventDefault();return}
      // Garder le bouton actif dans les données du POST, y compris son choix.
      form.setAttribute('aria-busy','true')
      const status=form.querySelector('.work-status')
      if(status)status.textContent='Envoi en cours…'
      pending.set(form,window.setTimeout(()=>release(form),15000))
      queueMicrotask(()=>{if(e.defaultPrevented)release(form)})
    }
    const events=['focusin','input','change','invalid']
    for(const name of events)document.addEventListener(name,describe,true)
    document.addEventListener('submit',submit)
    window.addEventListener('pageshow',clear)
    return ()=>{
      clear()
      for(const name of events)document.removeEventListener(name,describe,true)
      document.removeEventListener('submit',submit)
      window.removeEventListener('pageshow',clear)
    }
  },[])
  return null
}
