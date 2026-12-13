import {randomUUID} from 'node:crypto'
import {pool,type Actor} from '../lib/db'
import {collectiveDesk} from '../lib/comptoirs-collective'
import {businessPath} from '../lib/comptoirs-business-rules'
import {Area,Btn,Empty,Form,Input,Panel,Select} from './shared'
import type {ReactNode} from 'react'
function Action({op,extra={},children,label}:{op:string;extra?:Record<string,string|number>;children?:ReactNode;label:string}){
 return <Form action="comptoirs-collectif" back={businessPath+'?vue=collectif'} values={{operation:op,reference:randomUUID(),...extra}}>{children}<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label><Btn>{label}</Btn></Form>
}
const shares=(n:number)=>(n/100).toLocaleString('fr-BE')+' %'
export async function CollectivePanels({a}:{a:Actor}){
 const d=await collectiveDesk(pool(),a),my=d.companies.filter(c=>c.role),goods=d.goods.map(g=>[g.id,g.name+' × '+g.quantity] as [string,string])
 return <>
 <Panel title="Patrimoine des compagnies"><p>Les biens collectifs restent inscrits dans le registre canonique des possessions mais sont immobilisés au nom de la compagnie. L’ancien détenteur ne peut ni les utiliser, ni les vendre, ni les léguer. La compagnie dispose de sa propre trésorerie. Seuls les lots entiers et licites sont admis.</p>
 {goods.length>0&&my.length>0&&<Action op="collectif-apport" label="Transférer définitivement le lot à la compagnie"><Select name="compagnie" label="Compagnie" items={my.map(c=>[c.id,c.name])} required/><Select name="objet" label="Lot entier" items={goods} required/><p>Apport sans contrepartie ni modification des parts.</p></Action>}
 {goods.length>0&&d.companies.length>0&&<Action op="collectif-proposer" label="Réserver le lot et proposer sa vente"><Select name="compagnie" label="Compagnie acheteuse" items={d.companies.map(c=>[c.id,c.name])} required/><Select name="objet" label="Lot entier" items={goods} required/><Input name="prix" label="Prix total demandé (C)" type="number" required/></Action>}
 </Panel>
 <Panel title="Propositions d’achat par les compagnies">{!d.acquisitions.length&&<Empty>Aucune proposition.</Empty>}{d.acquisitions.map(x=>{const company=my.find(c=>c.id===x.company),manager=company&&['directeur','achats'].includes(company.role),live=x.state==='offered'&&new Date(x.expires_at).getTime()>Date.now();return <article key={x.id} className="article"><h3>{x.item_name} × {x.units} · {x.price} C</h3><p>{x.seller_name} → {x.company_name} · {x.state}</p>{live&&manager&&x.seller!==d.p.id&&<Action op="collectif-accepter" extra={{compagnie:x.company,offre:x.id,prix:x.price}} label={'Acheter au nom de la compagnie pour '+x.price+' C'}/>}
 {live&&(manager||x.seller===d.p.id)&&<Action op="collectif-annuler" extra={{compagnie:x.company,offre:x.id}} label="Retirer ou refuser l’offre"/>}</article>})}</Panel>
 <Panel title="Biens collectifs et ventes ouvertes">{!d.assets.length&&<Empty>Aucun lot collectif accessible.</Empty>}{d.assets.map(x=>{const company=my.find(c=>c.id===x.company),manager=company&&['directeur','ventes'].includes(company.role),extra={compagnie:x.company,bien:x.id,revision:x.revision};return <article key={x.id} className="article"><h3>{x.item_name} × {x.units}</h3><p>{x.company_name} · {x.state}{x.price?' · '+x.price+' C':''}</p>
 {manager&&['held','listed'].includes(x.state)&&<Action op="collectif-vendre" extra={extra} label="Publier / modifier l’offre"><Input name="prix" label="Prix total (C)" type="number" value={String(x.price??x.acquisition_price??1)} required/></Action>}
 {manager&&x.state==='listed'&&<Action op="collectif-retirer" extra={extra} label="Retirer de la vente"/>}
 {!company&&x.state==='listed'&&x.custodian!==d.p.id&&<Action op="collectif-acheter" extra={{...extra,prix:x.price}} label={'Acheter le lot pour '+x.price+' C'}/>}
 </article>})}</Panel>
 <Panel title="Cessions de parts"><p>Le cédant fixe les parts et le prix. Le bénéficiaire accepte les statuts. La composition ne change pas pendant un vote. Aucun mandat n’est automatiquement transmis avec les parts ; la compagnie conserve au moins deux associés.</p>
 {my.length>0&&d.contacts.length>0&&<Action op="parts-proposer" label="Proposer une cession"><Select name="compagnie" label="Compagnie" items={my.map(c=>[c.id,c.name+' · '+shares(c.shares)])} required/><Select name="destinataire" label="Bénéficiaire" items={d.contacts.map(c=>[c.id,c.name])} required/><Input name="parts" label="Nombre de parts (10 000 = 100 %)" type="number" required/><Input name="prix" label="Prix total (0 = don)" type="number" required/></Action>}
 {d.offers.map(x=>{const live=x.state==='offered'&&new Date(x.expires_at).getTime()>Date.now(),extra={compagnie:x.company,offre:x.id};return <article key={x.id} className="article"><h3>{x.company_name} · {shares(x.shares)} · {x.price} C</h3><p>{x.seller_name} → {x.buyer_name} · {x.state}</p>{live&&x.buyer===d.p.id&&<><p className="prose">{x.statutes}</p><Action op="parts-accepter" extra={extra} label="Accepter la cession"><label className="check"><input name="statuts" value="oui" type="checkbox" required/>J’accepte les statuts et les conditions de cette cession.</label></Action><Action op="parts-refuser" extra={extra} label="Refuser"/></>}{live&&x.seller===d.p.id&&<Action op="parts-annuler" extra={extra} label="Annuler la proposition"/>}</article>})}
 </Panel>
 </>
}
