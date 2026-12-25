import {reportHref} from '../lib/content-safety'
import {secretsOpen} from '../lib/secrets'
import {secretsPath} from '../lib/secrets-rules'
import {randomUUID} from 'node:crypto'
import {origin} from '../lib/auth'
import {qrDrawing} from '../lib/encounter-qr'
import {pool,type Actor} from '../lib/db'
import {storefrontsEnabled,businessEnabled} from '../lib/comptoirs-business-rules'
import {economyTest} from '../lib/economy-ledger'
import {storefrontDesk,businessDesk,businessOpen} from '../lib/comptoirs-business'
import {contractsDesk} from '../lib/comptoirs-contracts'
import {PatrimoinePanels} from './comptoirs-patrimoine'
import {CollectivePanels} from './comptoirs-collective'
import {CreationPanels} from './comptoirs-creations'
import {CompanyFinancePanels} from './comptoirs-financement'
import {DisputeLink,DisputePanels} from './comptoirs-arbitrages'
import {businessPath,splitCommission} from '../lib/comptoirs-business-rules'
import {comptoirPath} from '../lib/comptoirs-rules'
import {Area,Btn,Empty,Form,Input,Page,Panel,Select,type Search,type R} from './shared'
import type {ReactNode} from 'react'
const views=[['enseignes','Enseignes'],['affaires','Mes affaires'],['contrats','Commandes et contrats'],['depots','Dépôt-vente'],['savoirs','Transmissions'],['gazette','Gazette commerciale'],['patrimoine','Testament et legs'],['financement','Prêts'],['concessions','Concessions'],['collectif','Biens et parts des compagnies'],['creations','Créations et inventions'],['financement-collectif','Contrats et prêts des compagnies'],['litiges','Litiges commerciaux']] as const
const href=(view:string)=>businessPath+'?vue='+view
const confirmation=(label='Je confirme cette opération.')=><label className="check"><input name="confirmation" value="oui" type="checkbox" required/>{label}</label>
const values=(operation:string,extra:Record<string,string|number>={})=>({operation,reference:randomUUID(),...extra})
function Action({op,view,extra={},children,label='Confirmer',contract=false}:{op:string;view:string;extra?:Record<string,string|number>;children?:ReactNode;label?:string;contract?:boolean}){
 return <Form action={contract?'comptoirs-contrats':'comptoirs-affaires'} back={href(view)} values={values(op,extra)}>{children}{confirmation()}<Btn>{label}</Btn></Form>
}
const roles=['directeur','trésorier','achats','ventes','associé']
const percent=(n:number)=>(n/100).toLocaleString('fr-BE')+' %'
const date=(v:Date|string)=>new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
const choices=(r:{id:string;name:string}[])=>r.map(x=>[x.id,x.name] as [string,string])
function Qr({id}:{id:string}){
 const url=origin()+href('depots')+'&depot='+id,qr=qrDrawing(url)
 return <details className="record"><summary>QR de l’offre de dépôt-vente</summary><figure className="comptoir-qr"><svg role="img" aria-label="QR de l’offre" viewBox={'0 0 '+qr.size+' '+qr.size} width="150" height="150"><rect fill="white" width={qr.size} height={qr.size}/><path fill="black" d={qr.path}/></svg><figcaption>L’acheteur confirme le prix actuel. Ce QR n’est pas un paiement.</figcaption></figure></details>
}
type Desk=Awaited<ReturnType<typeof businessDesk>>
function Companies({d}:{d:Desk}){
 return <>
  {d.p.profession==='NEGOCIANT'&&d.contacts.length>0&&<Panel title="Fonder une compagnie commerciale"><p>Deux associés au minimum. Les parts sont exprimées en centièmes de pourcentage (10 000 parts = 100 %). Aucun apport n’est débité avant l’accord de tous et l’ouverture de la compagnie.</p><Action op="compagnie-creer" view="affaires" label="Proposer la compagnie">
   <Input name="nom" label="Nom" required max={100}/><Area name="statuts" label="Statuts et engagements" required/><Select name="associe" label="Premier associé" items={choices(d.contacts)} required/><Input name="parts" label="Parts de l’associé (1–9 999)" type="number" value="5000" required/><Input name="apport" label="Mon apport initial en crédits" type="number" value="0" required/><Input name="apportAssocie" label="Apport proposé de l’associé" type="number" value="0" required/>
  </Action></Panel>}
  <Panel title="Mes compagnies">{!d.companies.length&&<Empty>Aucune compagnie inscrite.</Empty>}{d.companies.map(c=><article className="article" key={c.id}><h3>{c.name}</h3><p>{c.state==='draft'?'En constitution':c.state==='active'?'Active':c.state==='dissolved'?'Dissoute':'Annulée'} · {percent(c.shares)} des parts · {c.role}</p><p className="prose">{c.statutes}</p><p>Trésorerie collective : <strong>{c.balance} C</strong> · apports prévus et votes en parts, sans Aura.</p>
   <ul>{c.roster.map(m=><li key={m.person}>{m.name} · {percent(m.shares)} · apport initial {m.capital} C · {m.role} · {m.consent?'Consentement donné':'En attente'}</li>)}</ul>
   {c.state==='draft'&&<>
    {!c.consent&&<Action op="compagnie-consentir" view="affaires" extra={{compagnie:c.id,choix:'oui',revision:c.revision}} label="Accepter les statuts, mes parts et mon apport"><p>Votre apport sera débité uniquement à l’ouverture si le solde de tous le permet.</p></Action>}
    {c.founder===d.p.id&&<>
     {d.contacts.filter(x=>!c.roster.some(m=>m.person===x.id)).length>0&&!c.roster.some(m=>m.person!==d.p.id&&m.consent)&&c.shares>1&&<Action op="compagnie-inviter" view="affaires" extra={{compagnie:c.id}} label="Inviter un associé supplémentaire"><Select name="associe" label="Associé" items={choices(d.contacts.filter(x=>!c.roster.some(m=>m.person===x.id)))} required/><Input name="parts" label="Parts prélevées sur mes parts" type="number" required/><Input name="apport" label="Apport proposé (C)" type="number" value="0" required/></Action>}
     {c.roster.every(m=>m.consent)&&<Action op="compagnie-activer" view="affaires" extra={{compagnie:c.id}} label="Ouvrir et constituer le capital"/>}
    </>}
    <Action op="compagnie-annuler" view="affaires" extra={{compagnie:c.id}} label="Refuser / annuler la constitution"/>
   </>}
   {c.state==='active'&&<>
    <Action op="compagnie-verser" view="affaires" extra={{compagnie:c.id}} label="Verser des crédits"><Input name="montant" label="Apport volontaire sans nouvelle part (C)" type="number" required/></Action>
    <Action op="compagnie-proposition" view="affaires" extra={{compagnie:c.id,type:'distribution'}} label="Proposer une distribution"><Input name="montant" label="Montant total à répartir (C)" type="number" required/></Action>
    <p><a href={href('collectif')}>Patrimoine collectif, ventes et cessions de parts</a></p>
    <Action op="compagnie-proposition" view="affaires" extra={{compagnie:c.id,type:'dissolution'}} label="Proposer la dissolution"><p>Les biens doivent être vendus et les engagements clos avant de répartir la trésorerie restante.</p></Action>
    <Action op="compagnie-proposition" view="affaires" extra={{compagnie:c.id,type:'mandat'}} label="Proposer un mandat"><Select name="associe" label="Associé" items={c.roster.map(m=>[m.person,m.name])} required/><Select name="role" label="Mandat" items={roles} required/></Action>
    {c.votes.map(v=><div key={v.id} className="record"><strong>{v.kind==='distribution'?'Distribution de '+v.amount+' C':v.kind==='dissolution'?'Dissolution et partage de la trésorerie':'Mandat '+v.role+' · '+(c.roster.find(m=>m.person===v.nominee)?.name||'Associé')}</strong><p>Pour : {percent(Number(v.yes))} · Contre : {percent(Number(v.no))} · {v.state==='open'?(v.live?'Ouvert':'Échu'):v.state}</p>{v.state==='open'&&v.live&&!v.voted&&<Action op="compagnie-vote" view="affaires" extra={{compagnie:c.id,vote:v.id}} label="Enregistrer mon vote"><Select name="choix" label="Vote" items={ [['oui','Pour'],['non','Contre']] } required/></Action>}</div>)}
   </>}
  </article>)}</Panel>
 </>
}
function Shops({d,view,selected}:{d:Awaited<ReturnType<typeof storefrontDesk>>;view:string;selected?:string}){
 const s=d.shop
 const world=s?.world||d.position.world
 const planet=d.worlds.find(w=>w.id===world)
 const listed=d.shops.filter(shop=>!selected||shop.id===selected)
 return <>
  {view==='affaires'&&d.p.profession==='NEGOCIANT'&&<Panel title={s?'Mon enseigne':'Ouvrir mon enseigne'}><p>{s?'Vitrine de vos offres personnelles publiées.':'Création : 5 C, aucun entretien obligatoire.'}</p><Action op={s?'enseigne-modifier':'enseigne-creer'} view="affaires" extra={s?{revision:s.revision}:{}} label={s?'Enregistrer':'Fonder pour 5 crédits'}><Input name="nom" label="Nom commercial" value={s?.name??''} required/><Input name="devise" label="Devise" value={s?.motto??''}/><Area name="description" label="Présentation" value={s?.description??''}/><Input name="specialite" label="Spécialité" max={100} value={s?.specialty||''}/>
    <input type="hidden" name="monde" value={world||''}/>
    <p>{planet?'Adresse fixe · '+planet.name+' · '+planet.system:'Rejoignez une planète publiée avant de vous établir.'}</p></Action>
   {s&&<><p><a href="/jeu/possessions?vue=echanges&mode=comptoir">Créer une offre publique sur le marché</a></p>{d.offers.map(o=><div key={o.id} className="article"><strong>{o.item_name} × {o.units} · {o.credits} C</strong><Action op={o.shop?'enseigne-retirer':'enseigne-offre'} view="affaires" extra={{offre:o.id}} label={o.shop?'Retirer de la vitrine':'Présenter dans mon enseigne'}/></div>)}</>}
  </Panel>}
  {view==='enseignes'&&<Panel id="vitrine" title="Les enseignes de l’Imperium"><a href={comptoirPath}>Annuaire commercial</a>{!listed.length&&<Empty>Aucune enseigne publique.</Empty>}{listed.map(s=><article key={s.id} className="article"><h3>{s.name}</h3>{s.motto&&<p><em>{s.motto}</em></p>}<p>{d.worlds.find(w=>w.id===s.world_id)?.name||'Adresse en attente'} · {s.owner_name}</p><p className="prose">{s.description}</p>{s.world_id&&s.world_id!==d.position.world?<p>Les marchandises se consultent sur place. <a href={comptoirPath+'?q='+encodeURIComponent(s.name)}>Voir l’adresse</a></p>:!d.displayOffers.some(o=>o.shop===s.id)?<p>Aucune offre disponible.</p>:d.displayOffers.filter(o=>o.shop===s.id).map(o=><p key={o.id}><a href={'/jeu/possessions?vue=echanges&offre='+o.id}>{o.item_name} × {o.units} · {o.credits} C</a></p>)}</article>)}{businessEnabled()&&<a href={href('depots')}>Découvrir les dépôts-ventes</a>}</Panel>}
 </>
}
type CDesk=Awaited<ReturnType<typeof contractsDesk>>
function Contracts({d,c}:{d:Desk;c:CDesk}){
 return <>
  {c.cycle?.trading&&c.models.length>0&&<Panel title="Publier une commande"><p>Réservation intégrale du prix : quantité par cycle × prix unitaire × nombre de cycles. Les lots sont réglés au fur et à mesure des livraisons. Une tranche manquée clôt le contrat et restitue le solde non livré.</p><Action op="contrat-creer" view="contrats" contract label="Réserver les crédits et publier"><Select name="modele" label="Marchandise" items={choices(c.models)} required/><Select name="fournisseur" label="Fournisseur facultatif" items={choices(d.contacts)} empty="Commande publique"/><Input name="quantite" label="Unités par cycle" type="number" required/><Input name="prix" label="Prix par unité (C)" type="number" required/><Input name="cycles" label="Nombre de cycles (1–12)" type="number" value="1" required/><Select name="debut" label="Première livraison" items={ [[String(c.cycle.number),'Cycle actuel'],[String(c.cycle.number+1),'Cycle suivant']] } required/><Select name="partiel" label="Livraisons partielles" items={ [['oui','Autorisées'],['non','Lot complet']] } required/><Area name="description" label="Conditions RP facultatives"/></Action></Panel>}
  <Panel title="Registre des commandes et contrats">{!c.contracts.length&&<Empty>Aucun contrat accessible.</Empty>}{c.contracts.map(x=>{
   const live=['offered','active'].includes(x.state),canSupply=x.supplier===d.p.id&&x.state==='active'&&c.cycle?.trading&&c.cycle.number>=x.start_cycle&&c.cycle.number<x.start_cycle+x.cycles
   const holdings=c.items.filter(i=>i.model===x.model&&i.canTransfer&&i.available>0)
   return <article className="article" key={x.id}><h3>{x.model_name} · {x.units} par cycle</h3><p>{x.buyer_name}{x.supplier_name?' ← '+x.supplier_name:''} · {x.unit_price} C/unité · cycles {x.start_cycle}–{x.start_cycle+x.cycles-1} · {x.delivered}/{x.units*x.cycles} livré(s)</p><p>{x.state} · {x.partial?'Partiel autorisé':'Lot complet'} · {x.description}</p>{live&&<p>Réserve restante théorique : {(x.units*x.cycles-x.delivered)*x.unit_price} C</p>}
    {x.state==='offered'&&x.buyer!==d.p.id&&(!x.invited||x.invited===d.p.id)&&<Action op="contrat-accepter" view="contrats" extra={{contrat:x.id}} contract label="Accepter le contrat"/>}
    {canSupply&&holdings.length>0&&x.current_units<x.units&&<Action op="contrat-livrer" view="contrats" extra={{contrat:x.id}} contract label="Livrer et percevoir le prix"><Select name="objet" label="Lot à livrer" items={holdings.map(i=>[i.id,i.name+' · '+i.available+' disponible(s)'])} required/><Input name="quantite" label={'Unités (reste '+(x.units-x.current_units)+')'} value={String(x.units-x.current_units)} type="number" required/></Action>}
    {[x.buyer,x.supplier,x.invited].includes(d.p.id)&&<DisputeLink type="contrat" id={x.id}/>}
     {live&&[x.buyer,x.supplier,x.invited].includes(d.p.id)&&<Action op="contrat-annuler" view="contrats" extra={{contrat:x.id}} contract label={x.state==='active'?'Demander / accepter la rupture amiable':'Retirer / refuser la commande'}/>}
   </article>
  })}</Panel>
 </>
}
function Deposits({d,c,q}:{d:Desk;c:CDesk;q:Search}){
 const goods=c.items.filter(i=>i.canTransfer&&i.legalStatus==='licite')
 return <>
  {!!c.shops.length&&!!goods.length&&<Panel title="Confier un bien à un négociant"><p>Le lot reste votre propriété mais est réservé jusqu’à vente, retrait ou expiration. La commission est versée au marchand à la vente seulement.</p><Action op="depot-proposer" view="depots" contract label="Proposer le dépôt-vente"><Select name="enseigne" label="Enseigne" items={choices(c.shops)} required/><Select name="objet" label="Bien" items={goods.map(i=>[i.id,i.name+' · '+i.available+' disponible(s)'])} required/><Input name="quantite" label="Quantité" type="number" value="1" required/><Input name="prix" label="Prix du lot (C)" type="number" required/><Input name="commission" label="Commission en centièmes de % (2000 = 20 %)" type="number" value="2000" required/><Input name="jours" label="Durée (1–30 jours)" type="number" value="7" required/></Action></Panel>}
  <Panel title="Dépôts-ventes">{!c.deposits.length&&<Empty>Aucun dépôt accessible.</Empty>}{[...c.deposits].sort((a,b)=>Number(b.id===q.depot)-Number(a.id===q.depot)).map(x=>{
   const {commission,proceeds}=splitCommission(x.total_price,x.commission_bps),live=new Date(x.expires_at).getTime()>Date.now(),mine=x.owner===d.p.id||x.merchant===d.p.id
   return <article key={x.id} className="article"><h3>{x.item_name} × {x.units} · {x.total_price} C</h3><p>{x.shop_name} · {x.state} · jusqu’au {date(x.expires_at)}</p>{mine&&<p>Commission : {percent(x.commission_bps)} ({commission} C) · propriétaire : {proceeds} C.</p>}
    {live&&x.state==='offered'&&x.merchant===d.p.id&&<Action op="depot-accepter" view="depots" contract extra={{depot:x.id}} label="Accepter le dépôt"/>}
    {live&&['offered','active'].includes(x.state)&&mine&&<Action op="depot-annuler" view="depots" contract extra={{depot:x.id}} label="Retirer le dépôt"/>}
    {live&&x.state==='active'&&!mine&&<Action op="depot-acheter" view="depots" contract extra={{depot:x.id,prix:x.total_price}} label={'Acheter le lot pour '+x.total_price+' C'}/>}
    {live&&x.state==='active'&&mine&&<Qr id={x.id}/>}
   </article>
  })}</Panel>
 </>
}
function Knowledge({d,c}:{d:Desk;c:CDesk}){
 return <>
  <Panel title="Transmettre une recette ou un plan"><p>Le maître garde son savoir ; le bénéficiaire en acquiert l’édition autorisée après consentement et paiement éventuel. Le métier et la spécialisation sont revérifiés.</p>{c.production&&c.known.length>0&&d.contacts.length>0&&<Action op="savoir-proposer" view="savoirs" contract label="Proposer une transmission"><Select name="recetteEdition" label="Savoir acquis" items={c.known.map(r=>[r.id+'/'+r.edition,r.name+' · éd. '+r.edition])} required/><Select name="destinataire" label="Bénéficiaire" items={choices(d.contacts)} required/><Input name="prix" label="Prix (0 = enseignement gratuit)" type="number" value="0" required/></Action>}</Panel>
  <Panel title="Mes propositions de savoir">{!c.knowledge.length&&<Empty>Aucune transmission.</Empty>}{c.knowledge.map(r=><article className="article" key={r.id}><h3>{r.name} · {r.price} C</h3><p>{r.teacher_name} → {r.student_name} · {r.state}</p>{r.state==='offered'&&new Date(r.expires_at).getTime()>Date.now()&&<>{r.student===d.p.id&&<><Action op="savoir-accepter" view="savoirs" contract extra={{offre:r.id}} label={'Acquérir le savoir pour '+r.price+' C'}/><Action op="savoir-refuser" view="savoirs" contract extra={{offre:r.id}} label="Refuser"/></>}{r.teacher===d.p.id&&<Action op="savoir-annuler" view="savoirs" contract extra={{offre:r.id}} label="Retirer"/>}</>}</article>)}</Panel>
 </>
}
function Gazette({d,c}:{d:Desk;c:CDesk}){
 return <>
  <Panel title="Publier une annonce commerciale"><Action op="gazette-publier" view="gazette" contract label="Publier"><Select name="type" label="Nature" items={['annonce','fournisseur','enchère','découverte','financement']} required/><Input name="titre" label="Titre" required max={120}/><Area name="texte" label="Annonce" required/></Action></Panel>
  <Panel title="Gazette commerciale">{!c.news.length&&<Empty>Aucune annonce.</Empty>}{c.news.map(x=><article className="article" key={x.id} id={'annonce-'+x.id}><small>{x.kind} · {date(x.created_at)} · {x.author_name}</small><h3>{x.title}</h3><p className="prose">{x.body}</p>{x.author!==d.p.id&&<details><summary>Signalement et protection</summary><a href={reportHref('/jeu/comptoirs-affaires?vue=gazette#annonce-'+x.id)}>Signaler cette annonce</a><Form action="social" back="/jeu/comptoirs-affaires?vue=gazette" values={{operation:'bloquer-annonce',id:x.id}}><Btn quiet>Bloquer cet auteur</Btn></Form></details>}{x.author===d.p.id&&<Action op="gazette-retirer" view="gazette" contract extra={{article:x.id}} label="Retirer l’annonce"/>}</article>)}</Panel>
 </>
}
export async function BusinessPage({a,q}:{a:Actor;q:Search}){
 const db=pool()
 if(!businessEnabled()&&storefrontsEnabled()&&await economyTest(db)){
  const d=await storefrontDesk(db,a)
  return <Page title="Enseignes indépendantes">
    <nav className="actions"><a href={comptoirPath}>Annuaire commercial</a>
     {d.p.profession==='NEGOCIANT'&&<a href={businessPath}>Mon enseigne</a>}</nav>
    <Shops d={d} view={q.vue==='enseignes'||d.p.profession!=='NEGOCIANT'?'enseignes':'affaires'} selected={q.enseigne}/>
  </Page>
 }
 if(!await businessOpen(db))return <Page title="Les affaires de l’Imperium"><Panel>Le module est fermé pour recette.</Panel><a href={comptoirPath}>Retour aux Comptoirs</a></Page>
 const d=await businessDesk(db,a),view=views.some(x=>x[0]===q.vue)?q.vue:'affaires'
 const c=['contrats','depots','savoirs','gazette'].includes(view)?await contractsDesk(db,a):null
 return <Page title="Les affaires de l’Imperium" kicker="Commerce civil · V6.0"><nav className="subnav"><a href={comptoirPath}>Comptoir impérial</a>{views.map(([key,label])=><a key={key} href={href(key)} aria-current={view===key?'page':undefined}>{label}</a>)}<a href="/personnage?onglet=patrimoine">Mon patrimoine</a></nav><Panel title="Ma bourse personnelle"><strong>{d.credits} C</strong><p>Les trésoreries collectives sont indépendantes de votre bourse.</p></Panel>
 {['enseignes','affaires'].includes(view)&&<Shops d={d} view={view} selected={q.enseigne}/>}
 {view==='affaires'&&<Companies d={d}/>}
 {view==='contrats'&&c&&<Contracts d={d} c={c}/>}
 {view==='depots'&&c&&<Deposits d={d} c={c} q={q}/>}
 {view==='savoirs'&&c&&<Knowledge d={d} c={c}/>}
 {view==='gazette'&&c&&<>{await secretsOpen(db)&&<Panel title="Gazette des curiosités"><a href={secretsPath+'?vue=gazette'}>Annonces des collectionneurs et des échoppes</a></Panel>}<Gazette d={d} c={c}/></>}
 {view==='collectif'&&<CollectivePanels a={a}/>}
 {view==='creations'&&<CreationPanels a={a}/>}
 {view==='financement-collectif'&&<CompanyFinancePanels a={a}/>}
 {view==='litiges'&&<DisputePanels a={a} q={q}/>}
 {['patrimoine','financement','concessions'].includes(view)&&<PatrimoinePanels a={a} view={view}/>}
 </Page>
}
