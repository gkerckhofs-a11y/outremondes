import { pool, rows, one, type Actor } from '../lib/db'
import { foundingHouses, foundingRefs, houseLeader, launchMode, localMandates } from '../lib/feudal-v54'
import { catalogue } from '../lib/catalogue'
import { rankLabel } from '../lib/identity'
import { Btn, Empty, Form, Input, Panel, Select, type R } from './shared'
const back='/jeu/ma-maison?onglet=compagnons'
const labels:Record<string,string>={recruter:'Recruteur',hommage:'Mandataire des hommages',conseiller:'Conseiller',intendance:'Intendant',héraut:'Héraut'}
export async function LaunchPanel({a}:{a:Actor}) {
  const db=pool(),mode=await launchMode(db)
  const people=await rows(db,`SELECT a.id,a.alias,a.email FROM accounts a WHERE a.verified AND NOT a.suspended AND a.kind<>'npc'
    AND NOT EXISTS(SELECT 1 FROM people p WHERE p.account=a.id AND NOT EXISTS(SELECT FROM dynasty_roles d WHERE d.person=p.id AND d.ref=ANY($1::text[])))
    ORDER BY a.alias`,[foundingRefs])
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
      <Form action="regie-v54" back="/regie#campagne-v54" values={{operation:'duc',maison:h.id}}>
        <Select name="compte" label="Compte joueur vérifié" items={people.map(p=>[p.id,p.alias+' · '+p.email])} required/>
        <Btn>Attribuer le personnage ducal</Btn>
      </Form></details>)}</>}
  </Panel>
}
export async function HouseAdministration({a,h}:{a:Actor;h:R}) {
  const db=pool(),leader=await houseLeader(db,a,h.id)
  if(!leader) return null
  const modern=await launchMode(db)!=='legacy'
  const rank=modern ? await one(db,'SELECT * FROM house_ranks_v54 WHERE id=$1',[h.id]) : undefined
  const members=await rows(db,`SELECT p.id,p.account,p.state,p.sheet->>'nom' name,p.profession,a.alias,
    ARRAY(SELECT m.role FROM mandates m WHERE m.account=p.account AND m.scope=$1 ORDER BY m.role) roles,
    ARRAY(SELECT n.label FROM house_honours_v54 n WHERE n.house=$1 AND n.person=p.id ORDER BY n.label) honours,
    t.person IS NOT NULL leader FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN accounts a ON a.id=s.account LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL
    WHERE s.house=$1 AND a.kind<>'npc' ORDER BY name,a.alias`,[h.id])
  const journal=await rows(db,`SELECT action,reason,created_at FROM events WHERE target=$1 AND action LIKE 'v54.%' ORDER BY seq DESC LIMIT 60`,[h.id])
  return <><Panel title="Administration seigneuriale">
    {rank&&<p><strong>{rankLabel(rank.rank)}</strong> · {rank.direct} vassaux directs · {rank.direct_counts} Comtes électeurs directs{rank.renegade?' · Renégat':''}</p>}
    <p>Ces droits sont réservés au titulaire actif de votre Maison. Les distinctions internes ne donnent pas de rang nobiliaire.</p>
    <Form action="maison-v54" back={back} values={{operation:'accueil',maison:h.id}}>
      <Select name="ouvert" label="Candidatures et invitations" items={[[ 'oui','Ouvertes'],['non','Fermées']]} value={h.open?'oui':'non'} required/><Btn>Enregistrer</Btn>
    </Form>
    <p><a href="/recrutement">Traiter les candidatures et gérer les hommages</a> · <a href="/jeu/ma-maison?onglet=guerre&salon=etat-major">Nommer les officiers</a> · <a href="/jeu/fiscalite">Mandats fiscaux</a> · <a href="/jeu/ma-maison?onglet=vassalite">Vassalité</a></p>
    {!modern&&<p>Les mandats et distinctions internes sont disponibles. Les exclusions et les nouvelles règles féodales restent réservées à la campagne V5.4.</p>}
    {modern&&h.open&&<Form action="inviter" back={back} values={{maison:h.id}}>
      <Input type="email" name="email" label="Adresse du joueur (facultative)"/>
      <Select name="metier" label="Métier proposé" items={catalogue.jobs.map(j=>[j.id,j.name])} empty="Libre"/>
      <Select name="mandat" label="Mandat interne proposé" items={localMandates.map(r=>[r,labels[r]])} empty="Aucun"/>
      <Btn>Créer une invitation individuelle</Btn>
    </Form>}
  </Panel>
  <Panel title="Membres, mandats et distinctions">
    {!members.length&&<Empty>Aucun membre.</Empty>}
    {members.map(p=><details className="record" key={p.id}><summary>{p.name||p.alias} · {p.state}{p.leader?' · Seigneur':''}</summary>
      <p>{p.roles.join(' · ')||'Aucun mandat'}{p.honours.length>0?' · '+p.honours.join(' · '):''}</p>
      {p.state==='actif'&&<><Form action="maison-v54" back={back} values={{operation:'mandat',maison:h.id,compte:p.account}}>
        <Select name="role" label="Mandat" items={localMandates.map(r=>[r,labels[r]])} required/>
        <Btn choice="accorder">Accorder</Btn><Btn choice="retirer" quiet>Révoquer</Btn></Form>
        <Form action="maison-v54" back={back} values={{operation:'honneur',maison:h.id,compte:p.account}}>
          <Input name="label" label="Distinction honorifique" max={80} required/><Btn choice="accorder">Accorder</Btn><Btn choice="retirer" quiet>Retirer</Btn></Form></>}
      {modern&&!p.leader&&<Form action="maison-v54" back={back} values={{operation:'exclure',maison:h.id,compte:p.account}}>
        <Input name="motif" label="Motif communiqué au joueur" max={1000} required/>
        <label><input name="confirmer" type="checkbox" value="oui" required/> Exclure ce membre sans supprimer son personnage ni ses biens.</label>
        <Btn quiet>Exclure de la Maison</Btn></Form>}
    </details>)}
  </Panel>
  <Panel title="Journal des décisions">{journal.length?journal.map((e,i)=><p key={i}>{new Date(e.created_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} · {e.action} · {e.reason}</p>):<Empty>Aucun acte V5.4.</Empty>}</Panel></>
}
