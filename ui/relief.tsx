import {randomUUID} from 'node:crypto'
import {pool,rows} from '../lib/db'
import {surveyList} from '../lib/college-surveys'
import {formulas} from '../lib/officine'
import {reliefList} from '../lib/relief'
import {civilPresence} from '../lib/civil-travel'
import {Btn,Form,Input,Panel,Select,type R} from './shared'
import {RemedyArt} from './remedy-art'

export async function Relief({cycle,person,doses=[],manage=false}:{cycle:number;person?:string;doses?:R[];manage?:boolean}){
 const db=pool(),calls=await reliefList(db,cycle)
 const back=person?'/jeu/sante':'/regie/ateliers'
 const worlds=manage?await surveyList(db):[]
 const here=person&&calls.length?(await civilPresence(db,person)).world:null
 const doctors=here?await rows(db,"SELECT id,name FROM pro_players WHERE account IS NOT NULL AND profession='MEDECIN' AND id<>$1 ORDER BY name",[person]):[]
 if(!calls.length&&!manage)return null
 return <Panel title="Convois humanitaires">
 {manage&&<details><summary>Lancer un appel du Collège</summary>
 <Form action="santé" back={back} values={{operation:'secours-ouvrir',cycle,id:randomUUID()}}>
 <Select name="monde" label="Destination" items={worlds.map(w=>[w.id,w.name])} required/>
 <Select name="remede" label="Remède" items={formulas.map(c=>c.cure)} required/>
 <Input name="quantite" label="Doses demandées (1 à 100)" type="number" required/><Btn>Ouvrir pour ce cycle</Btn></Form></details>}
 {person&&<p>Scellez une dose de votre réserve puis rejoignez la destination par les voies habituelles. L’appel ne vaut pas sauf-conduit. Sur place, remettez votre don à un médecin. Une dose non livrée redevient disponible au retrait ou à la fin de l’appel.</p>}
 {calls.map(c=>{
  const data={cycle,id:c.id}
  const free=doses.find(x=>x.cure===c.cure&&!x.held&&!x.donated)
  return <article key={c.id}>
   <h3>{c.name} · {c.cure}</h3>
   <RemedyArt name={c.cure}/><p>{c.received} / {c.target} doses livrées · {c.packed} scellées · {c.target-c.packed-c.received} recherchées</p>
   {person&&c.packed+c.received<c.target&&(free?<Form action="santé" back={back} values={{...data,operation:'secours-sceller',dose:free.id}}><Btn>Sceller une dose</Btn></Form>:<p>Aucune dose disponible pour ce convoi.</p>)}
   {doses.filter(x=>x.relief===c.id).map(x=><details key={x.id}><summary>Ma dose scellée · {c.cure}</summary>
    {here===c.world&&doctors.length>0?<Form action="santé" back={back} values={{...data,operation:'secours-livrer',dose:x.id,accord:'oui'}}>
     <Select name="medecin" label="Médecin destinataire de l’annuaire, à rejoindre sur place" items={doctors.map(d=>[d.id,d.name])} required/>
     <Btn>Donner définitivement cette dose</Btn></Form>:<p>Retrouvez un médecin à destination.</p>}
    <Form action="santé" back={back} values={{...data,operation:'secours-retirer',dose:x.id}}><Btn>Retirer ma dose du convoi</Btn></Form>
   </details>)}
   {manage&&<Form action="santé" back={back} values={{...data,operation:'secours-clore'}}><Btn>Clore et libérer les doses en attente</Btn></Form>}
  </article>
 })}
 </Panel>
}
