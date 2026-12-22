import {houseDecisions} from '../lib/house-decisions'
import {sheetStatus} from '../lib/activation'
import { opening } from '../lib/prelaunch'
import { pool, rows, one, type Actor } from '../lib/db'
import { foundingHouses, houseAdministrator, houseLeader, launchMode, localMandates } from '../lib/feudal-v54'
import { administrationHref, governmentHref, nominationHref, diplomaticCredentialsPath, warHref } from '../lib/palace-routes'
import { catalogue } from '../lib/catalogue'
import { rankLabel } from '../lib/identity'
import { Btn, Empty, Form, Input, Panel, Select, type R,type Search } from './shared'
import { activeHouseMemberSql, effectiveMandatesSql, isLocalMandate, mandateTitle } from '../lib/house-mandates'
import {commands,financeOffices} from '../lib/house-government'
import {ServiceDuties,FinanceNominations} from './house-functions'
import {canConvene} from '../lib/politics'
import {representative} from '../lib/representation'
import {NominationFields,type Nominee} from './house-nominations'

export async function LaunchPanel({a}:{a:Actor}) {
  const db=pool(),mode=await launchMode(db)
  const gates=await opening(db)
  const totals=await one(db,`SELECT (SELECT count(*) FROM accounts WHERE kind='player') joueurs,
    count(*) FILTER(WHERE p.state='actif') actifs,count(*) FILTER(WHERE p.state='brouillon') brouillons,
    (SELECT count(*) FROM houses WHERE state IN ('projet','soumis','correction')) projets,
    (SELECT count(*) FROM applications WHERE state='envoyée') demandes,
    (SELECT count(*) FROM support WHERE reply IS NULL) retours,
    (SELECT count(DISTINCT actor) FROM events WHERE created_at>now()-interval '7 days') semaine
    FROM people p JOIN accounts a ON a.id=p.account WHERE a.kind='player'`)
  const groups=await rows(db,`SELECT coalesce(h.name,'Sans Maison') maison,coalesce(p.profession,'Sans métier') metier,count(*) n
    FROM people p JOIN accounts a ON a.id=p.account LEFT JOIN houses h ON h.id=p.house WHERE p.state='actif' AND a.kind='player' GROUP BY 1,2 ORDER BY 1,2`)
  const houses=await rows(db,`SELECT h.id,h.name,p.sheet->>'nom' name_duke,a.alias FROM houses h LEFT JOIN titles t ON t.house=h.id AND t.ended_at IS NULL
    LEFT JOIN people p ON p.id=t.person LEFT JOIN accounts a ON a.id=p.account WHERE h.id=ANY($1::text[]) ORDER BY h.name`,[foundingHouses])
  return <Panel title="Campagne fondatrice · V5.4">
    {mode==='fondateurs'&&<><h3>Les Premières Maisons · {gates.active?'Prélancement en cours':'Préparer le prélancement'}</h3>
      <p>Une pause conserve les comptes, les Maisons et les projets en cours. Les invitations personnelles restent la voie recommandée.</p>
      <Form action="regie-v54" back="/regie?vue=campagne#campagne-v54" values={{operation:'prelancement'}}>
        <Select name="inscriptions" label="Nouvelles inscriptions" items={[[ 'oui','Ouvertes'],['non','En pause']]} value={gates.signup?'oui':'non'} required/>
        <Select name="fondations" label="Nouvelles fondations vassales" items={[[ 'oui','Ouvertes'],['non','En pause']]} value={gates.found?'oui':'non'} required/>
        <Btn>{gates.active?'Enregistrer les accès':'Activer le prélancement'}</Btn>
      </Form></>}
      <h3>Suivi de la communauté</h3>
      <p>{totals?.joueurs} comptes joueurs · {totals?.actifs} personnages actifs · {totals?.brouillons} brouillons · {totals?.projets} projets de Maison · {totals?.demandes} candidatures envoyées · {totals?.retours} demandes d’aide sans réponse · {totals?.semaine} comptes ayant effectué une action journalisée en sept jours</p>
      <details><summary>Personnages actifs par Maison et métier</summary>{groups.map(g=><p key={g.maison+'-'+g.metier}>{g.maison} · {g.metier} · {g.n}</p>)}</details>
    <p>Mode actuel : {mode==='legacy'?'Parcours historique':mode==='fondateurs'?'Campagne des six duchés':'Campagne publique'}. Le lancement public définitif met fin aux commandes de prélancement et ne peut pas être annulé ici.</p>
    <Form action="regie-v54" back="/regie?vue=campagne#campagne-v54" values={{operation:'mode'}}>
      <Select name="mode" label="Phase" items={mode==='public'?[['public','Ouverture publique']]:[['fondateurs','Campagne fondatrice'],['public','Ouverture publique']]} value={mode==='legacy'?'fondateurs':mode} required/>
      <Btn>Appliquer la phase</Btn>
    </Form>
    {mode!=='legacy'&&<><h3>Les six duchés</h3>{houses.map(h=><details key={h.id} className="record"><summary>{h.name} · {h.alias||'À attribuer'}</summary>
      {h.name_duke&&<p>Personnage : {h.name_duke}</p>}
      <p><a className="button" href={'/regie/casting?vue=couronne&maison='+encodeURIComponent(h.id)+'#attribution-directe'}>Choisir le personnage et son interprète</a></p>
      </details>)}</>}
  </Panel>
}
export async function HouseAdministration({a,h,section='mandats',q={}}:{a:Actor;h:R;section?:string;q?:Search}) {
  const db=pool(),leader=await houseLeader(db,a,h.id)
  if(!leader && !await houseAdministrator(db,a,h.id)) return null
  const back=administrationHref(section)
  const modern=await launchMode(db)!=='legacy'
  const rank=modern ? await one(db,'SELECT * FROM house_ranks_v54 WHERE id=$1',[h.id]) : undefined
  const members=section!=='mandats'?[]:await rows(db,`SELECT p.id,p.account,p.state,s.state seat_state,p.published,p.sheet,p.sheet->>'nom' name,p.profession,p.skills,u.alias,
    (SELECT b.id FROM house_board b WHERE b.house=$1 AND b.assigned=p.id AND b.duty IS NOT NULL AND b.outcome IS NULL) duty_id,
    (SELECT b.duty FROM house_board b WHERE b.house=$1 AND b.assigned=p.id AND b.duty IS NOT NULL AND b.outcome IS NULL) duty,
    EXISTS(${activeHouseMemberSql.replace('$1','u.id').replace('$2','$1')}) eligible,
    EXISTS(SELECT FROM ${effectiveMandatesSql} rights WHERE rights.account=p.account AND rights.scope=$1 AND rights.role='administration-maison') administrator,
    EXISTS(SELECT 1 FROM events e WHERE e.created_at>now()-interval '72 hours' AND
      ((e.target=$1 AND e.reason=p.id::text AND e.action='v54.rappel-activation') OR
       (e.target=p.id::text AND e.action='fiche.relance'))) reminded,
    ARRAY(SELECT m.role FROM mandates m WHERE m.account=p.account AND m.scope=$1 ORDER BY m.role) roles,
    ARRAY(SELECT n.label FROM house_honours_v54 n WHERE n.house=$1 AND n.person=p.id ORDER BY n.label) honours,
    t.person IS NOT NULL leader FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN accounts u ON u.id=s.account LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL
    WHERE s.house=$1 AND u.kind<>'npc' ORDER BY name,u.alias`,[h.id])
  const role=isLocalMandate(q.fonction)?q.fonction:undefined
  const editable=localMandates.filter(r=>leader||r!=='hommage')
  const people:Nominee[]=members.filter(p=>!p.leader&&p.seat_state==='actif'&&p.state==='actif').map(p=>{
    const direct=localMandates.filter(r=>p.roles.includes(r))
    const display=p.name||p.alias
    const name=members.some(m=>m.id!==p.id&&(m.name||m.alias)===display)?display+' · '+(catalogue.jobs.find(j=>j.id===p.profession)?.name||'Membre')+' · '+p.id.slice(0,6):display
    return {id:p.id,account:p.account,name,direct,admin:p.administrator,
      accorder:p.eligible&&!p.administrator?editable.filter(r=>!direct.includes(r)):[],
      retirer:editable.filter(r=>direct.includes(r))}
  }).filter(p=>p.accorder.length||p.retirer.length||p.admin||p.direct.length)
  const official=section==='mandats'?await representative(db,a.id):null
  const diplomat=official&&official.house===h.id&&await canConvene(db,a,official)
  const finance=section==='mandats'?await financeOffices(db,true,Boolean(leader)):null
  const military=section==="mandats"&&leader?await commands(db,a,h.id,members.filter(p=>p.eligible).map(p=>({account:String(p.account),name:String(p.name||p.alias)}))):null
  const current=people.find(p=>p.id===q.membre)
  const mode=q.decision==='retirer'||(!role&&current&&!current.accorder.length&&current.retirer.length)?'retirer':'accorder'
  const onlyNominations=q.filtre==='nominations'
  const journal=section!=='journal'?[]:await houseDecisions(db,a,h.id,onlyNominations)
  return <>{section==='recrutement'&&<Panel title="Administration seigneuriale">
    {rank&&<p><strong>{rankLabel(rank.rank)}</strong> · {rank.direct} vassaux directs · {rank.direct_counts} Comtes électeurs directs{rank.renegade?' · Renégat':''}</p>}
    <p>Le titulaire et l’administrateur gèrent l’accueil, les mandats internes et les distinctions. Seul le titulaire peut proposer un mandat avec une invitation.</p>
    <Form action="maison-v54" back={back} values={{operation:'accueil',maison:h.id}}>
      <Select name="ouvert" label="Candidatures et invitations" items={[[ 'oui','Ouvertes'],['non','Fermées']]} value={h.open?'oui':'non'} required/><Btn>Enregistrer</Btn>
    </Form>
    <p><a href="/recrutement">Traiter les candidatures et gérer les hommages</a> · <a href={nominationHref()}>Nominations</a> · <a href="/jeu/ma-maison?onglet=vassalite">Vassalité</a></p>
    {!modern&&<p>Les mandats et distinctions internes sont disponibles. Les exclusions et les nouvelles règles féodales restent réservées à la campagne V5.4.</p>}
    {modern&&h.open&&<Form action="inviter" back={back} values={{maison:h.id}}>
      <Input type="email" name="email" label="Adresse du joueur (facultative)"/>
      <Select name="metier" label="Métier proposé" items={catalogue.jobs.map(j=>[j.id,j.name])} empty="Libre"/>
      {leader&&<Select name="mandat" label="Mandat interne proposé" items={localMandates.map(r=>[r,mandateTitle(r)])} empty="Aucun"/>}
      <Btn>Créer une invitation individuelle</Btn>
    </Form>}
  </Panel>}
  {section==='mandats'&&<>
    <Panel title="Nominations">
      <div id="nominations">
        <nav className="actions" aria-label="Nominations"><a href={governmentHref}>Gouvernement</a><a href="#fonctions-service">Fonctions de service</a><a href="#finances-maison">Finances</a><a href="#dossiers-maison">Suivi et distinctions</a><a href={administrationHref('journal')+'&filtre=nominations'}>Historique des nominations</a></nav>
        <h3>Mandats internes</h3>
        {!leader&&<p>Seul le titulaire de la Maison peut déléguer les hommages.</p>}
        <Form action="maison-v54" back={back+'#nominations'} className="nomination-desk" values={{operation:'mandat',maison:h.id}}>
          <NominationFields people={people} initial={q.membre||''} role={role} mode={mode} back={nominationHref()}/>
        </Form>
        <p>Les mandats internes sont réservés aux membres actifs. Une décision groupée envoie un seul avis au membre.</p>
        <h3>Fonctions spécialisées</h3>
        <p>Chaque bureau vérifie les compétences et les conditions propres à la fonction.</p>
        <ul>
          <li><a href="#finances-maison">Intendance, fiscalité et redistribution</a></li>
          {leader&&<li><a href={warHref('etat-major')}>Général et Amiral · État-major</a></li>}
          {diplomat&&<li><a href={diplomaticCredentialsPath}>Diplomate · Lettre de créance</a></li>}
          <li><a href={governmentHref+'#responsabilites-specialisees'}>Voir les titulaires et les conditions de nomination</a></li>
        </ul>
      </div>
    </Panel>
    <ServiceDuties military={military} titular={Boolean(leader)} diplomat={Boolean(diplomat)} home={h.id} members={members.filter(p=>p.eligible)}/>
    <FinanceNominations home={h.id} titular={Boolean(leader)} members={members.filter(p=>p.eligible)}
      enabled={Boolean(finance?.finance)} cycle={finance?.cycle}/>
    <Panel title="Suivi des membres et distinctions">
      <p id="dossiers-maison">Les distinctions sont honorifiques et ne donnent aucun droit de gestion.</p>
    {!members.length&&<Empty>Aucun membre.</Empty>}
    {members.map(p=>{const status=sheetStatus({state:p.state,sheet:p.sheet},modern);return <details className="record palace-member-dossier" key={p.id}><summary>{p.name||p.alias} · {status.title}{p.leader?' · Seigneur':''}
        <small>Mandats directs · {p.roles.map(mandateTitle).join(' · ')||'Aucun'}</small>
      </summary>
      {p.state==='actif' ? (p.published&&h.listed?<p><a href={'/personnages/'+p.id}>Voir la fiche publique</a></p>:<p>Fiche non publiée.</p>):null}
      <p>{status.hint}</p>
      {status.remind&&p.reminded&&<p>Rappel déjà envoyé dans les 72 dernières heures.</p>}
      {status.remind&&!p.reminded&&<Form action="maison-v54" back={back} values={{operation:'rappel-activation',maison:h.id,compte:p.account}}><Btn>Envoyer un rappel</Btn></Form>}
      {p.honours.length>0&&<p>Distinctions · {p.honours.join(' · ')}</p>}
      {p.state==='actif'&&<>
        {people.some(person=>person.id===p.id)?<a href={nominationHref({member:p.id})}>Gérer les mandats</a>:
          !p.leader&&<p>Attribution indisponible. Le compte doit être vérifié, le siège et le personnage actifs.</p>}
        <Form action="maison-v54" back={back} values={{operation:'honneur',maison:h.id,compte:p.account}}>
          <Input name="label" label="Distinction honorifique" max={80} required/><Btn choice="accorder">Accorder</Btn><Btn choice="retirer" quiet>Retirer</Btn></Form></>}
      {modern&&leader&&!p.leader&&<details className="palace-danger"><summary>Exclusion de la Maison</summary><Form action="maison-v54" back={back} values={{operation:'exclure',maison:h.id,compte:p.account}}>
        <Input name="motif" label="Motif communiqué au joueur" max={1000} required/>
        <label><input name="confirmer" type="checkbox" value="oui" required/> Exclure ce membre sans supprimer son personnage ni ses biens.</label>
        <Btn quiet>Exclure de la Maison</Btn></Form></details>}
    </details>})}
  </Panel></>}
  {section==='journal'&&<Panel title="Journal des décisions">
    <nav className="actions" aria-label="Filtrer le journal">
      <a aria-current={!onlyNominations?'page':undefined} href={back}>Toutes les décisions</a>
      <a aria-current={onlyNominations?'page':undefined} href={back+'&filtre=nominations'}>Nominations et retraits</a>
    </nav>
    <p>Les 60 dernières décisions visibles. Un retrait de mandat direct peut laisser des droits hérités. <a href={governmentHref}>Vérifier le gouvernement actuel</a></p>
    {journal.length?journal.map(e=><article className="record" key={e.seq}><strong>{e.title}</strong>
      <p>{new Date(e.date).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} · {e.issuer}</p></article>):<Empty>Aucune décision dans cette sélection.</Empty>}</Panel>}
  {section==='preferences'&&<p>Les préférences de l’annuaire et l’ouverture des candidatures restent contrôlées par les autorisations existantes.</p>}</>
}
