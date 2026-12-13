import {randomUUID} from 'node:crypto'
import {DisputeLink} from './comptoirs-arbitrages'
import {pool,allowed,type Actor} from '../lib/db'
import {notFound} from 'next/navigation'
import {patrimoineDesk,estateDesk,type Legacy} from '../lib/comptoirs-patrimoine'
import {businessOpen} from '../lib/comptoirs-business'
import {businessPath,businessOfficePath} from '../lib/comptoirs-business-rules'
import {Area,Btn,Empty,Form,Input,Page,Panel,Select,type R} from './shared'
import type {ReactNode} from 'react'
const back=(view:string)=>businessPath+'?vue='+view
const date=(v:Date|string)=>new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
const choices=(r:{id:string;name:string}[])=>r.map(x=>[x.id,x.name] as [string,string])
const label=(l:Legacy)=>l.kind==='credits'?l.units+' crédits':l.kind==='parts'?(l.units/100).toLocaleString('fr-BE')+' % de parts · '+l.target:'Lot de possession · '+l.target
function Action({op,view,extra={},children,label='Confirmer',office=false}:{op:string;view:string;extra?:Record<string,string|number>;children?:ReactNode;label?:string;office?:boolean}){
 return <Form action="comptoirs-patrimoine" back={office?businessOfficePath:back(view)} values={{operation:op,reference:randomUUID(),...extra}}>{children}<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label><Btn>{label}</Btn></Form>
}
export async function PatrimoinePanels({a,view}:{a:Actor;view:string}){
 const d=await patrimoineDesk(pool(),a),rev=d.w?.revision??0
 return <>
 {view==='concessions'&&<>
  <Panel title="Concessions de prospection"><p>Autorisation nominative temporaire sur un site public protégé d’un fief détenu et contrôlé. Le droit négocié ne crée aucune ressource et ne remplace pas les quotas d’exploration.</p>
   {d.sites.length>0&&d.contacts.some(x=>x.profession==='EXPLORATEUR')&&<Action op="concession-proposer" view={view} label="Proposer une concession"><Select name="site" label="Site" items={d.sites.map(s=>[s.id,s.title])} required/><Select name="explorateur" label="Explorateur" items={choices(d.contacts.filter(x=>x.profession==='EXPLORATEUR'))} required/><Input name="prix" label="Droit fixe (C, 0 = gratuit)" type="number" value="0" required/><Input name="jours" label="Durée (1–90 jours)" type="number" value="7" required/><Select name="exclusif" label="Droit exclusif" items={ [['non','Non exclusif'],['oui','Exclusif pendant la durée convenue']] } required/><Input name="part" label="Quote-part de récolte (0–99 %)" type="number" value="0" required/><p>La quote-part est arrondie à l’unité inférieure sur chaque lot et remise au mandataire concédant pour le compte de la Maison. Aucun prélèvement supplémentaire n’est créé.</p><Area name="conditions" label="Conditions RP facultatives"/></Action>}
   {!d.concessions.length&&<Empty>Aucune concession proposée.</Empty>}{d.concessions.map(c=><article key={c.id} className="article"><h3>{c.title}</h3><p>{c.explorer_name} · {c.fee} C · {c.days} jours · {c.exclusive?'Exclusif':'Non exclusif'} · {c.harvest_percent} % par lot · {c.state}{c.valid_until?' · fin '+date(c.valid_until):''}</p><p>{c.terms}</p><DisputeLink type="concession" id={c.id}/>{c.state==='offered'&&new Date(c.expires_at).getTime()>Date.now()&&<>{c.explorer===d.p.id&&<><Action op="concession-accepter" view={view} extra={{concession:c.id}} label={'Accepter pour '+c.fee+' C'}/><Action op="concession-refuser" view={view} extra={{concession:c.id}} label="Refuser"/></>}{c.grantor===d.p.id&&<Action op="concession-annuler" view={view} extra={{concession:c.id}} label="Retirer la proposition"/>}</>}</article>)}
   <a href="/jeu/exploration">Ouvrir le carnet d’exploration</a>
  </Panel>
 </>}
 {view==='financement'&&<Panel title="Prêts commerciaux"><p>Le capital est versé à l’acceptation. Le remboursement se fait en crédits fictifs selon l’accord ; aucun débit automatique, solde négatif ou saisie automatique.</p>
  {d.cycle&&d.contacts.length>0&&<Action op="pret-proposer" view={view} label="Proposer un prêt"><Select name="emprunteur" label="Emprunteur" items={choices(d.contacts)} required/><Input name="capital" label="Capital versé (C)" type="number" required/><Input name="remboursement" label="Total à rembourser (C)" type="number" required/><Input name="echeance" label="Cycle d’échéance" type="number" value={String(d.cycle.number+1)} required/><Area name="conditions" label="Conditions du prêt"/></Action>}
  {!d.loans.length&&<Empty>Aucun prêt inscrit.</Empty>}{d.loans.map(l=><article key={l.id} className="article"><h3>{l.principal} C · {l.lender_name} → {l.borrower_name}</h3><p>Remboursement : {l.paid}/{l.repayment} C · échéance cycle {l.due_cycle} · {l.state}</p><p>{l.terms}</p>{l.waived>0&&<p>Solde remis par arbitrage : {l.waived} C.</p>}<DisputeLink type="pret" id={l.id}/>
   {l.state==='offered'&&l.borrower===d.p.id&&<><Action op="pret-accepter" view={view} extra={{pret:l.id}} label="Accepter le capital et la dette"/><Action op="pret-refuser" view={view} extra={{pret:l.id}} label="Refuser"/></>}
   {l.state==='offered'&&l.lender===d.p.id&&<Action op="pret-annuler" view={view} extra={{pret:l.id}} label="Retirer la proposition"/>}
   {['active','defaulted'].includes(l.state)&&l.borrower===d.p.id&&<Action op="pret-rembourser" view={view} extra={{pret:l.id}} label="Rembourser"><Input name="montant" label="Montant à verser (C)" type="number" value={String(l.repayment-l.paid)} required/></Action>}
  </article>)}
 </Panel>}
 {view==='patrimoine'&&<>
  <Panel title="Mon testament confidentiel"><p>{d.w?'Version '+rev+' · '+date(d.w.signed_at):'Aucun testament signé.'} · Modifiable de votre vivant. L’Aura, les titres et les mandats ne sont jamais des legs.</p>
   {d.w?.legacies.map(l=><div className="article" key={l.id}><h3>{label(l)}</h3><p>Bénéficiaire : {d.contacts.find(c=>c.id===l.beneficiary)?.name||l.beneficiary}</p><Action op="testament-retirer" view={view} extra={{revision:rev,legs:l.id}} label="Retirer ce legs et signer une nouvelle version"/></div>)}
   {d.contacts.length>0&&<>
    <Action op="testament-ajouter" view={view} extra={{revision:rev,type:'credits'}} label="Inscrire un legs en crédits"><Select name="beneficiaire" label="Bénéficiaire" items={choices(d.contacts)} required/><Input name="quantite" label="Crédits légués" type="number" required/></Action>
    {d.items.some(i=>i.status==='active'&&i.identified)&&<Action op="testament-ajouter" view={view} extra={{revision:rev,type:'objet'}} label="Léguer une possession"><Select name="beneficiaire" label="Bénéficiaire" items={choices(d.contacts)} required/><Select name="bien" label="Lot entier" items={d.items.filter(i=>i.status==='active'&&i.identified).map(i=>[i.id,i.name+' × '+i.quantity])} required/></Action>}
    {!!d.shares.length&&<Action op="testament-ajouter" view={view} extra={{revision:rev,type:'parts'}} label="Léguer des parts"><Select name="beneficiaire" label="Bénéficiaire" items={choices(d.contacts)} required/><Select name="bien" label="Compagnie" items={d.shares.map(i=>[i.id,i.name+' · '+i.shares+' parts'])} required/><Input name="quantite" label="Parts léguées (10 000 = 100 %)" type="number" required/></Action>}
   </>}
   <Action op="testament-note" view={view} extra={{revision:rev}} label="Signer mes dernières volontés"><Area name="note" label="Instructions confidentielles" value={d.w?.note??''}/></Action>
   <p>Les dernières volontés n’exécutent aucun transfert du vivant du testateur. Le registre successoral n’est ouvert qu’après décès reconnu.</p>
  </Panel>
  <Panel title="Les legs qui me sont proposés">{!d.bequests.length&&<Empty>Aucun legs ouvert en votre faveur.</Empty>}{d.bequests.map(b=><article key={b.deceased+b.legacy.id} className="article"><h3>{label(b.legacy)}</h3><p>Succession de {b.deceased_name} · {b.settled?'Exécuté':b.choice===true?'Accepté':b.choice===false?'Refusé':'À décider'}</p>{!b.settled&&<Action op="succession-consentir" view={view} extra={{defunt:b.deceased,legs:b.legacy.id}} label="Enregistrer ma décision"><Select name="choix" label="Décision" items={ [['oui','Accepter'],['non','Refuser']] } required/></Action>}</article>)}</Panel>
 </>}
 </>
}
export async function EstateOffice({a}:{a:Actor}){
 const db=pool()
 if(!await allowed(db,a,'régie'))notFound()
 if(!await businessOpen(db))return <Page title="Registre successoral"><Panel>Le module est fermé pour recette.</Panel></Page>
 const estates=await estateDesk(db,a)
 return <Page title="Registre successoral" kicker="Régie des Comptoirs"><p><a href="/regie/nexus">Décès et Aura</a> · <a href="/regie/comptoirs-imperium">Observatoire</a></p><Panel title="Décès reconnus"><p>Testaments confidentiels : seuls les personnages dont le décès est reconnu figurent ici. Vérifier engagements, créanciers, droits, statuts et consentements avant chaque transfert. Aucun legs automatique ni héritier par défaut.</p>{!estates.length&&<Empty>Aucune succession testamentaire.</Empty>}{estates.map(e=><article key={e.person} className="article"><h3>{e.name} · testament V{e.revision}</h3><p className="prose">{e.note}</p>{!e.opened_at&&<Action op="succession-ouvrir" view="patrimoine" office extra={{defunt:e.person,revision:e.revision}} label="Ouvrir le registre des legs"><Area name="motif" label="Revue des droits et engagements (10 caractères minimum)" required/></Action>}
 {e.legacies.map((l:Legacy)=>{const s=e.settlements.find(x=>x.line===l.id),consent=e.acceptances.find(x=>x.line===l.id);return <div key={l.id} className="record"><h4>{label(l)}</h4><p>Bénéficiaire : {l.beneficiary} · {s?'Exécuté':consent?.choice===true?'Consentement donné':consent?.choice===false?'Refusé':'Consentement manquant'}</p>{e.opened_at&&!s&&consent?.choice===true&&<Action op="succession-executer" view="patrimoine" office extra={{defunt:e.person,legs:l.id}} label="Exécuter le legs"><Area name="motif" label="Contrôle final des droits, statuts, disponibilités et dettes (10 caractères minimum)" required/></Action>}</div>})}
 </article>)}</Panel></Page>
}
