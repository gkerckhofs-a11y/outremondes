import { pool, rows, one, type Actor } from '../lib/db'
import { foundingHouses, houseAdministrator, houseLeader, launchMode, localMandates } from '../lib/feudal-v54'
import { administrationHref } from '../lib/palace-routes'
import { catalogue } from '../lib/catalogue'
import { rankLabel } from '../lib/identity'
import { Btn, Empty, Form, Input, Panel, Select, type R } from './shared'
const labels:Record<string,string>={recruter:'Recruteur',hommage:'Mandataire des hommages',conseiller:'Conseiller',intendance:'Intendant',héraut:'Héraut','administration-maison':'Administration de la Maison','casting-maison':'Casting de la Maison'}
export async function LaunchPanel({a}:{a:Actor}) {
  const db=pool(),mode=await launchMode(db)
  const houses=await rows(db,`SELECT h.id,h.name,p.sheet->>'nom' name_duke,a.alias FROM houses h LEFT JOIN titles t ON t.house=h.id AND t.ended_at IS NULL
    LEFT JOIN people p ON p.id=t.person LEFT JOIN accounts a ON a.id=p.account WHERE h.id=ANY($1::text[]) ORDER BY h.name`,[foundingHouses])
  return <Panel title="Campagne fondatrice · V5.4">
    <p>Mode actuel : {mode==='legacy'?'Parcours historique':mode==='fondateurs'?'Campagne des six duchés':'Campagne publique'}. Le changement ouvre les inscriptions sans liste préalable et active les nouveaux rangs.</p>
    <Form action="regie-v54" back="/regie#campagne-v54" values={{operation:'mode'}}>
      <Select name="mode" label="Phase" items={mode==='public'?[['public','Ouverture publique']]:[['fondateurs','Campagne fondatrice'],['public','Ouverture publique']]} value={mode==='legacy'?'fondateurs':mode} required/>
      <Btn>Appliquer la phase</Btn>
    </Form>
    {mode!=='legacy'&&<><h3>Les six duchés</h3>{houses.map(h=><details key={h.id} className="record"><summary>{h.name} · {h.alias||'À attribuer'}</summary>
      {h.name_duke&&<p>Personnage : {h.name_duke}</p>}
      <p><a className="button" href={'/regie/casting?vue=couronne&maison='+encodeURIComponent(h.id)+'#attribution-directe'}>Choisir le personnage et son interprète</a></p>
      </details>)}</>}
  </Panel>
}
export async function HouseAdministration({a,h,section='mandats'}:{a:Actor;h:R;section?:string}) {
  const db=pool(),leader=await houseLeader(db,a,h.id)
  if(!leader && !await houseAdministrator(db,a,h.id)) return null
  const back=administrationHref(section)
  const modern=await launchMode(db)!=='legacy'
  const rank=modern ? await one(db,'SELECT * FROM house_ranks_v54 WHERE id=$1',[h.id]) : undefined
  const members=await rows(db,`SELECT p.id,p.account,p.state,p.published,p.sheet->>'nom' name,p.profession,a.alias,
    ARRAY(SELECT m.role FROM mandates m WHERE m.account=p.account AND m.scope=$1 ORDER BY m.role) roles,
    ARRAY(SELECT n.label FROM house_honours_v54 n WHERE n.house=$1 AND n.person=p.id ORDER BY n.label) honours,
    t.person IS NOT NULL leader FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN accounts a ON a.id=s.account LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL
    WHERE s.house=$1 AND a.kind<>'npc' ORDER BY name,a.alias`,[h.id])
  const journal=await rows(db,`SELECT action,reason,created_at FROM events WHERE target=$1 AND action LIKE 'v54.%' ORDER BY seq DESC LIMIT 60`,[h.id])
  return <>{section==='recrutement'&&<Panel title="Administration seigneuriale">
    {rank&&<p><strong>{rankLabel(rank.rank)}</strong> · {rank.direct} vassaux directs · {rank.direct_counts} Comtes électeurs directs{rank.renegade?' · Renégat':''}</p>}
    <p>Le titulaire actif et l’administrateur désigné par la Régie gèrent l’accueil, les mandats internes et les distinctions.</p>
    <Form action="maison-v54" back={back} values={{operation:'accueil',maison:h.id}}>
      <Select name="ouvert" label="Candidatures et invitations" items={[[ 'oui','Ouvertes'],['non','Fermées']]} value={h.open?'oui':'non'} required/><Btn>Enregistrer</Btn>
    </Form>
    <p><a href="/recrutement">Traiter les candidatures et gérer les hommages</a> · <a href="/jeu/ma-maison?onglet=guerre&salon=etat-major">Nommer les officiers</a> · <a href="/jeu/fiscalite">Mandats fiscaux</a> · <a href="/jeu/ma-maison?onglet=vassalite">Vassalité</a></p>
    {!modern&&<p>Les mandats et distinctions internes sont disponibles. Les exclusions et les nouvelles règles féodales restent réservées à la campagne V5.4.</p>}
    {modern&&h.open&&<Form action="inviter" back={back} values={{maison:h.id}}>
      <Input type="email" name="email" label="Adresse du joueur (facultative)"/>
      <Select name="metier" label="Métier proposé" items={catalogue.jobs.map(j=>[j.id,j.name])} empty="Libre"/>
      {leader&&<Select name="mandat" label="Mandat interne proposé" items={localMandates.map(r=>[r,labels[r]])} empty="Aucun"/>}
      <Btn>Créer une invitation individuelle</Btn>
    </Form>}
  </Panel>}
  {section==='mandats'&&<Panel title="Membres, mandats et distinctions"><p>Les mandats donnent des droits de gestion. Les distinctions sont honorifiques et ne confèrent pas automatiquement de nouvelles permissions.</p>
    {!members.length&&<Empty>Aucun membre.</Empty>}
    {members.map(p=><details className="record palace-member-dossier" key={p.id}><summary>{p.name||p.alias} · {p.state}{p.leader?' · Seigneur':''}</summary>
      {p.state==='actif' ? (p.published&&h.listed?<p><a href={'/personnages/'+p.id}>Voir la fiche publique</a></p>:<p>Fiche non publiée.</p>):<p>Rattachement enregistré. Les mandats seront disponibles après activation du personnage.</p>}
      <p>{p.roles.map((r:string)=>labels[r]??r).join(' · ')||'Aucun mandat'}{p.honours.length>0?' · '+p.honours.join(' · '):''}</p>
      {p.state==='actif'&&<><Form action="maison-v54" back={back} values={{operation:'mandat',maison:h.id,compte:p.account}}>
        <Select name="role" label="Mandat" items={localMandates.filter(r=>leader||r!=='hommage').map(r=>[r,labels[r]])} required/>
        <Btn choice="accorder">Accorder</Btn><Btn choice="retirer" quiet>Révoquer</Btn></Form>
        <Form action="maison-v54" back={back} values={{operation:'honneur',maison:h.id,compte:p.account}}>
          <Input name="label" label="Distinction honorifique" max={80} required/><Btn choice="accorder">Accorder</Btn><Btn choice="retirer" quiet>Retirer</Btn></Form></>}
      {modern&&leader&&!p.leader&&<details className="palace-danger"><summary>Exclusion de la Maison</summary><Form action="maison-v54" back={back} values={{operation:'exclure',maison:h.id,compte:p.account}}>
        <Input name="motif" label="Motif communiqué au joueur" max={1000} required/>
        <label><input name="confirmer" type="checkbox" value="oui" required/> Exclure ce membre sans supprimer son personnage ni ses biens.</label>
        <Btn quiet>Exclure de la Maison</Btn></Form></details>}
    </details>)}
  </Panel>}
  {section==='journal'&&<Panel title="Journal des décisions">{journal.length?journal.map((e,i)=><p key={i}>{new Date(e.created_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} · {e.action} · {e.reason}</p>):<Empty>Aucun acte V5.4.</Empty>}</Panel>}
  {section==='preferences'&&<p>Les préférences de l’annuaire et l’ouverture des candidatures restent contrôlées par les autorisations existantes.</p>}</>
}
