import {randomUUID} from 'node:crypto'
import {pool,type Actor} from '../lib/db'
import {researchDesk,researchOffice} from '../lib/secrets-social'
import {coordinateString,secretsOfficePath,secretsPath} from '../lib/secrets-rules'
import {Area,Btn,Empty,Form,Input,Panel,Select,type R} from './shared'
import type {ReactNode} from 'react'
const href=(v:string)=>secretsPath+'?vue='+v
const date=(v:Date|string)=>new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
const address=(r:R)=>coordinateString({sector:r.sector,bearing:r.bearing,resonance:r.resonance,orbit:r.orbit})
function Action({op,view,staff=false,extra={},children,label,confirm=false}:{op:string;view:string;staff?:boolean;extra?:Record<string,string|number>;children?:ReactNode;label:string;confirm?:boolean}){
 return <Form action="secrets-v61" back={(staff?secretsOfficePath:secretsPath)+'?vue='+view} values={{operation:op,reference:randomUUID(),...extra}}>{children}{confirm&&<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label>}<Btn>{label}</Btn></Form>
}
const textStyle={whiteSpace:'pre-wrap',overflowWrap:'anywhere'} as const
const choices=(people:{id:string;name:string}[])=>people.map(p=>[p.id,p.name] as [string,string])
export async function SecretResearchPanels({a,view,notes,locations}:{a:Actor;view:string;notes:R[];locations:R[]}){
 const d=await researchDesk(pool(),a)
 if(view==='transmissions')return <>
  <Panel title="Transmettre une copie de document"><p>Vous conservez votre propre note. Le destinataire ne voit que votre présentation et le prix avant son acceptation ; aucun crédit n’est réservé ni prélevé avant l’accord. Le contenu exact transmis est figé au moment de la proposition.</p>
   {notes.length>0&&d.contacts.length>0?<Action op="document-proposer" view={view} label="Proposer une transmission" confirm><Select name="note" label="Document de votre carnet" items={notes.map(n=>[n.id,n.title])} required/><Select name="personnage" label="Destinataire" items={choices(d.contacts)} required/><Area name="presentation" label="Présentation visible avant acceptation (ne dévoilez pas votre secret)" max={400}/><Input name="prix" label="Prix en crédits (0 = don)" type="number" value="0" required/></Action>:<Empty>Conservez une note et choisissez un contact pour commencer.</Empty>}
  </Panel>
  <Panel title="Propositions reçues et envoyées">{!d.offers.length&&<Empty>Aucune transmission proposée.</Empty>}{d.offers.map(o=>{const live=o.state==='offered'&&new Date(o.expires_at).getTime()>Date.now();return <article key={o.id} className="article"><h3>{o.sender_name} → {o.recipient_name} · {o.price} C</h3><p>{o.pitch||'Document confidentiel'} · {live?'En attente':o.state==='offered'?'Échu':o.state}</p>{live&&o.recipient===d.p.id&&<><Action op="document-accepter" view={view} extra={{offre:o.id,prix:o.price}} confirm label={o.price?'Accepter et payer '+o.price+' C':'Accepter gratuitement'}/><Action op="document-refuser" view={view} extra={{offre:o.id}} label="Refuser"/></>}{live&&o.sender===d.p.id&&<Action op="document-annuler" view={view} extra={{offre:o.id}} label="Retirer l’offre"/>}</article>})}</Panel>
 </>
 if(view==='cercles')return <>
  <Panel title="Créer un cercle de recherche"><p>Le carnet privé de chaque membre reste séparé. Seuls les documents explicitement partagés rejoignent le cercle. Ils seront visibles par les membres actuels et futurs qui ont accepté l’invitation ; une copie déjà sauvegardée ne peut pas être reprise.</p><Action op="cercle-creer" view={view} label="Fonder un cercle"><Input name="nom" label="Nom" required max={120}/><Area name="description" label="Objet du cercle" max={1000}/></Action></Panel>
  {d.circles.map(c=><Panel key={c.id} title={c.name}><p>{c.description} · Fondateur : {c.founder_name}</p>{c.membership==='invited'?<><p>Invitation à rejoindre le cercle.</p><Action op="cercle-accepter" view={view} extra={{cercle:c.id}} label="Accepter"/><Action op="cercle-refuser" view={view} extra={{cercle:c.id}} label="Refuser"/></>:<>
   <h3>Membres</h3>{d.members.filter(m=>m.circle===c.id).map(m=><div key={m.person}><p>{m.name} · {m.state==='accepted'?'Membre':'Invité'}</p>{c.founder===d.p.id&&m.person!==d.p.id&&<Action op="cercle-retirer" view={view} extra={{cercle:c.id,personnage:m.person}} label="Retirer du cercle"/>}</div>)}
   {c.founder===d.p.id&&d.contacts.length>0&&<Action op="cercle-inviter" view={view} extra={{cercle:c.id}} label="Inviter un personnage"><Select name="personnage" label="Invité" items={choices(d.contacts)} required/></Action>}
   <h3>Documents partagés</h3>{d.documents.filter(x=>x.circle===c.id).map(x=><article key={x.id} className="article"><h4>{x.title}</h4><p style={textStyle}>{x.body}</p><Action op="cercle-copier" view={view} extra={{cercle:c.id,document:x.id}} label="Conserver une copie personnelle"/></article>)}
   {notes.length>0&&<Action op="cercle-partager" view={view} extra={{cercle:c.id}} label="Partager avec les membres actuels et futurs" confirm><Select name="note" label="Document" items={notes.map(n=>[n.id,n.title])} required/></Action>}
   {c.founder===d.p.id?<Action op="cercle-archiver" view={view} extra={{cercle:c.id}} confirm label="Archiver le cercle"/>:<Action op="cercle-quitter" view={view} extra={{cercle:c.id}} label="Quitter le cercle"/>}</>}</Panel>)}
 </>
 if(view==='gazette')return <>
  <Panel title="Gazette des curiosités"><p>Les annonces sont volontaires. Il n’existe pas de liste publique des détenteurs de fragments.</p><Action op="gazette-publier" view={view} label="Publier mon annonce"><Input name="titre" label="Titre" max={120} required/><Area name="texte" label="Annonce publique aux personnages" max={1500} required/></Action></Panel>
  <Panel title="Avis des échoppes">{d.notices.map(n=><article key={n.id} className="article"><h3>{n.title}</h3><p>{n.notice}</p><small>{date(n.released_at)}</small></article>)}</Panel>
  <Panel title="Avis des collectionneurs">{!d.news.length&&<Empty>Aucune annonce.</Empty>}{d.news.map(n=><article key={n.id} className="article"><h3>{n.title}</h3><p>{n.author_name} · {date(n.created_at)}</p><p style={textStyle}>{n.body}</p>{n.author===d.p.id&&<Action op="gazette-retirer" view={view} extra={{article:n.id}} label="Retirer cette annonce"/>}</article>)}</Panel>
 </>
 return <Panel title="Préparer une expédition à partir d’une localisation">
  <p>Un explorateur habilité accepte votre invitation. La Régie prépare ensuite une piste dans le bureau des Explorateurs existant. Ni la route ni l’expédition ni la récompense ne sont créées par la seule concordance.</p>
  {locations.filter(l=>l.status==='localisé').length>0&&d.explorers.length>0&&<Action op="expedition-inviter" view={view} label="Transmettre la localisation et demander une piste" confirm><Select name="localisation" label="Localisation personnelle" items={locations.filter(l=>l.status==='localisé').map(l=>[l.id,address(l)])} required/><Select name="explorateur" label="Explorateur" items={choices(d.explorers)} required/><Area name="message" label="Message confidentiel" max={1000}/></Action>}
  {!d.requests.length&&<Empty>Aucune demande d’expédition.</Empty>}{d.requests.map(r=><article key={r.id} className="article"><h3>{address(r)} · {r.state}</h3><p>{r.requester_name} → {r.explorer_name}</p><p>{r.message}</p>{r.state==='invited'&&r.explorer===d.p.id&&<><Action op="expedition-accepter" view={view} extra={{demande:r.id}} label="Accepter la préparation"/><Action op="expedition-refuser" view={view} extra={{demande:r.id}} label="Refuser"/></>}{['invited','submitted'].includes(r.state)&&<Action op="expedition-annuler" view={view} extra={{demande:r.id}} label="Retirer la demande"/>}{r.state==='prepared'&&r.explorer===d.p.id&&<a href="/jeu/professions?vue=exploration">Retrouver ma piste au bureau des Explorateurs</a>}</article>)}
 </Panel>
}
export async function SecretResearchOffice({a,view}:{a:Actor;view:string}){
 const d=await researchOffice(pool(),a)
 if(view==='gazette')return <Panel title="Modération de la Gazette des curiosités">{d.news.map(n=><article key={n.id} className="article"><h3>{n.title}</h3><p>{n.author_name}</p><p style={textStyle}>{n.body}</p><Action op="gazette-moderer" staff view={view} extra={{article:n.id}} label="Retirer l’annonce"/></article>)}</Panel>
 return <Panel title="Demandes confidentielles d’expédition">{!d.requests.length&&<Empty>Aucune demande.</Empty>}{d.requests.map(r=><article key={r.id} className="article"><h3>{r.ref} · {r.world_name} · {r.state}</h3><p>{r.requester_name} → {r.explorer_name}</p><p>{r.message}</p><p style={textStyle}>{r.adventure}</p>{r.state==='submitted'&&<Action staff op="expedition-preparer" view={view} extra={{demande:r.id}} label="Préparer et confier la piste canonique"><Input name="titre" label="Titre privé de la piste" max={180} required/><Area name="indice" label="Brief transmis à l’explorateur" max={1000} required/>{[1,2,3].map(n=><Area key={n} name={'degre'+n} label={'Révélation ou étape '+n} max={1200} required/>)}<label className="check"><input type="checkbox" name="preuves" value="oui" required/>J’ai vérifié la localisation, le consentement, le canon et la matière de jeu.</label></Action>}</article>)}</Panel>
}
