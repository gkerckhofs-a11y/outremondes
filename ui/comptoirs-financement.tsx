import {randomUUID} from 'node:crypto'
import {DisputeLink} from './comptoirs-arbitrages'
import {pool,type Actor} from '../lib/db'
import {companyFinanceDesk} from '../lib/comptoirs-financement'
import {businessPath} from '../lib/comptoirs-business-rules'
import {Area,Btn,Empty,Form,Input,Panel,Select} from './shared'
import type {ReactNode} from 'react'
function Action({op,extra={},children,label}:{op:string;extra?:Record<string,string|number>;children?:ReactNode;label:string}){
 return <Form action="comptoirs-financement" back={businessPath+'?vue=financement-collectif'} values={{operation:op,reference:randomUUID(),...extra}}>{children}<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label><Btn>{label}</Btn></Form>
}
const choices=(r:{id:string;name:string}[])=>r.map(x=>[x.id,x.name] as [string,string])
export async function CompanyFinancePanels({a}:{a:Actor}){
 const d=await companyFinanceDesk(pool(),a),buy=d.companies.filter(c=>['directeur','achats'].includes(c.role)),finance=d.companies.filter(c=>['directeur','trésorier'].includes(c.role))
 return <>
 <Panel title="Contrats d’approvisionnement des compagnies"><p>Les crédits proviennent de la trésorerie collective et sont réservés intégralement. Les livraisons sont des lots entiers, éventuellement répartis sur plusieurs livraisons par cycle. Les biens rejoignent le patrimoine collectif sans passer par le patrimoine personnel du mandataire.</p>
 {buy.length>0&&d.contacts.length>0&&d.models.length>0&&d.cycle?.trading&&<Action op="approvisionnement-proposer" label="Réserver et proposer le contrat"><Select name="compagnie" label="Compagnie acheteuse" items={buy.map(c=>[c.id,c.name])} required/><Select name="fournisseur" label="Fournisseur extérieur" items={choices(d.contacts)} required/><Select name="modele" label="Marchandise" items={choices(d.models)} required/><Input name="quantite" label="Unités par cycle" type="number" required/><Input name="prix" label="Prix par unité (C)" type="number" required/><Input name="cycles" label="Nombre de cycles (1–12)" type="number" value="1" required/><Select name="debut" label="Première livraison" items={[[String(d.cycle.number),'Cycle actuel'],[String(d.cycle.number+1),'Cycle suivant']]} required/><Select name="partiel" label="Livraisons partielles" items={ [['oui','Autorisées'],['non','Lot complet']] } required/><Area name="conditions" label="Conditions RP facultatives"/></Action>}
 {!d.supplies.length&&<Empty>Aucun contrat collectif.</Empty>}{d.supplies.map(c=>{
 const manager=buy.some(x=>x.id===c.company),supplier=c.supplier===d.p.id,live=['offered','active'].includes(c.state),extra={compagnie:c.company,contrat:c.id}
 const goods=d.items.filter(i=>i.model===c.model&&i.canTransfer&&i.quantity===i.available&&i.quantity<=c.units-c.current_units&&(c.partial||i.quantity===c.units))
 return <article key={c.id} className="article"><h3>{c.company_name} · {c.model_name}</h3><p>{c.supplier_name} · {c.units} unités/cycle à {c.unit_price} C · cycles {c.start_cycle}–{c.start_cycle+c.cycles-1} · {c.delivered}/{c.units*c.cycles} livré(s) · {c.state}</p><p>{c.terms}</p><DisputeLink type="contrat-collectif" id={c.id}/>{live&&<p>Réserve non livrée : {(c.units*c.cycles-c.delivered)*c.unit_price} C.</p>}{supplier&&c.state==='offered'&&<Action op="approvisionnement-accepter" extra={extra} label="Accepter le contrat"/>}
 {supplier&&c.state==='active'&&d.cycle?.trading&&d.cycle.number>=c.start_cycle&&d.cycle.number<c.start_cycle+c.cycles&&goods.length>0&&<Action op="approvisionnement-livrer" extra={extra} label="Livrer et percevoir le paiement"><Select name="objet" label="Lot entier" items={goods.map(i=>[i.id,i.name+' × '+i.quantity+' · '+i.quantity*c.unit_price+' C'])} required/></Action>}
 {live&&(manager||supplier)&&<Action op="approvisionnement-annuler" extra={extra} label={c.state==='offered'?'Retirer ou refuser':'Demander / accepter la rupture amiable'}/>}</article>
 })}
 </Panel>
 <Panel title="Prêts et emprunts des compagnies"><p>Le prêteur et l’emprunteur sont la compagnie et un personnage extérieur. Aucun associé n’engage sa bourse personnelle à la place de la société. Les conditions sont consenties, les remboursements volontaires, sans création de crédits ni solde négatif.</p>
 {finance.length>0&&d.contacts.length>0&&d.cycle?.trading&&<Action op="financement-proposer" label="Proposer le financement"><Select name="compagnie" label="Compagnie" items={finance.map(c=>[c.id,c.name])} required/><Select name="emprunt" label="Sens du prêt" items={ [['oui','La compagnie emprunte'],['non','La compagnie prête']] } required/><Select name="personnage" label="Personnage extérieur" items={choices(d.contacts)} required/><Input name="capital" label="Capital versé (C)" type="number" required/><Input name="remboursement" label="Total à rembourser (C)" type="number" required/><Input name="echeance" label="Cycle d’échéance" type="number" value={String(d.cycle.number+1)} required/><Area name="conditions" label="Conditions du prêt"/></Action>}
 {!d.loans.length&&<Empty>Aucun prêt collectif.</Empty>}{d.loans.map(l=>{
 const agent=finance.some(c=>c.id===l.company),other=l.counterparty===d.p.id,extra={compagnie:l.company,pret:l.id}
 return <article key={l.id} className="article"><h3>{l.company_name} · {l.company_borrows?'Emprunteur':'Prêteur'} · {l.principal} C</h3><p>Contrepartie : {l.counterparty_name} · payé {l.paid}/{l.repayment} C · échéance cycle {l.due_cycle} · {l.state}</p><p>{l.terms}</p><DisputeLink type="pret-collectif" id={l.id}/>{l.waived>0&&<p>Solde remis par arbitrage : {l.waived} C.</p>}
 {l.state==='offered'&&other&&<><Action op="financement-accepter" extra={extra} label="Accepter les conditions et le versement"/><Action op="financement-refuser" extra={extra} label="Refuser"/></>}{l.state==='offered'&&agent&&<Action op="financement-annuler" extra={extra} label="Retirer la proposition"/>}
 {['active','defaulted'].includes(l.state)&&(l.company_borrows?agent:other)&&<Action op="financement-rembourser" extra={extra} label="Rembourser"><Input name="montant" label="Montant à verser (C)" type="number" value={String(l.repayment-l.paid-l.waived)} required/></Action>}</article>
 })}
 </Panel>
 </>
}
