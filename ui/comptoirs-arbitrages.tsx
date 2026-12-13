import {randomUUID} from 'node:crypto'
import {notFound} from 'next/navigation'
import {pool,allowed,type Actor} from '../lib/db'
import {businessOpen} from '../lib/comptoirs-business'
import {disputeDesk} from '../lib/comptoirs-arbitrages'
import {businessPath} from '../lib/comptoirs-business-rules'
import {Area,Btn,Empty,Form,Input,Panel,Page,Select,type Search} from './shared'
import type {ReactNode} from 'react'
const types:[string,string][]=[['contrat','Contrat personnel'],['contrat-collectif','Contrat de compagnie'],['pret','Prêt personnel'],['pret-collectif','Prêt de compagnie'],['concession','Concession']]
const office='/regie/comptoirs-litiges'
function Action({op,staff=false,extra={},children,label}:{op:string;staff?:boolean;extra?:Record<string,string|number>;children?:ReactNode;label:string}){
 return <Form action="comptoirs-litiges" back={staff?office:businessPath+'?vue=litiges'} values={{operation:op,reference:randomUUID(),...extra}}>{children}<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label><Btn>{label}</Btn></Form>
}
export function DisputeLink({type,id}:{type:string;id:string}){
 return <p><a href={businessPath+'?vue=litiges&type='+type+'&dossier='+id}>Saisir la Régie pour ce dossier</a></p>
}
export async function DisputePanels({a,q,staff=false}:{a:Actor;q?:Search;staff?:boolean}){
 const d=await disputeDesk(pool(),a,staff)
 return <>
 <Panel title="Saisir la Régie"><p>Le registre est confidentiel aux parties et à la Régie. Une saisine ne suspend pas automatiquement les livraisons, échéances ou remboursements. Aucune sanction ou remise de dette automatique.</p>
 <Action op={staff?'litige-regie':'litige-ouvrir'} staff={staff} label="Ouvrir un dossier"><Select name="type" label="Nature du litige" items={types} value={q?.type||''} required/><Input name="dossier" label="Référence du contrat, du prêt ou de la concession" value={q?.dossier||''} required/><Area name="motif" label="Faits, demandes et pièces de référence (10 caractères minimum)" required/></Action>
 </Panel>
 <Panel title={staff?'Dossiers soumis à arbitrage':'Mes litiges'}>{!d.cases.length&&<Empty>Aucun dossier accessible.</Empty>}{d.cases.map(c=><article key={c.id} className="article"><h3>{types.find(x=>x[0]===c.category)?.[1]} · {c.state==='open'?'Ouvert':'Réglé'}</h3><p>Référence : {c.target} · État de l’engagement : {c.record?.state||'Indisponible'}</p><p className="prose">{c.description}</p>{c.reason&&<p><strong>Décision : </strong>{c.reason}</p>}
 {staff&&c.state==='open'&&c.record&&<Action op="litige-statuer" staff extra={{litige:c.id}} label="Consigner et exécuter la décision">
 <Select name="decision" label="Décision" items={c.category==='concession'?[['constat','Constat sans effet financier'],['cloture','Clôture anticipée sans restitution'],['remboursement','Clôture avec restitution'],['mandataire','Remplacer le mandataire']]:c.category.startsWith('pret')?[['constat','Constat sans effet financier'],['remise','Remise du solde restant dû']]:[['constat','Constat sans effet financier'],['cloture','Clôture et restitution du séquestre']]} required/>
 {c.category.startsWith('pret')&&<p>Solde dû : {c.record.repayment-c.record.paid} C. La remise n’est pas un paiement.</p>}
 {c.category==='concession'&&<p>Droit initial : {c.record.fee} C. Une restitution utilise la trésorerie existante de la Maison.</p>}
 {(c.category.startsWith('pret')||c.category==='concession')&&<><Input name="montant" label="Montant exact de la remise ou restitution (si applicable)" type="number"/><Select name="personnage" label="Nouveau mandataire (si remplacement)" items={d.people.map(p=>[p.id,p.name])} empty="Sans changement"/><label className="check"><input name="accord" value="oui" type="checkbox"/>Acte de remise, accord ou décision arbitrale valable reconnu.</label></>}
 <label className="check"><input name="preuves" value="oui" type="checkbox" required/>J’ai vérifié les actes, les droits et les observations des parties.</label><Area name="motif" label="Décision motivée (10 caractères minimum)" required/>
 </Action>}</article>)}</Panel>
 </>
}
export async function DisputeOffice({a}:{a:Actor}){
 const db=pool();if(!await allowed(db,a,'régie'))notFound()
 if(!await businessOpen(db))return <Page title="Litiges commerciaux"><Panel>Le module est fermé pour recette.</Panel></Page>
 return <Page title="Litiges commerciaux" kicker="Régie des Comptoirs"><a href="/regie/comptoirs-imperium">Retour aux Comptoirs</a><DisputePanels a={a} staff/></Page>
}
