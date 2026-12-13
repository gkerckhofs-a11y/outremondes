import {randomUUID} from 'node:crypto'
import {pool,type Actor} from '../lib/db'
import {exceptionalDesk} from '../lib/comptoirs-exceptionnels'
import {comptoirPath,comptoirOfficePath} from '../lib/comptoirs-rules'
import {Area,Btn,Form,Input,Panel,Select} from './shared'
import type {ReactNode} from 'react'
function Action({op,staff=false,extra={},children,label}:{op:string;staff?:boolean;extra?:Record<string,string|number>;children?:ReactNode;label:string}){
 return <Form action="comptoirs-exceptionnels" back={staff?comptoirOfficePath:comptoirPath} values={{operation:op,reference:randomUUID(),...extra}}>{children}<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération exceptionnelle.</label><Btn>{label}</Btn></Form>
}
export async function ExceptionalPanels({a,staff=false}:{a:Actor;staff?:boolean}){
 const d=await exceptionalDesk(pool(),a,staff)
 if(!d)return null
 return <>
  {d.offers.length>0&&<Panel title="Vente exceptionnelle · Anneau nobiliaire">{d.offers.map(o=><article key={o.id} className="article"><h3>{o.title}</h3><p>{o.price} C · offre nominative {o.buyer_name}</p>{staff?<Action staff op="anneau-annuler" extra={{offre:o.id}} label="Retirer l’offre"/>:<><Action op="anneau-accepter" extra={{offre:o.id}} label={'Acquérir pour '+o.price+' C'}/><Action op="anneau-refuser" extra={{offre:o.id}} label="Refuser"/></>}</article>)}</Panel>}
  {staff&&<>
   <Panel title="Registre des trois anneaux"><p>Les acquisitions sont exceptionnelles et enregistrées une seule fois. Avant toute émission, rapprochez les anciens boucliers. Aucun anneau n’est attribué automatiquement par le titre.</p>
    {d.rings.map(r=><article key={r.slot} className="article"><h3>Nº {r.slot} · {r.channel}</h3>{r.item?<p>{r.title||'Exemplaire reconnu'} · {r.item}</p>:<>
     {!!d.existing.length&&<Action staff op="anneau-rapprocher" extra={{slot:r.slot}} label="Rapprocher un objet déjà qualifié"><Select name="objet" label="Bouclier existant" items={d.existing.map(x=>[x.id,x.name])} required/><Input name="nom" label="Nom de l’anneau" required/><Area name="preuve" label="Provenance et preuve de l’attribution" required/></Action>}
     {!!d.people.length&&!(r.slot===1&&d.offers.length)&&<Action staff op={r.slot===1?'anneau-proposer':'anneau-reconnaitre'} extra={{slot:r.slot}} label={r.slot===1?'Proposer la vente nominative':'Reconnaître l’acquisition scénarisée'}><Select name="personnage" label="Bénéficiaire" items={d.people.map(x=>[x.id,x.name])} required/><Input name="nom" label="Nom de l’anneau" required/><Area name="preuve" label="Acte, provenance et arbitrage reconnu" required/>{r.slot===1&&<Input name="prix" label="Prix en crédits (référence 50)" type="number" value="50" required/>}</Action>}
    </>}</article>)}
   </Panel>
   <Panel title="Brouillons de récolte"><p>{d.drafts}/19 sites proposés. Les provenances déjà connues servent à préparer des brouillons pour les composants naturels ; les sites non publics sont ignorés. Aucun site n’est publié automatiquement, aucune ressource n’est distribuée.</p><Action staff op="sites-brouillons" label="Préparer les sites à relire"/><a href="/regie/exploration">Ouvrir le registre des sites</a></Panel>
  </>}
 </>
}
