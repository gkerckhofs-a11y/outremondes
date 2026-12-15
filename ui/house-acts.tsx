import { randomUUID } from 'node:crypto'
import { houseActDesk } from '../lib/house-acts'
import { budgetFields, budgetSummary, houseActCost, houseActModel, houseActModels, houseActSkills, houseActTitles, type BudgetDraft, type HouseActGroup, type HouseActKind, type HouseActPayload } from '../lib/house-act-rules'
import { councilHref, diplomaticActsPath, houseActsPath, palaceHref } from '../lib/palace-routes'
import { skills } from '../lib/catalogue'
import { pool, type Actor } from '../lib/db'
import { names as resourceNames, materials } from '../lib/economy-rules'
import { Area, Btn, Empty, Form, Input, Panel, Select } from './shared'
type Desk=NonNullable<Awaited<ReturnType<typeof houseActDesk>>>
type Record=Desk['records'][number]
const action='acte-intendance'
const registerPath=(group:HouseActGroup)=>group==='diplomatie'?diplomaticActsPath:houseActsPath
const executionHref=(d:Record)=>d.kind==='construction'?'/jeu/intendance':d.kind==='convoi'?'/jeu/convois':d.kind==='vente'?'/jeu/comptoirs':d.kind==='alliance'?councilHref('diplomatie')+'&dossier='+d.execution_id:palaceHref('intendance')+'#previsions-approuvees'
const modelItems=houseActModels.map(([id,label]):[string,string]=>{const m=houseActModel(id)!;return [id,label+' · '+m.cost.C+' C et '+m.cost.A+' A']})
const names={v:'Vivres',a:'Alliages',n:'Nacre noire'} as const
export function BudgetPlanDetails({plan}:{plan:BudgetDraft}){
 const totals=budgetSummary(plan)
 return <><dl className="personal-facts">{budgetFields.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{plan[key]} C</dd></div>)}</dl><p>Recettes estimées : {totals.recettes} C · Charges estimées : {totals.charges} C · Solde prévisionnel : <strong>{totals.solde} C</strong>.</p></>
}
function DraftFields({desk,kind,payload,rationale}:{desk:Desk;kind:HouseActKind;payload?:HouseActPayload;rationale?:string}){
 const c=payload&&'modèle' in payload?payload:undefined
 const f=payload&&'origine' in payload?payload:undefined
 const budget=payload&&'periode' in payload?payload:undefined
 const sale=payload&&'matière' in payload?payload:undefined
 const treaty=payload&&'maison' in payload?payload:undefined
 const cycle=Number(desk.cycle?.number??0)
 return <>
  {kind==='construction'?<>
    <Select name="fief" label="Fief" items={desk.worlds.map(w=>[w.id,w.name])} value={c?.fief} required/>
    <Select name="modèle" label="Ouvrage et coût" items={modelItems} value={c?.modèle} required/>
    <p>Le financement des ouvrages est contrôlé à la clôture du cycle. L’admissibilité du projet est vérifiée à la signature.</p>
  </>:kind==='budget'?<>
    <Input name="titre" label="Intitulé du budget" max={140} value={budget?.titre} required/>
    <Select name="periode" label="Cycle de prévision" items={[[String(cycle),'Cycle en cours · '+cycle],[String(cycle+1),'Cycle suivant · '+(cycle+1)]]} value={budget?.periode??String(cycle+1)} required/>
    <p>Consignez vos estimations en crédits. Les montants ne sont ni des soldes constatés ni une autorisation de dépense.</p>
    <div className="cols">{budgetFields.map(([key,label])=><label key={key}>{label} (C)<input name={key} type="number" min={0} max={1000000} step={1} required defaultValue={budget?.[key]??'0'}/></label>)}</div>
  </>:kind==='vente'?<>
    <Select name="fief" label="Dépôt publié" items={desk.markets.map(w=>[w.id,w.name])} value={sale?.fief} required/>
    <Select name="matière" label="Matière" items={materials.map(k=>[k,resourceNames[k]])} value={sale?.matière} required/>
    <label>Quantité<input type="number" name="quantité" min={1} max={2147483647} step={1} required defaultValue={sale?.quantité??'1'}/></label>
    <label>Prix du lot entier en crédits<input type="number" name="prix" min={1} max={2147483647} step={1} required defaultValue={sale?.prix??'1'}/></label>
    <p>Le stock ne sera réservé que lors de la publication effective par un mandataire d’intendance possédant Négoce.</p>
  </>:kind==='alliance'?<>
    <Select name="maison" label="Maison partenaire" items={desk.partners.map(p=>[p.id,p.name])} value={treaty?.maison} required/>
    <Input name="titre" label="Titre du traité" max={140} value={treaty?.titre} required/>
    <Area name="texte" label="Clauses du projet de traité" rows={8} max={10000} value={treaty?.texte} required/>
    <p>Seul le texte du traité sera transmis aux deux Maisons après approbation. La justification interne demeure dans ce registre. Les Conseils doivent encore délibérer et désigner leurs signataires.</p>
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
 const back=registerPath(desk.group)
 const revisable=d.own&&d.open&&desk.kinds.includes(d.kind)&&['brouillon','à corriger'].includes(d.state)
 return <details className="record" id={'acte-'+d.id}>
  <summary>{d.label} · {d.state}{!d.open&&['brouillon','transmis','à corriger'].includes(d.state)?' · cycle clos':''}</summary>
  <p>Auteur · {d.author_name}{d.cycle!==null?' · Cycle '+d.cycle:''} · Version {d.revision}</p>
  <p>{houseActCost(d.payload)}</p>{'periode' in d.payload&&<BudgetPlanDetails plan={d.payload}/>} {'maison' in d.payload&&<><h3>Texte proposé</h3><p className="prose">{d.payload.texte}</p><h3>Justification interne</h3></>}<p className="prose">{d.rationale}</p>
  {d.decision_note&&<p>Décision · {d.decision_note}</p>}
  {d.state==='signé'&&<p>{d.kind==='alliance'?'Transmission approuvée par':d.kind==='budget'?'Prévision approuvée par':'Signé par'} {d.signer_name} · {d.motor_state??'inscrit'}{d.motor_reason?' · '+d.motor_reason:''}. <a href={executionHref(d)}>{d.kind==='alliance'?'Consulter la délibération':d.kind==='budget'?'Consulter les prévisions approuvées':'Consulter le registre opérationnel'}</a></p>}
  {revisable&&<>
    <details className="record"><summary>Reprendre la rédaction</summary>
      <Form action={action} back={back} values={{...base,operation:'modifier'}}>
        <DraftFields desk={desk} kind={d.kind} payload={d.payload} rationale={d.rationale}/><Btn>Enregistrer une nouvelle version</Btn>
      </Form>
    </details>
    <Form action={action} back={back} values={{...base,operation:'transmettre'}}><Btn>{desk.group==='diplomatie'?'Transmettre au Conseil':'Transmettre à l’intendance'}</Btn></Form>
  </>}
  {desk.manage&&d.open&&d.state==='transmis'&&<>
    {d.maySign?<Form action={action} back={back} values={{...base,operation:'signer'}}>
      <label className="check"><input type="checkbox" name="confirmer" value="oui" required/> {d.kind==='alliance'?'J’approuve la transmission du texte aux Conseils, sans engager leur vote ni leur signature.':d.kind==='budget'?'J’approuve ces estimations comme document de référence, sans autoriser une dépense.':'Je signe cette version et autorise son inscription au cycle, selon les conditions du moteur économique.'}</label>
      <Btn>{d.kind==='alliance'?'Approuver la transmission du traité':d.kind==='budget'?'Approuver la prévision':'Signer et inscrire l’acte'}</Btn>
    </Form>:<p>Vous pouvez examiner ce dossier ; la publication de l’offre nécessite également Négoce.</p>}
    <details className="record"><summary>Demander une correction ou refuser</summary>
      <Form action={action} back={back} values={{...base,operation:'examiner'}}>
        <Area name="motif" label="Motif de la décision" max={1000} required/><div className="actions"><Btn choice="corriger" quiet>Demander une correction</Btn><Btn choice="refuser" quiet>Refuser le dossier</Btn></div>
      </Form>
    </details>
  </>}
  {d.own&&['brouillon','transmis','à corriger'].includes(d.state)&&<Form action={action} back={back} values={{...base,operation:'retirer'}}><Btn quiet>Retirer mon dossier</Btn></Form>}
 </details>
}
export async function HouseActs({a,group='intendance'}:{a:Actor;group?:HouseActGroup}){
 const desk=await houseActDesk(pool(),a,group)
 if(!desk)return <Panel title="Registre des actes"><Empty>Un personnage actif est nécessaire pour accéder à ce registre. Les actes économiques dépendent aussi de l’ouverture de la campagne.</Empty></Panel>
 const back=registerPath(group)
 const diplomatic=group==='diplomatie'
 const incoming=desk.records.filter(d=>desk.manage&&d.state==='transmis'&&d.open)
 const rest=desk.records.filter(d=>!incoming.some(i=>i.id===d.id))
 return <>
  <Panel title={diplomatic?'Le cabinet des traités':'La plume et le sceau'}><p>{diplomatic?'Dans le secret du cabinet, les spécialistes rédigent des projets de traités. Le titulaire ou un conseiller mandaté peut autoriser leur transmission aux Conseils. Les votes et les signatures restent nécessaires.':'Les spécialistes préparent les projets de la Maison ; le titulaire ou un mandataire d’intendance y appose son sceau. Avant signature, vos propositions ne réservent ni crédits, ni matières, ni créneau de chantier.'}</p>
    <p>{desk.manage?'Vous pouvez examiner les dossiers transmis au titre de votre autorité actuelle.':diplomatic?'Vos projets demeurent privés jusqu’à leur transmission à l’autorité du Conseil.':'Vos dossiers demeurent privés jusqu’à leur transmission aux autorités d’intendance.'}</p>
    {!desk.manage&&!desk.kinds.length&&<p>{diplomatic?'Contrats ou Protocole permettent de préparer un projet de traité.':'La préparation dépend de Gestion, Comptes, Ingénierie, Logistique ou Négoce selon la nature de l’acte.'} Vous pouvez retrouver vos anciens dossiers.</p>}
    {!diplomatic&&!desk.cycle?.trading&&<p>Le cycle ne reçoit plus de nouveaux actes. Les dossiers restent consultables ; les actes non signés ne sont pas reportés automatiquement.</p>}
    {diplomatic&&<a href={councilHref('diplomatie')}>Retour aux traités et délibérations</a>}
  </Panel>
  {desk.manage&&<Panel title="Actes en attente de mon sceau">{incoming.length?incoming.map(d=><DraftRecord key={d.id} d={d} desk={desk}/>):<Empty>{diplomatic?'Aucun projet transmis au Conseil.':'Aucun dossier transmis pour le cycle ouvert.'}</Empty>}</Panel>}
  {(diplomatic||desk.cycle?.trading)&&desk.kinds.length>0&&<Panel title={diplomatic?'Préparer un traité':'Préparer un acte'}>
   {desk.kinds.map(kind=><details className="record" key={kind}><summary>{houseActTitles[kind]}</summary>
    <p>Compétence de préparation · {houseActSkills[kind].map(id=>skills.get(id)?.name??id).join(' ou ')}.</p>
    <Form action={action} back={back} values={{operation:'créer',id:randomUUID(),type:kind,...(!diplomatic?{cycle:desk.cycle!.number}:{})}}>
      <DraftFields desk={desk} kind={kind}/><Btn>Enregistrer le brouillon privé</Btn>
    </Form>
   </details>)}
  </Panel>}
  <Panel title={desk.manage?'Mes dossiers et actes examinés':'Mes dossiers'}>{rest.length?rest.map(d=><DraftRecord key={d.id} d={d} desk={desk}/>):<Empty>Le registre ne contient encore aucun dossier accessible.</Empty>}</Panel>
 </>
}
