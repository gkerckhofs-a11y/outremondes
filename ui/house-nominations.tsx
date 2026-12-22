'use client'

import {useState} from 'react'
import {localFunctions,mandateGroups,mandateTitle,type LocalMandate} from '../lib/house-mandates'

export type Nominee={
  id:string;account:string;name:string;direct:LocalMandate[];admin:boolean
  accorder:LocalMandate[];retirer:LocalMandate[]
}
type Mode='accorder'|'retirer'

export function NominationFields({people,initial,role,mode,back}:{
  people:Nominee[];initial:string;role?:LocalMandate;mode:Mode;back:string
}){
  const [action,setAction]=useState(mode)
  const [person,setPerson]=useState(initial)
  const [selection,setSelection]=useState<LocalMandate[]>(role&&initial?[role]:[])
  const grant=action==='accorder'
  const candidates=role?people.filter(p=>p[action].includes(role)):people.filter(p=>p[action].length||p.id===person)
  const member=candidates.find(p=>p.id===person)
  const available=member?.[action]??[]
  const selected=available.filter(r=>selection.includes(r))
  const names=(roles:LocalMandate[])=>roles.map(mandateTitle).join(', ')||'Aucun'
  const changeMember=(id:string)=>{
    setPerson(id)
    setSelection(role&&id?[role]:[])
  }
  return <>
    {role?<div className="nomination-focus">
      <strong>{grant?'Nommer':'Révoquer'} · {mandateTitle(role)}</strong>
      <a href={back}>Toutes les fonctions</a>
    </div>:<div className="nomination-mode" role="group" aria-label="Décision">
      {(['accorder','retirer'] as const).map(key=><button type="button" key={key} aria-pressed={key===action}
        onClick={()=>{if(action!==key){setAction(key);setSelection([]);if(!member?.[key].length)setPerson('')}}}>{key==='accorder'?'Nommer':'Révoquer'}</button>)}
    </div>}
    {!candidates.length?<p>Aucun membre éligible pour cette décision.</p>:<>
      <label>Membre de la Maison
        <select value={person} onChange={e=>changeMember(e.target.value)} required>
          <option value="">Choisir un membre…</option>
          {candidates.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {person&&!member&&<p>Ce membre n’est plus disponible pour cette décision.</p>}
    </>}
    {member&&<>
      <input type="hidden" name="compte" value={member.account}/>
      <input type="hidden" name="personnage" value={member.id}/>
      <input type="hidden" name="choix" value={action}/>
      <div className="nomination-current">
        <strong>Mandats directs · {names(member.direct)}</strong>
        {member.admin&&<p>L’administration couvre les cinq fonctions. Le retrait d’un mandat direct ne supprime pas les droits hérités.</p>}
      </div>
      {!available.length?<p>{grant?'Aucune fonction supplémentaire à confier à ce membre.':'Aucun mandat direct que vous puissiez retirer.'}</p>:
        <div className="mandate-choices">
          {mandateGroups.map(group=>{
            const roles=group.roles.filter(r=>available.includes(r))
            return roles.length>0&&<fieldset key={group.title}><legend>{group.title}</legend>
              {roles.map(r=><label key={r}>
                <input type="checkbox" name={'mandat-'+r} value="oui" checked={selected.includes(r)}
                  onChange={e=>setSelection(e.target.checked?[...selected,r]:selected.filter(s=>s!==r))}/>
                <span><strong>{localFunctions[r].title}</strong><small>{localFunctions[r].task}</small></span>
              </label>)}
            </fieldset>
          })}
        </div>}
      {available.length>0&&<div className="nomination-confirm">
        <div aria-live="polite">{selected.length?<><strong>{member.name}</strong> · {grant?'À confier':'À retirer'} · {names(selected)}</>:
          'Cochez une ou plusieurs fonctions.'}</div>
        <button type="submit" className={'button'+(grant?'':' secondary')} disabled={!selected.length}>
          {grant?'Confirmer la nomination':'Confirmer le retrait'}
        </button>
      </div>}
    </>}
  </>
}
