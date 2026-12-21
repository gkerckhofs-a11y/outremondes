import {board} from '../lib/house-board'
import {pool,type Actor} from '../lib/db'
import {houseMandateLabels} from '../lib/registered-accounts'
import {Area,Btn,Form,Panel,Select,type R} from './shared'
import {palaceRoot} from '../lib/palace-routes'

const date=(v:Date)=>v.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})
const labels:Record<string,string>=houseMandateLabels
export async function HouseBoard({a,home,data}:{a:Actor;home:string;data?:Awaited<ReturnType<typeof board>>}){
 const {manager,person,entries,members,cycle}=data??await board(pool(),a,home)
 const back=palaceRoot+'#registre-maison'
 const values={operation:'registre-interne',maison:home}
 const current=entries.filter(e=>!e.outcome&&e.kind!=='chronique')
 const name=(id:string)=>members.find(m=>m.id===id)?.name||'Ancien membre'
 const card=(e:R)=><article id={'registre-'+e.id} key={e.id} className="record">
   <strong>{e.kind==='mission'?'Mission · '+name(e.assigned):e.kind==='objectif'?'Objectif':'Chronique'}{e.cycle?' · Cycle '+e.cycle:''}</strong>
   <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{e.content}</p>
   <small>{e.writer} · {date(e.created_at)}{e.outcome?' · '+e.outcome+' · '+date(e.closed_at)+' · '+name(e.closed_by):''}</small>
   {!e.outcome&&e.kind!=='chronique'&&(manager||e.assigned===person)&&<div className="actions">
     {['accompli',...(manager?['annulé']:[])].map(acte=><Form key={acte} action="maison-v54" back={back} values={{...values,id:e.id,acte}}>
       <Btn>{acte==='annulé'?'Annuler':e.kind==='mission'?'Mission accomplie':'Objectif atteint'}</Btn></Form>)}
   </div>}
 </article>
 return <Panel title="Registre de la Maison" id="registre-maison">
   <p>Les membres actifs de votre Maison peuvent lire ce registre. Pour les instructions secrètes, utilisez les missives.</p>
   {manager&&<details className="record"><summary>Confier une mission ou écrire au registre</summary>
     {['mission',...(cycle?.trading?['objectif']:[]),'chronique'].map(acte=><Form key={acte} action="maison-v54" back={back} values={{...values,acte,cycle:cycle?.number||0}}>
       {acte==='mission'&&<Select label="Responsable" name="membre" required items={members.map(m=>[m.id,m.name])}/>}
       <Area name="texte" label={acte==='mission'?'Mission':acte==='objectif'?'Objectif du cycle '+cycle?.number:'Entrée du journal'} required max={1200}/>
       <Btn>{acte==='mission'?'Confier la mission':acte==='objectif'?'Fixer cet objectif':'Publier dans le journal'}</Btn>
     </Form>)}
   </details>}
   <h3>Mes missions</h3>
   {current.some(e=>e.assigned===person)?current.filter(e=>e.assigned===person).map(card):<p>Aucune mission personnelle en cours.</p>}
   <details className="record"><summary>Objectifs et autres missions en cours ({current.filter(e=>e.assigned!==person).length})</summary>
     {current.filter(e=>e.assigned!==person).map(card)}
   </details>
   <details className="record"><summary>Journal de la Maison</summary>
     <p>Chroniques et affaires clôturées, de la plus récente à la plus ancienne.</p>
     {entries.filter(e=>e.outcome||e.kind==='chronique').map(card)}
   </details>
   <details className="record"><summary>Organigramme et nouveaux membres ({members.length})</summary>
     {['Direction','Mandataires','Autres membres'].map((group,i)=>{
       const list=members.filter(m=>(m.leader||m.roles.includes('administration-maison')?0:m.roles.some((r:string)=>labels[r])?1:2)===i)
       return list.length?<section key={group}><h3>{group}</h3><ul>{list.map(m=><li key={m.id}><strong>{m.name}</strong> · {[m.leader?'Titulaire de la Maison':'',...m.roles.map((r:string)=>labels[r])].filter(Boolean).join(', ')||'Membre'} · arrivée le {date(m.confirmed_at)}{Date.now()-m.confirmed_at.getTime()<604800000?' · Nouveau':''}</li>)}</ul></section>:null
     })}
   </details>
 </Panel>
}
