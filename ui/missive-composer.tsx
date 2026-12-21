'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { filterMissiveContacts, missiveProfileHref, type MissiveContact } from '../lib/missive-directory'
import { MissiveAvatar } from './missive-avatar'

const format=(n:number)=>n.toLocaleString('fr-BE')
const maxCredits=2_147_483_647, maxAura=1_000_000

export function RecipientPicker({contacts,initial}:{contacts:MissiveContact[];initial?:string}) {
  const id=useId(), [query,setQuery]=useState(''), [house,setHouse]=useState('')
  const [selected,setSelected]=useState(contacts.some(c=>c.account===initial)?initial||'':'')
  const [editing,setEditing]=useState(!selected)
  const houses=Array.from(new Map(contacts.map(c=>[c.house,c.houseName]))).sort((a,b)=>a[1].localeCompare(b[1],'fr-BE'))
  const results=filterMissiveContacts(contacts,query,house)
  const choose=(q:string,h:string)=>{
    setQuery(q);setHouse(h)
    if(!filterMissiveContacts(contacts,q,h).some(c=>c.account===selected))setSelected('')
  }
  return <fieldset className="missive-directory" data-selected={selected||undefined} data-editing={editing}>
    <legend>1. Destinataire</legend>
    {selected&&<button type="button" className="missive-recipient-toggle" onClick={()=>setEditing(v=>!v)} aria-expanded={editing}>{editing?'Fermer l’annuaire':'Modifier le destinataire'}</button>}
    <div className="missive-recipient-options">
    <div className="missive-contact-filters">
      <label htmlFor={id+'-search'}>Rechercher un personnage
        <input id={id+'-search'} type="search" value={query} onChange={e=>choose(e.target.value,house)}
          placeholder="Nom, Maison ou titre du personnage…" autoComplete="off" maxLength={120}/>
      </label>
      <label htmlFor={id+'-house'}>Maison
        <select id={id+'-house'} value={house} onChange={e=>choose(query,e.target.value)}>
          <option value="">Toutes les Maisons</option>
          {houses.map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </div>
    <p id={id+'-recipient'} className="missive-contact-label">Choisir le destinataire</p>
    <div role="radiogroup" aria-labelledby={id+'-recipient'} aria-describedby={id+'-status'} aria-required="true">
      <ul className="missive-contact-list">
        {results.map(c=>{
          const href=missiveProfileHref(c.profileId), inputId=id+'-'+c.account
          const identity=<><MissiveAvatar portrait={href?c.portrait:null}/><span className="missive-contact-text">
            <strong>{c.name}</strong><small>{[c.title,c.houseName].filter(Boolean).join(' · ')}</small>
            {href && <small className="missive-profile-hint">Voir la fiche publique</small>}
          </span></>
          return <li key={c.account} className={'missive-contact'+(selected===c.account?' selected':'')}>
            <label className="missive-contact-choice" htmlFor={inputId}>
              <input id={inputId} type="radio" name="destinataire" value={c.account} checked={selected===c.account}
                required onChange={()=>{setSelected(c.account);setEditing(false)}} aria-label={'Choisir '+c.name+' · '+c.houseName}/>
              <span>Choisir</span>
            </label>
            {href?<a className="missive-contact-identity" href={href} target="_blank" rel="noopener noreferrer"
              aria-label={'Voir la fiche publique de '+c.name+' (nouvel onglet)'}>{identity}</a>
              :<label className="missive-contact-identity" htmlFor={inputId}>{identity}</label>}
          </li>
        })}
      </ul>
    </div>

    <small>Les personnages joueurs actifs de toutes les Maisons sont joignables, même si leur fiche n’est pas publiée.</small>
    <p id={id+'-status'} className="missive-contact-status" role="status">{results.length
      ? results.length+' personnage'+(results.length===1?'':'s')+' disponible'+(results.length===1?'':'s')
      : 'Aucun personnage disponible pour cette recherche.'}</p>
    </div>
    {selected && <p className="missive-selection" role="status">Destinataire sélectionné : <strong>{contacts.find(c=>c.account===selected)?.name}</strong></p>}
  </fieldset>
}

export function MissiveComposer({document,contacts,initial,creditsAvailable,creditsOpen,auraAvailable}:{
  document:string;contacts:MissiveContact[];initial?:string;creditsAvailable:number;creditsOpen:boolean;auraAvailable:number|null
}) {
  const [credits,setCredits]=useState(''),[aura,setAura]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState('')
  const [giftEditor,setGiftEditor]=useState(false)
  const busy=useRef(false)
  const hasGift=Boolean(credits||aura)
  const cMax=Math.min(maxCredits,Math.max(0,creditsAvailable)),aMax=Math.min(maxAura,Math.max(0,auraAvailable??0))
  const valid=(value:string,max:number)=>!value || /^\d+$/.test(value)&&Number(value)>0&&Number(value)<=max
  const amountsValid=valid(credits,cMax)&&valid(aura,aMax)
  async function send(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(busy.current)return
    if(!amountsValid){setError('Vérifiez les montants et vos soldes disponibles.');return}
    const form=event.currentTarget
    const values=new FormData(form)
    if(!values.get('destinataire')){setError('Choisissez un destinataire dans l’annuaire.');return}
    busy.current=true;setSending(true);setError('')
    try {
      const result=await fetch(form.action,{method:'POST',headers:{accept:'application/json'},body:values})
      const data=await result.json()
      if(!result.ok || !data.ok) {setError(typeof data.message==='string'?data.message:'La missive n’a pas pu être envoyée.');return}
      const destination=typeof data.destination==='string' && data.destination.startsWith('/jeu/correspondances?onglet=envoyees')
        ? data.destination : '/jeu/correspondances?onglet=envoyees'
      window.location.assign(destination)
    } catch {setError('La réponse du serveur n’a pas été reçue. Réessayez : la même référence évite un double envoi.')}
    finally{busy.current=false;setSending(false)}
  }
  return <form className="form missive-composer" method="post" action="/action/politique" onSubmit={send}>
    <input type="hidden" name="retour" value="/jeu/correspondances?onglet=rediger"/>
    <input type="hidden" name="operation" value="message"/><input type="hidden" name="canal" value="lettre"/>
    <input type="hidden" name="document" value={document}/>
    <RecipientPicker contacts={contacts} initial={initial}/>
    <fieldset>
      <legend>2. Votre missive</legend>
      <label>Objet<input name="titre" required maxLength={140} placeholder="Objet de votre missive"/></label>
      <label>Texte de la missive<textarea name="texte" required maxLength={5000} rows={7} placeholder="Votre message…"/></label>
    </fieldset>
    <button type="button" className="missive-gift-toggle" aria-expanded={giftEditor||hasGift} onClick={()=>setGiftEditor(v=>!v)} hidden={hasGift}>{giftEditor||hasGift?'Fermer les dons facultatifs':'Joindre un don (facultatif)'}</button>
    <fieldset className="missive-gifts" data-expanded={giftEditor||hasGift}>
      <legend>3. Joindre un don (facultatif)</legend>
      <div className="missive-balances" aria-label="Vos avoirs disponibles">
        <div><span>Crédits disponibles</span><strong>{format(creditsAvailable)} C</strong></div>
        <div><span>Aura disponible</span><strong>{auraAvailable===null?'Non accessible':format(auraAvailable)+' pts'}</strong></div>
      </div>
      <div className="missive-gift-inputs">
        <label>Crédits à offrir<input name="credits" type="number" min="1" step="1" max={cMax||1} inputMode="numeric"
          placeholder="Aucun don" disabled={!creditsOpen||!cMax} value={credits} onChange={e=>setCredits(e.target.value)}/>
          <small>{!creditsOpen?'Les dons de crédits ne sont pas ouverts pour ce cycle.':!cMax?'Aucun crédit disponible.':credits && valid(credits,cMax)?'Restera disponible : '+format(creditsAvailable-Number(credits))+' C':'Montant entier, sans frais.'}</small>
        </label>
        <label>Aura à offrir (points)<input name="aura" type="number" min="1" step="1" max={aMax||1} inputMode="numeric"
          placeholder="Aucun don" disabled={auraAvailable===null||!aMax} value={aura} onChange={e=>setAura(e.target.value)}/>
          <small>{auraAvailable===null?'Le portefeuille Aura n’est pas accessible.':!aMax?'Aucun point disponible.':aura && valid(aura,aMax)?'Restera disponible : '+format(auraAvailable-Number(aura))+' pts':'Montant entier, sans frais.'}</small>
        </label>
      </div>
      <p className="missive-gift-note">Les dons sont réservés à l’envoi. Le destinataire les accepte ou les refuse séparément. Vous pouvez les retirer avant acceptation ; le don de crédits expire après sept jours.</p>
      {(creditsOpen&&cMax>0||auraAvailable!==null&&aMax>0) && <label className="check missive-confirmation">
        <input type="checkbox" name="confirmation_dons" value="oui" required={hasGift}/>
        Je confirme la réservation des montants indiqués au destinataire choisi.
      </label>}
    </fieldset>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="missive-send">
      <p>{hasGift?'Les montants seront vérifiés avant tout envoi.':'Aucun don joint. L’envoi est gratuit.'}</p>
      <button className="button missive-send-button" type="submit" disabled={sending||!contacts.length||!amountsValid}>
        <span aria-hidden="true">✉</span> {sending?'Envoi en cours…':'Envoyer la missive'}
      </button>
    </div>
  </form>
}
