import { randomUUID } from 'node:crypto'
import { houseActDesk } from '../lib/house-acts'
import { houseActCost, houseActModel, houseActModels, houseActSkills, type HouseActKind, type HouseActPayload } from '../lib/house-act-rules'
import { houseActsPath } from '../lib/palace-routes'
import { skills } from '../lib/catalogue'
import { pool, type Actor } from '../lib/db'
import { Area, Btn, Empty, Form, Panel, Select } from './shared'
type Desk=NonNullable<Awaited<ReturnType<typeof houseActDesk>>>
type Record=Desk['records'][number]
const action='acte-intendance'
const modelItems=houseActModels.map(([id,label]):[string,string]=>{const m=houseActModel(id)!;return [id,label+' · '+m.cost.C+' C et '+m.cost.A+' A']})
const names={v:'Vivres',a:'Alliages',n:'Nacre noire'} as const
function DraftFields({desk,kind,payload,rationale}:{desk:Desk;kind:HouseActKind;payload?:HouseActPayload;rationale?:string}){
 const c=payload&&'modèle' in payload?payload:undefined
 const f=payload&&'origine' in payload?payload:undefined
 return <>
  {kind==='construction'?<>
    <Select name="fief" label="Fief" items={desk.worlds.map(w=>[w.id,w.name])} value={c?.fief} required/>
    <Select name="modèle" label="Ouvrage et coût" items={modelItems} value={c?.modèle} required/>
    <p>Le financement des ouvrages est contrôlé à la clôture du cycle. L’admissibilité du projet est vérifiée à la signature.</p>
  </>:<>
    <Select name="origine" label="Dépôt de départ" items={desk.depots.filter(w=>w.source).map(w=>[w.id,w.name+' · '+w.system_name])} value={f?.origine} required/>
    <Select name="destination" label="Dépôt d’arrivée (même système)" items={desk.depots.map(w=>[w.id,w.name+' · '+w.system_name])} value={f?.destination} required/>
    <div className="cols">{(['v','a','n'] as const).map(k=><label key={k}>{names[k]}<input name={k} type="number" min={0} max={8} step={1} required defaultValue={f?.[k]??'0'}/></label>)}</div>
    <p>Huit unités au total au maximum. Un crédit sera réservé à la signature si le trajet et les stocks le permettent.</p>
  </>}
  <Area name="motif" label="Objet du projet et justification" max={1600} value={rationale} required/>
 </>
}
function DraftRecord({d,desk}:{d:Record;desk:Desk}){
 const base={id:d.id,version:d.revision}
 const revisable=d.own&&d.open&&desk.kinds.includes(d.kind)&&['brouillon','à corriger'].includes(d.state)
 return <details className="record" id={'acte-'+d.id}>
  <summary>{d.label} · {d.state}{!d.open&&['brouillon','transmis','à corriger'].includes(d.state)?' · cycle clos':''}</summary>
  <p>Auteur · {d.author_name} · Cycle {d.cycle} · Version {d.revision}</p>
  <p>{houseActCost(d.payload)}</p><p className="prose">{d.rationale}</p>
  {d.decision_note&&<p>Décision · {d.decision_note}</p>}
  {d.state==='signé'&&<p>Signé par {d.signer_name} · Suivi de l’ordre : {d.motor_state??'inscrit'}{d.motor_reason?' · '+d.motor_reason:''}. <a href={d.kind==='construction'?'/jeu/intendance':'/jeu/convois'}>Consulter le registre opérationnel</a></p>}
  {revisable&&<>
    <details className="record"><summary>Reprendre la rédaction</summary>
      <Form action={action} back={houseActsPath} values={{...base,operation:'modifier'}}>
        <DraftFields desk={desk} kind={d.kind} payload={d.payload} rationale={d.rationale}/><Btn>Enregistrer une nouvelle version</Btn>
      </Form>
    </details>
    <Form action={action} back={houseActsPath} values={{...base,operation:'transmettre'}}><Btn>Transmettre à l’intendance</Btn></Form>
  </>}
  {desk.manage&&d.open&&d.state==='transmis'&&<>
    <Form action={action} back={houseActsPath} values={{...base,operation:'signer'}}>
      <label className="check"><input type="checkbox" name="confirmer" value="oui" required/> Je signe cette version et autorise son inscription au cycle, selon les conditions du moteur économique.</label>
      <Btn>Signer et inscrire l’acte</Btn>
    </Form>
    <details className="record"><summary>Demander une correction ou refuser</summary>
      <Form action={action} back={houseActsPath} values={{...base,operation:'examiner'}}>
        <Area name="motif" label="Motif de la décision" max={1000} required/><div className="actions"><Btn choice="corriger" quiet>Demander une correction</Btn><Btn choice="refuser" quiet>Refuser le dossier</Btn></div>
      </Form>
    </details>
  </>}
  {d.own&&['brouillon','transmis','à corriger'].includes(d.state)&&<Form action={action} back={houseActsPath} values={{...base,operation:'retirer'}}><Btn quiet>Retirer mon dossier</Btn></Form>}
 </details>
}
export async function HouseActs({a}:{a:Actor}){
 const desk=await houseActDesk(pool(),a)
 if(!desk)return <Panel title="Registre des actes"><Empty>Le registre attend l’ouverture des actes économiques et un personnage actif.</Empty></Panel>
 const incoming=desk.records.filter(d=>desk.manage&&d.state==='transmis'&&d.open)
 const rest=desk.records.filter(d=>!incoming.some(i=>i.id===d.id))
 return <>
  <Panel title="La plume et le sceau"><p>Les spécialistes préparent les projets de la Maison ; le titulaire ou un mandataire d’intendance y appose son sceau. Avant signature, vos propositions ne réservent ni crédits, ni matières, ni créneau de chantier.</p>
    <p>{desk.manage?'Vous pouvez examiner et signer les dossiers transmis au titre de votre autorité actuelle.':'Vos dossiers demeurent privés jusqu’à leur transmission aux autorités d’intendance.'}</p>
    {!desk.manage&&!desk.kinds.length&&<p>La préparation d’un ouvrage requiert Gestion ou Ingénierie ; celle d’un convoi, Logistique. Vous pouvez retrouver vos anciens dossiers sans acquérir de droit sur les comptes.</p>}
    {!desk.cycle?.trading&&<p>Le cycle ne reçoit plus de nouveaux actes. Les dossiers restent consultables ; les actes non signés ne sont pas reportés automatiquement.</p>}
  </Panel>
  {desk.manage&&<Panel title="Actes en attente de mon sceau">{incoming.length?incoming.map(d=><DraftRecord key={d.id} d={d} desk={desk}/>):<Empty>Aucun dossier transmis pour le cycle ouvert.</Empty>}</Panel>}
  {desk.cycle?.trading&&desk.kinds.length>0&&<Panel title="Préparer un acte">
   {desk.kinds.map(kind=><details className="record" key={kind}><summary>{kind==='construction'?'Préparer un ouvrage':'Préparer un convoi'}</summary>
    <p>Compétence de préparation · {houseActSkills[kind].map(id=>skills.get(id)?.name??id).join(' ou ')}.</p>
    <Form action={action} back={houseActsPath} values={{operation:'créer',id:randomUUID(),type:kind,cycle:desk.cycle!.number}}>
      <DraftFields desk={desk} kind={kind}/><Btn>Enregistrer le brouillon privé</Btn>
    </Form>
   </details>)}
  </Panel>}
  <Panel title={desk.manage?'Mes dossiers et actes examinés':'Mes dossiers'}>{rest.length?rest.map(d=><DraftRecord key={d.id} d={d} desk={desk}/>):<Empty>Le registre ne contient encore aucun dossier accessible.</Empty>}</Panel>
 </>
}
