import {Btn,Form,Select,type R} from './shared'
import type {Representative} from '../lib/representation'

export function CommandAppointment({officers,right,cycle,group,back,orbital=false,candidate}:{
  officers:Representative[];right:R;cycle:number;group:string;back:string;orbital?:boolean;candidate?:string
}){
  const title=orbital?'Amiral':'Général'
  const selected=candidate&&officers.find(p=>p.person===candidate)
  const current=(id:string)=>officers.find(p=>p.account===id)?.name||(id?'Membre indisponible':'Charge vacante')
  const choices=officers.map(p=>[p.account,p.name] as [string,string])
  const promote=selected&&selected.account===right.deputy
  const changed=selected&&selected.account!==right.officer
  const stale=[right.officer,right.deputy].some(id=>id&&!officers.some(p=>p.account===id))
  return <Form action="guerre" back={back} values={{operation:'officiers',cycle,groupe:group,version:right.revision}}>
    <p>Cycle {cycle} · {title} en poste · {current(right.officer)}<br/>Suppléant · {current(right.deputy)}</p>
    {candidate&&!selected&&<p role="alert">Ce membre n’est plus éligible. Vérifiez la Maison et la compétence Commandement.</p>}
    {selected&&<p>{selected.name} {changed?'est proposé pour le commandement':'occupe déjà ce poste'}.{promote?' Sa nomination libérera la suppléance.':''}</p>}
    {!choices.length&&<p>Aucun membre actif ne possède Commandement.</p>}
    <Select name="officier" label={title} value={selected?selected.account:right.officer||''} empty="Charge vacante" items={choices}/>
    <Select name="suppleant" label="Suppléant" value={promote?'':right.deputy||''} empty="Charge vacante" items={choices}/>
    {(stale||changed&&right.officer)&&<label><input type="checkbox" required/> Je confirme le remplacement ou le retrait des officiers concernés.</label>}
    <Btn>{orbital?'Nommer le commandement':'Enregistrer les charges'}</Btn>
  </Form>
}
