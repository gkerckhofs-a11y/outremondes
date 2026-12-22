import {houseDuty} from '../lib/house-duties'
import type {HouseMember} from '../lib/house-board'
import {houseAdministrationMandate,houseCastingMandate,isLocalMandate,mandateTitle} from '../lib/house-mandates'
import {governmentHref} from '../lib/palace-routes'
import {Portrait} from './shared'

export function MemberPortrait({person,detail}:{person:HouseMember;detail?:string}){
  return <div className="house-person">
    {person.portrait?<Portrait id={person.portrait} name={person.name}/>:
      <span aria-hidden="true" className="house-initial">{Array.from(person.name)[0]}</span>}
    <div><strong>{person.public_profile?<a href={'/personnages/'+person.id+'?palais=compagnons'}>{person.name}</a>:person.name}</strong>
      {detail&&<small>{detail}</small>}
    </div>
  </div>
}

const arrival=new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels'})
export function HouseOrganigram({members,government=false}:{members:HouseMember[];government?:boolean}){
  const groups=['Direction','Mandataires','Fonctions de service','Autres membres'].map(title=>({title,people:[] as HouseMember[]}))
  for(const person of members){
    const direction=person.leader||person.effective.includes(houseAdministrationMandate)
    const delegated=person.roles.some(role=>isLocalMandate(role)||role===houseCastingMandate)
    groups[direction?0:delegated?1:person.duty?2:3].people.push(person)
  }
  return <details className="record house-chart"><summary>Organigramme et nouveaux membres ({members.length})</summary>
    {!government&&<p><a href={governmentHref}>Gouvernement de la Maison · Voir les fonctions à pourvoir</a></p>}
    {groups.map(({title,people})=>people.length>0&&<section key={title}>
      <h3>{title}</h3>
      <ul>{people.map(p=>{
        const labels=[houseDuty(p.duty)?.[1],p.leader?'Titulaire de la Maison':'',p.effective.includes(houseAdministrationMandate)?mandateTitle(houseAdministrationMandate):'',
          ...p.roles.filter(r=>isLocalMandate(r)||r===houseCastingMandate).map(mandateTitle)].filter(Boolean)
        const joined=arrival.format(p.confirmed_at)+(Date.now()-p.confirmed_at.getTime()<604800000?' · Nouveau':'')
        return <li key={p.id}><MemberPortrait person={p} detail={(labels.join(', ')||(p.active===false?'Personnage à compléter':'Membre'))+' · Arrivée le '+joined}/></li>
      })}</ul>
    </section>)}
  </details>
}
