import {activeMember,authority} from '../lib/economy-ledger'
import {Roll} from './relief-roll'
import {randomUUID} from 'node:crypto'
import {pool,rows,one,type Actor} from '../lib/db'
import {surveyList} from '../lib/college-surveys'
import {formulas} from '../lib/officine'
import {reliefList} from '../lib/relief'
import {civilPresence} from '../lib/civil-travel'
import {Btn,Form,Input,Panel,Select,type R} from './shared'
import {RemedyArt} from './remedy-art'

export async function Relief({cycle,person,doses=[],manage=false,actor}:{actor?:Actor;cycle:number;person?:string;doses?:R[];manage?:boolean}){
 const db=pool(),calls=await reliefList(db,cycle)
 const back=person?'/jeu/sante':'/regie/ateliers'
 const worlds=manage?await surveyList(db):[]
 const here=person&&calls.length?(await civilPresence(db,person)).world:null
 const doctors=here?await rows(db,"SELECT id,name FROM pro_players WHERE account IS NOT NULL AND profession='MEDECIN' AND id<>$1 ORDER BY name",[person]):[]
 const m=actor?await activeMember(db,actor.id):null
 const house=actor&&m&&(await authority(db,actor,m.house)).manage?m.house:null
 const members=house?await rows(db,'SELECT id,name FROM pro_players WHERE house=$1 AND account IS NOT NULL ORDER BY name',[house]):[]
 const doctor=person&&await one(db,"SELECT id FROM pro_players WHERE id=$1 AND profession='MEDECIN'",[person])
 const sponsors=await rows(db,`SELECT s.*,h.name,p.name coordinator_name FROM relief_support s JOIN relief_calls r ON r.id=s.request JOIN houses h ON h.id=s.house LEFT JOIN pro_players p ON p.id=s.coordinator AND p.house=s.house WHERE r.cycle=$1 AND r.closed IS NULL`,[cycle])
 const peers=await rows(db,`SELECT v.*,p.name FROM relief_volunteers v JOIN relief_calls r ON r.id=v.request JOIN pro_players p ON p.id=v.doctor AND p.profession='MEDECIN' WHERE r.cycle=$1 AND r.closed IS NULL`,[cycle])
 const roll=<Roll cycle={cycle} house={house} person={person}/>
 if(!calls.length&&!manage)return roll
 return <><Panel title="Convois humanitaires">
 <img src={person?'/art/secours/providence.webp':'/art/secours/appel.webp'} alt={person?'Le Convoi de la Providence':'L’appel du Collège'} style={{width:'100%',borderRadius:12}}/>
 {manage&&<details><summary>Lancer un appel du Collège</summary>
 <Form action="santé" back={back} values={{operation:'secours-ouvrir',cycle,id:randomUUID()}}>
 <Select name="monde" label="Destination" items={worlds.map(w=>[w.id,w.name])} required/>
 <Select name="remede" label="Remède" items={formulas.map(c=>c.cure)} required/>
 <Input name="quantite" label="Doses demandées (1 à 100)" type="number" required/><Btn>Ouvrir pour ce cycle</Btn></Form></details>}
 {person&&<p>Scellez une dose de votre réserve puis rejoignez la destination par les voies habituelles. L’appel ne vaut pas sauf-conduit. Sur place, remettez votre don à un médecin. Une dose non livrée redevient disponible au retrait ou à la fin de l’appel.</p>}
 {calls.map(c=>{
  const data={cycle,id:c.id}
  const support=sponsors.filter(s=>s.request===c.id),ours=support.find(s=>s.house===house)
  const doctorsOnCall=peers.filter(v=>v.request===c.id),joined=doctorsOnCall.some(v=>v.doctor===person)
  const free=doses.find(x=>x.cure===c.cure&&!x.held&&!x.donated)
  return <article key={c.id}>
   <h3>{c.name} · {c.cure}</h3>
   <RemedyArt name={c.cure}/><p>{c.received} / {c.target} doses livrées · {c.packed} scellées · {c.target-c.packed-c.received} recherchées</p>
   {support.map(s=><p key={s.house}>{s.name} · Coordination assurée par {s.coordinator_name??'un membre à désigner'}{s.escort?' · Escorte proposée':''}</p>)}
   {doctorsOnCall.length>0&&<p>Médecins volontaires · {doctorsOnCall.map(v=>v.name).join(', ')}</p>}
   {doctor&&<Form action="santé" back={back} values={{...data,operation:'secours-maison-'+(joined?'retrait':'volontaire')}}><Btn>{joined?'Retirer mon nom':'Inscrire mon nom parmi les médecins volontaires'}</Btn></Form>}
   {house&&<details><summary>Engager ma Maison</summary>
   <p>La coordination est publique. L’intendance pourra rembourser les achats après livraison. Aucune dépense automatique.</p>
   <Form action="santé" back={back} values={{...data,operation:'secours-maison-soutenir'}}><Select name="personne" label="Responsable du convoi" items={members.map(m=>[m.id,m.name])} required/><Btn>{ours?'Changer de responsable':'Publier notre soutien'}</Btn></Form>
   {ours&&<Form action="santé" back={back} values={{...data,operation:'secours-maison-'+(ours.escort?'rappeler':'escorter')}}><p>Votre patrouille doit couvrir le trajet vers ce monde. La protection ne se cumule pas avec les autres patrouilles.</p><Btn>{ours.escort?'Retirer l’escorte humanitaire':'Proposer nos patrouilles aux convoyeurs'}</Btn></Form>}
   </details>}
   {person&&c.packed+c.received<c.target&&(free?<Form action="santé" back={back} values={{...data,operation:'secours-sceller',dose:free.id}}><Btn>Sceller une dose</Btn></Form>:<p>Aucune dose disponible pour ce convoi.</p>)}
   {doses.filter(x=>x.relief===c.id).map(x=><details key={x.id}><summary>Ma dose scellée · {c.cure}</summary><img loading="lazy" src="/art/secours/livraison.webp" alt="Remise des secours au port" style={{width:"100%",borderRadius:12}}/>
    {here===c.world&&doctors.length>0?<Form action="santé" back={back} values={{...data,operation:'secours-livrer',dose:x.id,accord:'oui'}}>
     <Select name="medecin" label="Médecin destinataire de l’annuaire, à rejoindre sur place" items={doctors.map(d=>[d.id,d.name])} required/>
     <Btn>Donner définitivement cette dose</Btn></Form>:<p>Retrouvez un médecin à destination.</p>}
    <Form action="santé" back={back} values={{...data,operation:'secours-retirer',dose:x.id}}><Btn>Retirer ma dose du convoi</Btn></Form>
   </details>)}
   {manage&&<Form action="santé" back={back} values={{...data,operation:'secours-clore'}}><Btn>Clore et libérer les doses en attente</Btn></Form>}
  </article>
 })}
 </Panel>{roll}</>
}
