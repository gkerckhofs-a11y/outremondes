import {SecretResearchPanels,SecretResearchOffice} from './secrets-research'
import {randomUUID} from 'node:crypto'
import {secretBannerArt,secretMerchantArt,secretObjectArt,secretShopArt} from '../lib/secrets-art'
import {notFound} from 'next/navigation'
import {allowed,pool,one,type Actor} from '../lib/db'
import {secretsDesk,secretsOfficeDesk,secretsOpen} from '../lib/secrets'
import {coordinateString,secretsOfficePath,secretsPath} from '../lib/secrets-rules'
import {Area,Btn,Empty,Form,Input,Panel,Page,Select,type Search,type R} from './shared'
import type {ReactNode} from 'react'
function ShopView({name}:{name:string}){const art=secretShopArt(name);return art?<img className="secrets-shop-art" src={art} alt={'Intérieur de '+name} width={1280} height={720} loading="lazy" decoding="async"/>:null}
function MerchantView({name,location}:{name:string;location:string}){
 const art=secretMerchantArt(name)
 return <div className="secrets-merchant">
  {art&&<img src={art} alt="" width={640} height={800} loading="lazy" decoding="async"/>}
  <p>{name} · {location}</p>
 </div>
}
function CuriosityView({name,art}:{name:string;art?:string|null}){const src=art||secretObjectArt(name);return src?<img className="secrets-object-art" src={src} alt={name} width={1000} height={1000} loading="lazy" decoding="async"/>:<div className="secrets-art-placeholder" aria-label="Illustration à intégrer">✧</div>}
const address=(r:R)=>coordinateString({sector:r.sector,bearing:r.bearing,resonance:r.resonance,orbit:r.orbit})
const date=(v:Date|string)=>new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
export function SecretAction({op,staff=false,back,extra={},children,label,confirm=false}:{op:string;staff?:boolean;back?:string;extra?:Record<string,string|number>;children?:ReactNode;label:string;confirm?:boolean}){
 return <Form action="secrets-v61" back={back||(staff?secretsOfficePath:secretsPath)} values={{operation:op,reference:randomUUID(),...extra}}>{children}{confirm&&<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label>}<Btn>{label}</Btn></Form>
}
const tabs=[['astrolabe','Astrolabe'],['echoppes','Échoppes'],['curiosites','Mes curiosités'],['carnet','Mon carnet'],['localisations','Mes localisations'],['transmissions','Commerce des informations'],['cercles','Cercles de recherche'],['expeditions','Expéditions'],['gazette','Gazette des curiosités']] as const
const href=(view:string)=>secretsPath+'?vue='+view
const proof=(label:string)=><label className="check"><input name="preuves" value="oui" type="checkbox" required/>{label}</label>
export async function SecretsPage({a,q}:{a:Actor;q:Search}){
 const db=pool()
 if(!await secretsOpen(db))return <Page title="Les Secrets d’Outreciel"><Panel>Le registre est en préparation. Aucun secret n’est encore ouvert.</Panel></Page>
 if(!await one(db,'SELECT 1 FROM pro_players WHERE account=$1',[a.id]))return <Page title="Les Secrets d’Outreciel"><Panel>Un personnage actif est nécessaire pour accéder à son Astrolabe.</Panel></Page>
 const d=await secretsDesk(db,a),view=tabs.some(x=>x[0]===q.vue)?q.vue:'astrolabe'
 return <Page title="Les Secrets d’Outreciel" kicker="Les fragments du ciel oublié" intro="Nul ciel n’est éternellement silencieux.">
  <nav className="subnav" aria-label="Les Secrets"><a href="/personnage?onglet=nexus">Mon Nexus</a>{tabs.map(([v,label])=><a key={v} href={href(v)} aria-current={v===view?'page':undefined}>{label}</a>)}<a href="/jeu/comptoirs-imperium">Les Comptoirs</a></nav>
  {view==='astrolabe'&&<Panel title="L’Astrolabe · Identification stellaire">
    <p>Reconstituez les coordonnées. L’Astrolabe vérifie uniquement leur concordance complète. Gratuit, sans dépense d’Aura, sans obligation de posséder les objets.</p>
    <div className="secrets-terminal">
    <img className="secrets-shop-art" src={secretBannerArt.astrolabe} alt="" width={1280} height={720} decoding="async"/>
    <SecretAction op="localiser" back={href('astrolabe')} label="Interroger les registres stellaires">
      <div className="secrets-coordinates"><Input name="secteur" label="Secteur" max={4} auto="off" placeholder="XXXX" required/><Input name="relevement" label="Relèvement" max={4} auto="off" placeholder="XXXX" required/><Input name="resonance" label="Résonance" max={4} auto="off" placeholder="XXXX" required/><Input name="orbite" label="Orbite" max={2} auto="off" placeholder="00" required/></div>
    </SecretAction></div>
    <p>Une concordance est inscrite dans votre registre privé. Elle ne donne aucun droit sur le monde, aucune récompense et aucune route ouverte.</p>
    <a href={href('localisations')}>Consulter mes localisations</a>
  </Panel>}
  {view==='echoppes'&&<>
    <Panel title="Les Échoppes de l’Imperium">
     <img className="secrets-shop-art secrets-collection-art" src={secretBannerArt.secrets} alt="" width={1280} height={720} decoding="async"/>
     <p>Des marchandises dont la valeur réelle demeure parfois inconnue. Les arrivages sont administrés par la Régie.</p><p><strong>{d.credits} C</strong> disponibles · Un exemplaire par référence et par arrivage, dans toutes les échoppes.</p>{!d.trading&&<p>Les achats ne sont pas ouverts pendant le cycle actuel.</p>}</Panel>
    <div className="secrets-shops">{d.shops.map(s=><article key={s.id} className="panel"><ShopView name={s.name}/><h2>{s.name}</h2><MerchantView name={s.proprietor} location={s.location}/><p><em>« {s.motto} »</em></p><p>{s.biography}</p><p>{s.specialty}</p><hr/>
      {!d.offers.some(o=>o.shop===s.id)&&<Empty>Aucune marchandise disponible actuellement.</Empty>}
      {d.offers.filter(o=>o.shop===s.id).map(o=><div key={o.id} className="article">
       <CuriosityView name={o.name} art={o.illustration}/>
       <h3>{o.name} · {o.price} C</h3><p>{o.description}</p>{o.acquired?<p>Vous avez déjà acquis cette référence lors de cet arrivage.</p>:d.trading&&<SecretAction op="acheter" back={href('echoppes')} extra={{lot:o.id,prix:o.price}} confirm label={'Acheter pour '+o.price+' C'}/>}
      </div>)}
    </article>)}</div>
  </>}
  {view==='curiosites'&&<Panel title="Mes curiosités"><p>Ces inscriptions sont privées. Vous pouvez les conserver dans votre carnet avant de céder votre objet.</p>{!d.items.length&&<Empty>Aucune curiosité accessible dans vos possessions.</Empty>}{d.items.map(i=><article key={i.item+'-'+i.clue+'-'+i.version} className="article"><h3>{i.name}</h3><CuriosityView name={i.name} art={i.illustration}/><p><strong>{i.title}</strong></p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{i.body}</p><SecretAction op="transcrire" back={href('curiosites')} extra={{objet:i.item,indice:i.clue,version:i.version}} label="Conserver cette inscription"/></article>)}</Panel>}
  {view==='carnet'&&<>
    <Panel title="Mon carnet des secrets"><SecretAction op="noter" back={href('carnet')} label="Conserver la note"><Input name="titre" label="Titre" max={140} required/><Area name="texte" label="Note personnelle" rows={6} max={12000} required/></SecretAction></Panel>
    <Panel title="Documents conservés">{!d.notes.length&&<Empty>Votre carnet est vide.</Empty>}{d.notes.map(n=><article key={n.id} className="article"><h3>{n.title}</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{n.body}</p><small>{date(n.created_at)}</small></article>)}</Panel>
  </>}
  {view==='localisations'&&<Panel title="Mes localisations confidentielles"><p>Les autres personnes ayant localisé une destination ne vous sont pas révélées. La reconnaissance officielle relève du processus d’expédition.</p>{!d.locations.length&&<Empty>Aucune concordance conservée.</Empty>}{d.locations.map(l=><article key={l.id} className="article"><h3>{address(l)}</h3><p>{l.status==='localisé'?'Signal localisé · corps planétaire non répertorié':'Signal archivé ou momentanément indisponible'} · {date(l.created_at)}</p><a href="/jeu/professions?vue=expeditions">Consulter le bureau des Explorateurs</a></article>)}</Panel>}
  {['transmissions','cercles','expeditions','gazette'].includes(view)&&<SecretResearchPanels a={a} view={view} notes={d.notes} locations={d.locations}/>}
 </Page>
}
export async function SecretsOffice({a,q}:{a:Actor;q:Search}){
 const db=pool();if(!await allowed(db,a,'régie'))notFound()
 if(!await secretsOpen(db))return <Page title="Registre des Secrets"><Panel>Module fermé pour recette.</Panel></Page>
 const d=await secretsOfficeDesk(db,a)
 const sections=[['tableau','Observatoire'],['import','Import privé'],['destinations','Destinations'],['mysteres','Mystères et indices'],['objets','Objets et réserves'],['arrivages','Arrivages'],['expeditions','Demandes d’expédition'],['gazette','Gazette']] as const
 const v=sections.some(x=>x[0]===q.vue)?q.vue:'tableau',back=secretsOfficePath+'?vue='+v
 const action=(op:string,extra:Record<string,string|number>,label:string,children?:ReactNode)=><SecretAction staff op={op} extra={extra} label={label} back={back}>{children}</SecretAction>
 return <Page title="Registre des Secrets" kicker="Régie uniquement · V6.1" intro="Données confidentielles. Ne jamais copier les solutions dans des médias ou livres publics.">
 <nav className="subnav" aria-label="Registre des Secrets"><a href="/regie/comptoirs-imperium">Comptoirs</a>{sections.map(([key,label])=><a key={key} href={secretsOfficePath+'?vue='+key} aria-current={key===v?'page':undefined}>{label}</a>)}</nav>
 {v==='tableau'&&<>
  <Panel title="État du registre"><p>{d.destinations.length} destination(s) · {d.mysteries.length} mystère(s) · {d.objects.length} référence(s) · {d.shops.length} échoppe(s).</p><p>{d.objects.reduce((sum,o)=>sum+o.cap,0)} exemplaires potentiels · {d.dispersion.length} exemplaires attribués · {d.locations.length} localisations.</p><p>Un exemplaire ne mesure pas toutes les connaissances transmises hors application.</p></Panel>
  <Panel title="Dispersion confidentielle">{!d.dispersion.length&&<Empty>Aucun exemplaire émis.</Empty>}{d.dispersion.map(x=><p key={x.item}>{x.ref} · {x.name} · {x.company?'Compagnie '+x.company:x.holder} · {x.status}</p>)}</Panel>
  <Panel title="Localisations enregistrées">{d.locations.map((l,i)=><p key={l.ref+'-'+i}>{l.ref} · {l.person} · {date(l.created_at)}</p>)}</Panel>
 </>}
 {v==='import'&&<Panel title="Importer un dossier de préparation"><p>Format JSON V6.1. L’import crée des brouillons ; aucune destination ni marchandise n’est activée. Les nouvelles références et versions doivent être uniques. Conservez ce dossier hors des sources publiques.</p><Form action="secrets-v61" multipart back={back} values={{operation:'importer',reference:randomUUID()}}><label>Fichier JSON confidentiel<input type="file" name="archive" accept=".json,application/json"/></label><Area name="dossier" label="Ou coller le contenu du dossier (un seul mode d’import)" rows={8} max={500000}/><Btn>Importer les brouillons</Btn></Form></Panel>}
 {v==='destinations'&&<Panel title="Destinations de l’Atlas">{!d.destinations.length&&<Empty>Importez un registre privé.</Empty>}{d.destinations.map(x=><details key={x.id} className="record"><summary>{x.ref} · {x.name} ({x.system_name}) · {x.state}{x.reserve?' · Réserve':''}</summary><p>{address(x)} · {x.world}</p><p>{x.eligible?'Éligible selon la visibilité actuelle (préflight final à l’activation).':'Monde déjà connu ou indisponible.'}</p>{!x.reserve&&x.state!=='active'&&x.eligible&&action('activer-destination',{destination:x.id},'Activer cette destination',proof('J’ai vérifié le registre vivant, les droits et la solution.'))}{x.state==='active'&&action('suspendre-destination',{destination:x.id},'Suspendre les concordances')}</details>)}</Panel>}
 {v==='mysteres'&&<>
  <Panel title="Mystères et solutions">{d.mysteries.map(m=><details className="record" key={m.id}><summary>{m.ref} · {m.title} · {m.state}</summary><p>{m.destination_ref} · {m.family} · {m.difficulty}</p><h3>Solution</h3><p style={{whiteSpace:'pre-wrap'}}>{m.solution}</p><h3>Rapprochement</h3><p>{m.links}</p><h3>Aventure</h3><p style={{whiteSpace:'pre-wrap'}}>{m.adventure}</p>{m.state==='draft'&&action('valider-mystere',{mystere:m.id},'Valider ce mystère',proof('Les inscriptions, la solution et les pistes de secours ont été vérifiées.'))}</details>)}</Panel>
  <Panel title="Indices versionnés">{d.clues.map(c=><details className="record" key={c.ref+'-'+c.version}><summary>{c.ref} · v{c.version} · {c.title}</summary><p style={{whiteSpace:'pre-wrap'}}>{c.body}</p><p>Expertise : {c.analysis||'—'}</p><p>Secours : {c.fallback||'—'}</p>{(c.fallback||c.analysis)&&d.people.length>0&&action('indice-attribuer',{indice:c.id,version:c.version},'Confier un document alternatif',<><Select name="personnage" label="Destinataire" items={d.people.map(p=>[p.id,p.name])} required/><Select name="type" label="Nature" items={[...(c.fallback?[['secours','Transcription de secours'] as [string,string]]:[]),...(c.analysis?[['expertise','Expertise attestée'] as [string,string]]:[])]} required/><Area name="motif" label="Acte et motif narratif" required/></>)}</details>)}</Panel>
 </>}
 {v==='objets'&&<Panel title="Références et réserves">{d.objects.map(o=><details key={o.model} className="record"><summary>{o.ref} · {o.name} · {o.state}</summary><p>{o.cap} copies autorisées · {o.allocated} engagées dans les arrivages · {o.granted} attribuées par la Régie · {o.cap-o.allocated-o.granted} en réserve non engagée</p>{o.state==='draft'&&action('valider-objet',{modele:o.model},'Valider la référence')}{action('ajuster-plafond',{modele:o.model},'Ajuster le plafond',<><Input name="quantite" label="Nouveau plafond" type="number" value={String(o.cap)} required/><Area name="motif" label="Motif de la modification" required/></>)}{o.state==='validated'&&o.cap>o.allocated+o.granted&&d.people.length>0&&action('attribuer-reserve',{modele:o.model},'Attribuer une copie de réserve',<><Select name="personnage" label="Destinataire" items={d.people.map(p=>[p.id,p.name])} required/><Area name="motif" label="Preuve ou motif narratif" required/></>)}</details>)}</Panel>}
 {v==='arrivages'&&<Panel title="Arrivages">{d.arrivals.map(r=><details className="record" key={r.id}><summary>{r.title} · {r.state} · {r.sold}/{r.quantity} vendu(s)</summary><p>{r.notice}</p>{r.scheduled_at&&<p>Date proposée : {date(r.scheduled_at)} (libération manuelle possible).</p>}{r.state==='draft'&&<>{action('liberer-arrivage',{arrivage:r.id},'Libérer les marchandises')}{action('programmer-arrivage',{arrivage:r.id},'Autoriser la libération programmée',<><Input name="date" label="Date ISO avec fuseau (ex. 2027-01-15T18:00+01:00)" required/><p>Exécutée par la maintenance lorsque le dossier reste valide.</p></>)}</>}{['draft','released'].includes(r.state)&&action('fermer-arrivage',{arrivage:r.id},r.state==='draft'?'Annuler le brouillon':'Fermer l’arrivage')}</details>)}</Panel>}
  {['expeditions','gazette'].includes(v)&&<SecretResearchOffice a={a} view={v}/>}
 </Page>
}
