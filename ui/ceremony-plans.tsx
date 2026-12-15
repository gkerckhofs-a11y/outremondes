import { randomUUID } from 'node:crypto'
import { ceremonyEventDesk, approvedCeremonies } from '../lib/ceremony-plans'
import type { GuestActor, EventView } from '../lib/encounter-access'
import { eventUrl } from '../lib/encounter-formats'
import { ceremonialsPath } from '../lib/ceremonial-rules'
import { pool } from '../lib/db'
import { Area, Btn, Empty, Form, LinkBtn, Panel, Select } from './shared'
type Sheet=Awaited<ReturnType<typeof approvedCeremonies>>[number]
export function CeremonySheet({sheet}:{sheet:Sheet}){
 return <div className="record">
  <h4>Feuille de cérémonie validée</h4>
  <p className="meta">Préparée par {sheet.preparer}</p>
  <strong>Ordre de passage retenu</strong>
  <p style={{whiteSpace:'pre-wrap'}}>{sheet.order}</p>
  <strong>Déroulé et paroles de la cérémonie</strong>
  <p style={{whiteSpace:'pre-wrap'}}>{sheet.deroule}</p>
 </div>
}
export async function CeremonyEventPanel({a,v}:{a:GuestActor;v:EventView}){
 const desk=await ceremonyEventDesk(pool(),a,v)
 if(!desk||!v.host&&!desk.plans.length)return null
 const back=eventUrl(v.e.event,'programme'),values={rencontre:v.e.event}
 return <Panel title="Préparation des cérémonies" id="ceremonials">
  <p>Un spécialiste de Protocole ou Cérémonial prépare la feuille d’une séquence. L’hôte choisit l’ordre de passage et décide de sa diffusion. La validation ne crée aucun titre, mariage, serment, vote, acte religieux ou récompense.</p>
  <div className="actions"><LinkBtn href={ceremonialsPath} quiet>Registre des cérémonials et règles d’étiquette</LinkBtn></div>
  {desk.canRequest&&<details className="record"><summary>Confier une préparation</summary>
   {desk.candidates.length&&desk.slots.length?<Form action="cérémonial" back={back} values={{...values,id:randomUUID(),operation:'commander',evenement_version:v.e.revision}}>
    <Select name="sequence" label="Séquence concernée" items={desk.slots.map(s=>[s.id,s.label])} required/>
    <Select name="destinataire" label="Spécialiste confirmé" items={desk.candidates.map(p=>[p.id,p.name])} required/>
    <Area name="motif" label="Demande de l’hôte (confidentielle)" max={1600} required/>
    <Btn>Confier la préparation</Btn>
   </Form>:<Empty>Choisissez une séquence libre et invitez un personnage compétent qui a confirmé sa venue. Vous pouvez également vous confier la préparation si vous êtes habilité.</Empty>}
  </details>}
  {desk.qualities.length>0&&<details className="record"><summary>Qualités reconnues des invités</summary>
   <p>Repères tirés des registres, et non ordre impératif. Le préparateur ne voit que les invités ayant accepté de figurer dans l’annuaire de la rencontre et les informations le concernant.</p>
   <ul>{desk.qualities.map((q,i)=><li key={i}>{q.name} · {q.house_name}{q.titled?' · titulaire de Maison':''}{q.represents?' · siège de représentation':''}</li>)}</ul>
  </details>}
  {!desk.plans.length&&<Empty>Aucun dossier de préparation.</Empty>}
  {desk.plans.map(r=><details className="record" key={r.id} id={'ceremonial-'+r.id}>
   <summary>{r.slot} · {r.state}</summary>
   <p>Spécialiste : {r.preparer} · version {r.revision}</p>
   <p><strong>Demande de l’hôte</strong></p><p style={{whiteSpace:'pre-wrap'}}>{r.request}</p>
   {r.stale&&<p className="notice">La séquence ou les conditions de la rencontre ont changé. Une nouvelle validation sera nécessaire.</p>}
   {r.note&&<p><strong>Correction demandée :</strong> {r.note}</p>}
   {r.mayPrepare?<Form action="cérémonial" back={back} values={{...values,id:r.id,version:r.revision,operation:'préparer'}}>
     <Area name="deroule" label="Déroulé, paroles et rôles proposés" max={4000} value={r.payload?.deroule} rows={5} required/>
     <Area name="ordreA" label="Ordre de passage A" max={2400} value={r.payload?.ordreA} required/>
     <Area name="ordreB" label="Ordre de passage B (alternative facultative)" max={2400} value={r.payload?.ordreB}/>
     <Area name="carton" label="Projet de carton d’invitation (réservé à la préparation)" max={2500} value={r.payload?.carton}/>
     <Btn>Enregistrer le brouillon privé</Btn>
    </Form>:r.payload&&r.payload.deroule?<div>
     <p><strong>Déroulé</strong></p><p style={{whiteSpace:'pre-wrap'}}>{r.payload.deroule}</p>
     <p><strong>Ordre de passage A</strong></p><p style={{whiteSpace:'pre-wrap'}}>{r.payload.ordreA}</p>
     {r.payload.ordreB&&<><p><strong>Ordre de passage B</strong></p><p style={{whiteSpace:'pre-wrap'}}>{r.payload.ordreB}</p></>}
     {r.payload.carton&&<><p><strong>Projet de carton</strong></p><p style={{whiteSpace:'pre-wrap'}}>{r.payload.carton}</p></>}
    </div>:<p>Le brouillon reste privé tant que le préparateur ne l’a pas transmis.</p>}
   {r.mayTransmit&&<Form action="cérémonial" back={back} values={{...values,id:r.id,version:r.revision,operation:'transmettre'}}><Btn>Transmettre à l’hôte</Btn></Form>}
   {r.mayReview&&<>
    {!r.stale&&<Form action="cérémonial" back={back} values={{...values,id:r.id,version:r.revision,operation:'valider'}}>
     <Select name="choix" label="Ordre de passage retenu" items={r.payload?.ordreB?[['A','Ordre A'],['B','Ordre B']]:[['A','Ordre A']]} required/>
     <label><input type="checkbox" name="diffuser" value="oui"/> Diffuser uniquement le déroulé et l’ordre choisi aux invités confirmés, et sur leur carnet imprimable.</label>
     <label><input type="checkbox" name="confirmer" value="oui" required/> Je confirme cette feuille de cérémonie, sans modifier le programme ni les actes officiels.</label>
     <Btn>Valider la feuille de cérémonie</Btn>
    </Form>}
    <Form action="cérémonial" back={back} values={{...values,id:r.id,version:r.revision,operation:'corriger'}}>
     <Area name="motif" label="Corrections demandées" required max={1600}/><Btn quiet>Demander une correction</Btn>
    </Form>
   </>}
   {r.state==='validé'&&<p>Ordre {r.chosen} retenu · {r.shared?'diffusion aux invités confirmés':'réservé à l’hôte et au préparateur'}. {r.stale?'Feuille à reprendre avant diffusion.':'La feuille validée figure auprès de la séquence.'}</p>}
   {r.mayWithdraw&&<Form action="cérémonial" back={back} values={{...values,id:r.id,version:r.revision,operation:'retirer'}}><Btn quiet>Retirer le dossier</Btn></Form>}
  </details>)}
  <p>Les horaires, cartons, invitations, places et délégations restent gérés par les outils habituels de la rencontre. Les rites et scènes restent soumis aux consentements et autorités prévus.</p>
 </Panel>
}
