import {Relief} from './relief'
import {RemedyArt} from './remedy-art'
import {randomUUID} from 'node:crypto'
import {pool,one,rows,type Actor} from '../lib/db'
import {individualModule} from '../lib/individual-modules'
import {listPossessions} from '../lib/possessions'
import {civilPresence} from '../lib/civil-travel'
import {comptoirPath} from '../lib/comptoirs-rules'
import {bag,offers,formulas} from '../lib/officine'
import {surveyList,grades,climates,suggestion} from '../lib/college-surveys'
import {council} from '../lib/college-actions'
import {Area,Btn,Form,Input,Panel,Select} from './shared'
const back='/jeu/sante',office='/regie/ateliers'

export async function CollegeDesk({a}:{a:Actor}){
 const db=pool(),p=await one(db,'SELECT id,profession FROM pro_players WHERE account=$1',[a.id])
 if(!p)return null
 const doses=await bag(db,p.id),active=await individualModule(db,'santé')
 const doctor=p.profession==='MEDECIN'&&active
 const items=doctor?await listPossessions(db,p.id):[]
 const location=doctor?await civilPresence(db,p.id):null
 const worlds=doctor?(await surveyList(db)).filter(w=>!w.current):[]
 const place=worlds.find(w=>w.id===location?.world)
 const d=doctor?await council(db,doctor.cycle):null
 const vote=doctor?await one(db,'SELECT candidate FROM college_votes WHERE cycle=$1 AND voter=$2',[doctor.cycle,p.id]):null
 const reports=doctor?await rows(db,'SELECT r.state,r.rewarded,f.name FROM college_reports r JOIN fiefs f ON f.id=r.world WHERE r.doctor=$1 ORDER BY r.created_at DESC',[p.id]):[]
 return <>
  <Panel title="Ma réserve de remèdes">
    <p>Un médecin doit prescrire votre dose avant que vous puissiez confirmer le soin. Vous restez libre de vous retirer.</p>
    <a href={comptoirPath+'?boutique=grand-grimoire'}>Acheter au Grand Grimoire</a>
    {!doses.length&&<p>Réserve vide.</p>}
    {doses.map(x=><p key={x.id}><RemedyArt name={x.cure}/>{x.cure} · {x.donated?'Don humanitaire':x.source_item?'Préparé en officine':'Acheté pour '+x.paid+' C'} · {x.held?'Réservé':'Disponible'}</p>)}
  </Panel>
  {active&&<Relief actor={a} cycle={active.cycle} person={p.id} doses={doses} manage={d?.leader?.id===p.id}/>}
  {doctor&&d&&<Panel title="Collège impérial de médecine">
   <details><summary>Mon officine</summary>
    <p>Une préparation consomme une unité de l’ingrédient indiqué. Les doses sont conservées dans votre réserve.</p>
    {formulas.map(c=>{
      const supply=items.filter(i=>i.model===c.model&&i.canTransfer)
      return <details key={c.cure} className="record"><summary>{c.cure} · {supply.reduce((s,i)=>s+i.available,0)} unité(s) de {c.material}</summary>
       <p>{c.label} · {c.material}</p>
       {supply.map(i=><Form key={i.id} action="santé" back={back} values={{operation:'college-preparer',id:randomUUID(),objet:i.id,remede:c.cure}}><Btn>Préparer une dose avec ce lot de {i.available}</Btn></Form>)}
      </details>
    })}
   </details>
   <details><summary>Missions d’expertise · {worlds.length} mondes à étudier</summary>
    <p>Rendez-vous sur place. La première expertise retenue sur un monde découvert avec charte rapporte 3 points d’Aura. La Régie relit les observations avant publication.</p>
    {place&&<Form action="santé" back={back} values={{operation:'college-rapport',monde:place.id,id:randomUUID()}}>
     <h3>{place.name}</h3><Select name="milieu" label="Milieu observé" items={climates} value={suggestion(place.biome)} required/>
     <Select name="indice" label="Indice proposé" items={grades.map((g,i)=>[String(i+1),g])} required/>
     <Area name="observations" label="Observations de terrain" required/><Btn>Soumettre à la Régie</Btn>
    </Form>}
    {reports.map((r,i)=><p key={i}>{r.name} · {r.state}{r.rewarded?' · +3 Aura':''}</p>)}
    <ul>{worlds.map(w=><li key={w.id}><a href={'/atlas/'+w.id}>{w.name}</a></li>)}</ul>
   </details>
   <details><summary>Serment et élection · cycle {doctor.cycle}</summary>
    <p>Chaque médecin assermenté dispose d’une voix modifiable avant confirmation. La majorité absolue des membres actifs est requise. La Régie confirme le Premier Médecin pour le cycle.</p>
    <p>{d.peers.length} membre(s) · {d.leader?'Premier Médecin · '+d.leader.name:d.chair?'Siège vacant':'Scrutin ouvert'}</p>
    {!d.peers.some(x=>x.id===p.id)?<Form action="santé" back={back} values={{operation:'college-serment',cycle:doctor.cycle}}>
     <p>Au seuil de mon cabinet, je laisserai les querelles des Maisons. Je garderai le secret des confidences et partagerai le savoir qui peut sauver un monde.</p><Btn>Prêter serment et rejoindre le Collège</Btn></Form>
    :!d.chair&&<Form action="santé" back={back} values={{operation:'college-voter',cycle:doctor.cycle}}>
     <Select name="candidat" label="Mon choix" value={vote?.candidate} items={d.peers.map(x=>[x.id,x.name])} required/><Btn>Enregistrer mon vote</Btn></Form>}
   </details>
  </Panel>}
 </>
}

