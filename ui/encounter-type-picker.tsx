'use client'

import { useState } from 'react'
import { encounterMode, encounterModeChoices, encounterModeLabels, type EncounterMode } from '../lib/encounter-formats'

export function EncounterTypePicker({initialMode,initialFormat,initialKit}:{initialMode?:string;initialFormat?:string;initialKit?:boolean}) {
  const [mode,setMode]=useState<EncounterMode>(encounterMode(initialMode,initialFormat))
  const [kind,setKind]=useState(initialFormat||'')
  const [kit,setKit]=useState(initialKit??encounterMode(initialMode,initialFormat)==='aventure')
  function choose(next:EncounterMode) {
    setMode(next)
    if(!encounterModeChoices[next].some(([id])=>id===kind))setKind(next==='aventure'?'Expédition':'')
    setKit(next==='aventure')
  }
  return <div className="meeting-mode-picker">
    <fieldset>
      <legend>Quelle expérience souhaitez-vous organiser ?</legend>
      {(['salon','aventure'] as const).map(value=><label key={value} className="meeting-mode-option">
        <input type="radio" name="experience" value={value} checked={mode===value} onChange={()=>choose(value)} required/>
        <span><strong>{encounterModeLabels[value]}</strong><small>{value==='salon'?'Relations, diplomatie, cérémonies et vie de l’Imperium.':'Expédition, découverte, diplomatie et action, avec l’appui de la Régie.'}</small></span>
      </label>)}
    </fieldset>
    <label htmlFor="rp-meeting-kind">Type de rencontre</label>
    <select id="rp-meeting-kind" name="format" value={kind} onChange={event=>setKind(event.target.value)} required>
      <option value="">Choisir…</option>
      {encounterModeChoices[mode].map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
    {mode==='aventure'&&<p className="notice">Le Kit Orga apporte la matière de l’aventure. Précisez votre projet dans l’invitation, puis demandez le kit à la Régie.</p>}
    <label className="meeting-mode-option"><input type="checkbox" name="kit" value="oui" checked={kit} onChange={event=>setKit(event.target.checked)}/><span>Demander un Kit Orga à la Régie</span></label>
  </div>
}
