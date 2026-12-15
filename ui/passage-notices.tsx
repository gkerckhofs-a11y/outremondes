import { randomUUID } from 'node:crypto'
import { passageNoticeDesk, passageOfficePath } from '../lib/passage-notices'
import { pool, type Actor } from '../lib/db'
import { Area, Btn, Empty, Form, LinkBtn, Page, Panel, Select, type Search } from './shared'
export async function PassageOffice({a,q}:{a:Actor;q:Search}){
 const desk=await passageNoticeDesk(pool(),a,q.depart,q.destination)
 const source=desk?.worlds.find(w=>w.id===q.depart),target=desk?.worlds.find(w=>w.id===q.destination)
 const options=desk?.worlds.map((w):[string,string]=>[w.id,w.name+' · '+w.system])??[]
 return <Page title="Bureau des Passeurs" kicker="Portes du Ciel"
   intro="Préparez une traversée, annoncez un itinéraire et vérifiez les liaisons homologuées.">
  <nav className="actions"><LinkBtn href="/jeu/voyages">Mes voyages personnels</LinkBtn><LinkBtn href="/atlas/reseau" quiet>Réseau des Portes</LinkBtn></nav>
  {!desk?<Panel><Empty>Un personnage actif est nécessaire.</Empty></Panel>:<>
   <Panel title="Planification des traversées">
    <p>Un avis est une proposition de voyage RP, publique ou envoyée à un personnage précis. Il ne réserve aucun billet, ne déplace personne et ne fixe pas de départ automatique. Chaque voyageur doit se trouver au monde de départ et confirmer son propre voyage avec le tarif du cycle.</p>
    {desk.mayPublish?(desk.cycle!==null?<><form className="form" method="get" action="/jeu/voyages">
     <input type="hidden" name="vue" value="passeurs"/>
     <Select name="depart" label="Monde de départ" value={source?.id} items={options} required/>
     <Select name="destination" label="Monde d’arrivée" value={target?.id} items={options} required/>
     <Btn>Comparer les itinéraires</Btn>
    </form>
    {source&&target&&(desk.routes.length?desk.routes.map(r=><article className="pro-card" key={r.key}>
     <h3>{source.name} → {target.name}</h3>
     <p>{r.systems.map(s=>s.name).join(' → ')} · {r.fare} C · {r.minutes} min par personnage (estimation actuelle)</p>
     <Form action="avis-passage" back={passageOfficePath} values={{operation:'publier',id:randomUUID(),cycle:desk.cycle!,origine:source.id,destination:target.id,itineraire:r.key}}>
      <Select name="diffusion" label="Diffusion de l’avis" items={[["public","Public en jeu"],["invitation","Sur invitation"]]} value="public" required empty={null}/>
      <Select name="destinataire" label="Destinataire (uniquement sur invitation)" items={desk.recipients.map(p=>[p.id,p.name])} empty="Sans destinataire"/>
      <Area name="note" label="Message ou rendez-vous RP (facultatif)" max={1000}/>
      <label><input type="checkbox" name="confirmer" value="oui" required/> Je confirme la diffusion indiquée. Aucun voyage n’est réservé.</label>
      <Btn>Diffuser l’avis de traversée</Btn>
     </Form>
    </article>):<Empty>Aucune traversée accessible entre ces deux mondes.</Empty>)}</>:<Empty>Les réservations civiles sont fermées pour ce cycle.</Empty>):<p>La diffusion est réservée aux Navigateurs-passeurs qui possèdent Navigation. La consultation des avis et les voyages restent accessibles selon les droits habituels.</p>}
   </Panel>
   <Panel title="Avis de traversée">
    {desk.notices.length?desk.notices.map(n=><article className="article" key={n.id}>
     <h3>{n.origin} → {n.destination}</h3>
     <p className="meta">{n.author} · {n.invitation?'Sur invitation':'Public en jeu'} · {n.live?'Avis disponible':n.withdrawn?'Retiré':'Avis clos ou indisponible'} · cycle {n.cycle}</p>
     {n.route&&<p>{n.route.systems.map(s=>s.name).join(' → ')} · {n.route.fare} C · {n.route.minutes} min</p>}
     {n.recipientName&&<p>Invitation destinée à {n.recipientName}</p>}
     {n.note&&<p style={{whiteSpace:'pre-wrap'}}>{n.note}</p>}
     {n.travelHref?<LinkBtn href={n.travelHref}>Consulter et réserver mon propre voyage</LinkBtn>:n.live&&<p>Votre personnage doit rejoindre le monde de départ pour emprunter cette liaison.</p>}
     {n.own&&!n.withdrawn&&<Form action="avis-passage" back={passageOfficePath} values={{operation:'retirer',id:n.id}}><Btn quiet>Retirer cet avis</Btn></Form>}
    </article>):<Empty>Aucun avis de traversée accessible.</Empty>}
   </Panel>
   <Panel title="Homologations des liaisons">
    <p>La compétence Navigation ne confère pas le mandat de passage. Seuls les Passeurs habilités ou la Régie peuvent ouvrir une liaison éligible dans le registre des Marches.</p>
    {desk.orbitalPermits&&<p><LinkBtn href="/jeu/flottilles" quiet>Gérer les autorisations de passage des flottilles</LinkBtn></p>}
    {desk.attest?(desk.pending.length?desk.pending.map(p=><article className="article" key={p.a+'|'+p.b}>
     <h3>{p.a} ↔ {p.b}</h3>
     <Form action="homologuer-porte" back={passageOfficePath} values={{depart:p.a,arrivee:p.b}}>
      <label><input type="checkbox" name="confirmer" value="oui" required/> Confirmer l’homologation de cette liaison.</label><Btn>Homologuer</Btn>
     </Form>
    </article>):<Empty>Aucune liaison en attente d’homologation.</Empty>):<p>Vous n’avez pas le mandat d’homologation. Le réseau homologué est consultable dans l’Atlas.</p>}
   </Panel>
  </>}
 </Page>
}
