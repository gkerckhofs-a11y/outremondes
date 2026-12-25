import {reportHref} from '../lib/content-safety'
import {localMandates} from '../lib/house-mandates'
import {board} from '../lib/house-board'
import {pool,type Actor} from '../lib/db'
import {HouseOrganigram} from './house-organigram'
import {Area,Btn,Form,Panel,Select,type R} from './shared'
import {palaceRoot} from '../lib/palace-routes'

const date=(v:Date)=>v.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})
export async function HouseBoard({a,home,data}:{a:Actor;home:string;data?:Awaited<ReturnType<typeof board>>}){
 const {manager,person,entries,members,cycle}=data??await board(pool(),a,home)
 const back=palaceRoot+'#registre-maison'
 const values={operation:'registre-interne',maison:home}
 const rootEntries=entries.filter(e=>e.kind!=='contribution')
 const current=rootEntries.filter(e=>!e.outcome&&e.kind!=='chronique')
 const me=members.find(m=>m.id===person)
 const domainName=(domain:string)=>({general:'Vie de la Maison (dont projets militaires)',recruter:'Recrutement',héraut:'Lignages et noblesse',conseiller:'Conseil et diplomatie',hommage:'Hommages',intendance:'Intendance'} as Record<string,string>)[domain]||domain
 const mayCoordinate=(e:R)=>e.kind==='proposition'&&(manager||Boolean(me?.active&&me.effective.includes(e.domain)))
 const contributions=(e:R)=>entries.filter(c=>c.parent===e.id).sort((a,b)=>a.created_at.getTime()-b.created_at.getTime())
 const activeMembers=members.filter(m=>m.active!==false)
 const name=(id:string)=>members.find(m=>m.id===id)?.name||'Ancien membre'
 const protection=(e:R)=><details><summary>Signalement et protection</summary><a href={reportHref('/jeu/ma-maison#registre-'+e.id)}>Signaler ce contenu</a>{e.author!==person&&['proposition','contribution','chronique'].includes(e.kind)&&!e.masked&&<Form action="social" back={back} values={{operation:'bloquer-registre',id:e.id}}><Btn quiet>Bloquer cet auteur</Btn></Form>}</details>
 const card=(e:R)=><article id={'registre-'+e.id} key={e.id} className="record">
   <strong>{e.kind==='mission'?(e.duty?'Fonction de service · ':'Mission · ')+name(e.assigned):e.kind==='objectif'?'Objectif':e.kind==='proposition'?'Proposition · '+domainName(e.domain):'Chronique'}{e.cycle?' · Cycle '+e.cycle:''}</strong>
   {e.kind==='proposition'&&<p><strong>{e.outcome?'Clôturée':e.assigned?(activeMembers.some(m=>m.id===e.assigned)?'En cours':'À réattribuer'):'Proposée'}</strong>{e.assigned?' · Responsable : '+name(e.assigned):''}</p>}
   <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{e.masked?'Contenu masqué.':e.content}</p>{protection(e)}
   <small>{e.writer} · {date(e.created_at)}{e.outcome?' · '+e.outcome+' · '+date(e.closed_at)+' · '+name(e.closed_by):''}</small>
   {!e.outcome&&['mission','objectif'].includes(e.kind)&&(manager||e.assigned===person&&members.some(m=>m.id===person&&m.active!==false))&&<div className="actions">
     {['accompli',...(manager?['annulé']:[])].map(acte=><Form key={acte} action="maison-v54" back={back} values={{...values,id:e.id,acte}}>
       <Btn>{e.duty?(acte==='annulé'?'Retirer la fonction':'Terminer la fonction'):acte==='annulé'?'Annuler':e.kind==='mission'?'Mission accomplie':'Objectif atteint'}</Btn></Form>)}
   </div>}
   {['proposition','objectif','mission'].includes(e.kind)&&!e.duty&&<details className="record" open={e.kind==='proposition'}>
     <summary>Contributions ({contributions(e).length})</summary>
     {contributions(e).map(c=><div key={c.id} id={'registre-'+c.id}><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{c.masked?'Contenu masqué.':c.content}</p><small>{c.writer} · {date(c.created_at)}</small>{protection(c)}</div>)}
     {!e.outcome&&<Form action="maison-v54" back={back} values={{...values,id:e.id,acte:'contribution'}}><Area name="texte" label="Votre contribution ou offre d’aide" required max={1200}/><Btn>Contribuer</Btn></Form>}
   </details>}
   {!e.outcome&&mayCoordinate(e)&&<details className="record"><summary>Coordonner cette proposition</summary>
     <Form action="maison-v54" back={back} values={{...values,id:e.id,acte:'coordination',precedente:e.assigned||''}}>
       <Select label="Responsable" name="membre" required items={activeMembers.map(m=>[m.id,m.name])}/>
       <Btn>{e.assigned?'Réattribuer':'Confier la coordination'}</Btn>
     </Form>
     <Form action="maison-v54" back={back} values={{...values,id:e.id,acte:'clore-proposition'}}>
       <Area name="texte" label="Conclusion ou décision" required max={1189}/><Btn>Clôturer la proposition</Btn>
     </Form>
   </details>}
   {manager&&e.kind==='proposition'&&e.outcome&&<Form action="maison-v54" back={back} values={{...values,id:e.id,acte:'rouvrir-proposition'}}><Area name="texte" label="Motif de réouverture" required max={1186}/><Btn>Rouvrir la proposition</Btn></Form>}
 </article>
 return <Panel title="Registre de la Maison" id="registre-maison">
   <p>Chaque membre peut proposer une initiative et contribuer. Le responsable coordonne sans acquérir de droit supplémentaire : les actes officiels restent dans les espaces habituels. Pour les instructions secrètes, utilisez les missives.</p>
   <details className="record"><summary>Proposer une initiative</summary>
     <Form action="maison-v54" back={back} values={{...values,acte:'proposition'}}>
       <Select label="Domaine" name="domaine" required items={([['general','Vie de la Maison'],...localMandates.map(role=>[role,domainName(role)] as [string,string])])}/>
       <Area name="texte" label="Votre proposition" required max={1200}/><Btn>Publier la proposition</Btn>
     </Form>
   </details>
   {current.some(e=>e.kind==='proposition')&&<><h3>Propositions de la Maison</h3>{current.filter(e=>e.kind==='proposition').map(card)}</>}
   {manager&&<details className="record"><summary>Confier une mission ou écrire au registre</summary>
     {['mission',...(cycle?.trading?['objectif']:[]),'chronique'].map(acte=><Form key={acte} action="maison-v54" back={back} values={{...values,acte,cycle:cycle?.number||0}}>
       {acte==='mission'&&<Select label="Responsable" name="membre" required items={members.filter(m=>m.active!==false).map(m=>[m.id,m.name])}/>}
       <Area name="texte" label={acte==='mission'?'Mission':acte==='objectif'?'Objectif du cycle '+cycle?.number:'Entrée du journal'} required max={1200}/>
       <Btn>{acte==='mission'?'Confier la mission':acte==='objectif'?'Fixer cet objectif':'Publier dans le journal'}</Btn>
     </Form>)}
   </details>}
   <h3>Mes missions</h3>
   {current.some(e=>e.kind==='mission'&&e.assigned===person)?current.filter(e=>e.kind==='mission'&&e.assigned===person).map(card):<p>Aucune mission personnelle en cours.</p>}
   <details className="record"><summary>Objectifs et autres missions en cours ({current.filter(e=>e.kind!=='proposition'&&e.assigned!==person).length})</summary>
     {current.filter(e=>e.kind!=='proposition'&&e.assigned!==person).map(card)}
   </details>
   <details className="record"><summary>Journal de la Maison</summary>
     <p>Chroniques et affaires clôturées, de la plus récente à la plus ancienne.</p>
     {rootEntries.filter(e=>e.outcome||e.kind==='chronique').map(card)}
   </details>
   <HouseOrganigram members={members}/>
 </Panel>
}
