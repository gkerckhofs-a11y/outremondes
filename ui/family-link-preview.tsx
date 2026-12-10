'use client'

import { useState } from 'react'

type Person = { id: string; name: string }

export function FamilyLinkPreview({name,people}:{name:string;people:Person[]}) {
  const [person,setPerson]=useState('')
  const [kind,setKind]=useState('')
  const [role,setRole]=useState('')
  const other=people.find(choice=>choice.id===person)
  const parentage=kind==='filiation'||kind==='adoption'
  const parent=role==='enfant'?other?.name:name
  const child=role==='enfant'?name:other?.name
  return <>
    <label>Avec quel personnage ?
      <select name="personne" required value={person} onChange={event=>setPerson(event.target.value)}>
        <option value="">Choisir…</option>
        {people.map(choice=><option key={choice.id} value={choice.id}>{choice.name}</option>)}
      </select>
    </label>
    <label>Lien proposé
      <select name="lien" required value={kind} onChange={event=>setKind(event.target.value)}>
        <option value="">Choisir…</option>
        {['filiation','adoption','union','concubinage','fraternité jurée'].map(value=><option key={value} value={value}>{value==='concubinage'?'Concubinage (concubin ou concubine)':value}</option>)}
      </select>
    </label>
    {kind==='concubinage' && <p>Le concubinage exige le consentement des deux personnages. Leurs titres, droits de succession et filiations relèvent d’actes distincts.</p>}
    {parentage && <label>Quel rôle tient votre personnage ?
      <select name="sens" required value={role} onChange={event=>setRole(event.target.value)}>
        <option value="">Choisir…</option>
        <option value="parent">Le parent</option>
        <option value="enfant">L’enfant</option>
      </select>
    </label>}
    <div aria-live="polite">
      {other && kind && (!parentage || role) && <p>
        <strong>Aperçu de la proposition</strong>{' · '}
        {parentage ? <>{parent} → {child} ({kind})</> : <>{name} et {other.name} ({kind})</>}
      </p>}
    </div>
  </>
}