export async function CollegeOffice(){
 const db=pool(),stock=await offers(db),active=await individualModule(db,'santé')
 const reports=await rows(db,`SELECT r.*,p.name doctor_name,f.name FROM college_reports r JOIN people person ON person.id=r.doctor LEFT JOIN pro_players p ON p.id=person.id JOIN fiefs f ON f.id=r.world WHERE r.state='déposé'`)
 const d=active?await council(db,active.cycle):null
 return <>
 {active&&<Relief cycle={active.cycle} manage/>}
 <details><summary>Le Grand Grimoire · approvisionnement en remèdes</summary>
  <p>Pour suspendre une vente, fixez le stock à zéro. Le tarif suggéré est modifiable.</p>
  {formulas.map(c=>{
   const row=stock.find(x=>x.cure===c.cure)
   return <details key={c.cure}><summary>{c.cure} · {row?.stock??0} en stock</summary><RemedyArt name={c.cure}/><Form action="santé" back={office} values={{operation:'stock-remede',remede:c.cure,version:row?.revision??0}}>
    <Input name="prix" label="Crédits par dose" type="number" value={String(row?.price??(c.category==='Rare'?8:4))} required/>
    <Input name="stock" label="Stock total disponible" type="number" value={String(row?.stock??0)} required/><Btn>Actualiser la vente</Btn>
   </Form></details>
  })}
 </details>
 <details><summary>Expertises à relire · {reports.length}</summary>
 {reports.map(r=><article key={r.id}><h3>{r.name} · {r.doctor_name}</h3><p>{r.climate} · {grades[r.grade-1]}</p><p>{r.notes}</p>
  <Form action="santé" back={office} values={{operation:'college-approuver',id:r.id}}><Btn>Valider et publier l’expertise</Btn></Form>
  <Form action="santé" back={office} values={{operation:'college-classer',id:r.id}}><Btn quiet>Classer sans suite</Btn></Form>
 </article>)}</details>
 {active&&d&&<details><summary>Premier Médecin · cycle {active.cycle}</summary>
  {d.chair?<p>{d.leader?.name??'Siège vacant'}</p>:d.elected?<Form action="santé" back={office} values={{operation:'college-confirmer',cycle:active.cycle,candidat:d.elected.id}}><Btn>Confirmer l’élection de {d.elected.name}</Btn></Form>:<p>Aucune majorité absolue.</p>}
 </details>}
 </>
}
