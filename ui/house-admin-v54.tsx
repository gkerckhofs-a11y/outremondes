import {sheetStatus} from '../lib/activation'
import { opening } from '../lib/prelaunch'
import { pool, rows, one, type Actor } from '../lib/db'
import { foundingHouses, houseAdministrator, houseLeader, launchMode, localMandates } from '../lib/feudal-v54'
import { administrationHref, diplomaticCredentialsPath, warHref } from '../lib/palace-routes'
import { catalogue } from '../lib/catalogue'
import { rankLabel } from '../lib/identity'
import { Btn, Empty, Form, Input, Panel, Select, type R } from './shared'
import { activeHouseMemberSql, effectiveMandatesSql, localFunctions, mandateGroups, mandateTitle } from '../lib/house-mandates'
import { argentierDesk } from './individual-treasury'

function MandateChoices({member,house,leader}:{member:R;house:string;leader:boolean}) {
  const direct:string[]=member.roles
  const admin=member.administrator
  return <>
    {admin&&<p>Ce membre dispose des cinq mandats internes par son administration de la Maison. Retirer un mandat direct ne supprime pas les droits hérités.</p>}
    {!member.eligible&&<p>Attribution indisponible. Le compte doit être vérifié, le siège et le personnage actifs.</p>}
    {(['accorder','retirer'] as const).map(mode=>{
      const grant=mode==='accorder'
      if(grant ? admin||!member.eligible : member.leader)return null
      const groups=mandateGroups.map(group=>({
        title:group.title,roles:group.roles.filter(role=>(leader||role!=='hommage') && direct.includes(role)!==grant)
      })).filter(group=>group.roles.length)
      if(!groups.length)return null
      const action=grant?'Accorder':'Révoquer'
      return <details key={mode} className="record mandate-choices">
        <summary>{action} des mandats</summary>
        <Form action="maison-v54" back={administrationHref('mandats')}
          values={{operation:'mandat',maison:house,compte:member.account,choix:mode}}>
          <p>Pour <strong>{member.name||member.alias}</strong>, cochez uniquement les fonctions à {grant?'accorder':'révoquer'}.</p>
          {groups.map(group=><fieldset key={group.title}><legend>{group.title}</legend>
            {group.roles.map(role=><label key={role}>
              <input type="checkbox" name={'mandat-'+role} value="oui"/>
              <span><strong>{localFunctions[role].title}</strong><small>{localFunctions[role].task}</small></span>
            </label>)}
          </fieldset>)}
          <Btn quiet={!grant}>{action} la sélection</Btn>
        </Form>
      </details>
    })}
  </>
}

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
export async function HouseAdministration({a,h,section='mandats'}:{a:Actor;h:R;section?:string}) {
  const db=pool(),leader=await houseLeader(db,a,h.id)
  if(!leader && !await houseAdministrator(db,a,h.id)) return null
  const back=administrationHref(section)
  const modern=await launchMode(db)!=='legacy'
  const rank=modern ? await one(db,'SELECT * FROM house_ranks_v54 WHERE id=$1',[h.id]) : undefined
  const members=section!=='mandats'?[]:await rows(db,`SELECT p.id,p.account,p.state,p.published,p.sheet,p.sheet->>'nom' name,p.profession,u.alias,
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
  const journal=section!=='journal'?[]:await rows(db,`SELECT action,reason,created_at FROM events WHERE target=$1 AND action LIKE 'v54.%' ORDER BY seq DESC LIMIT 60`,[h.id])
  return <>{section==='recrutement'&&<Panel title="Administration seigneuriale">
    {rank&&<p><strong>{rankLabel(rank.rank)}</strong> · {rank.direct} vassaux directs · {rank.direct_counts} Comtes électeurs directs{rank.renegade?' · Renégat':''}</p>}
    <p>Le titulaire et l’administrateur gèrent l’accueil, les mandats internes et les distinctions. Seul le titulaire peut proposer un mandat avec une invitation.</p>
    <Form action="maison-v54" back={back} values={{operation:'accueil',maison:h.id}}>
      <Select name="ouvert" label="Candidatures et invitations" items={[[ 'oui','Ouvertes'],['non','Fermées']]} value={h.open?'oui':'non'} required/><Btn>Enregistrer</Btn>
    </Form>
    <p><a href="/recrutement">Traiter les candidatures et gérer les hommages</a> · <a href={warHref('etat-major')}>Nommer les officiers</a> · <a href="/jeu/fiscalite">Mandats fiscaux</a> · <a href="/jeu/ma-maison?onglet=vassalite">Vassalité</a></p>
    {!modern&&<p>Les mandats et distinctions internes sont disponibles. Les exclusions et les nouvelles règles féodales restent réservées à la campagne V5.4.</p>}
    {modern&&h.open&&<Form action="inviter" back={back} values={{maison:h.id}}>
      <Input type="email" name="email" label="Adresse du joueur (facultative)"/>
      <Select name="metier" label="Métier proposé" items={catalogue.jobs.map(j=>[j.id,j.name])} empty="Libre"/>
      {leader&&<Select name="mandat" label="Mandat interne proposé" items={localMandates.map(r=>[r,mandateTitle(r)])} empty="Aucun"/>}
      <Btn>Créer une invitation individuelle</Btn>
    </Form>}
  </Panel>}
  {section==='mandats'&&<Panel title="Membres, mandats et distinctions">
    <p>Ouvrez la fiche d’un membre pour lui confier plusieurs fonctions en une fois. Les distinctions sont honorifiques et ne donnent aucun droit de gestion.</p>
    {!leader&&<p>Seul le titulaire de la Maison peut déléguer les hommages depuis cet écran.</p>}
    <details className="record"><summary>Où nommer un Argentier, un Général ou un diplomate ?</summary>
      <p><strong>Trésor.</strong> Accordez le mandat d’Intendant ci-dessous pour gérer les comptes. Le métier d’Argentier seul ne donne pas ce droit.</p>
      <p><strong>Argentier.</strong> Le titulaire peut confier séparément le <a href="/jeu/fiscalite">mandat fiscal</a> et la <a href={argentierDesk}>redistribution avec plafond par cycle</a> à un Argentier.</p>
      <p><strong>Général, Amiral et suppléants.</strong> Le titulaire les désigne à l’<a href={warHref('etat-major')}>État-major</a> par formation et par cycle. Il faut une autorisation militaire active et la compétence Commandement.</p>
      <p><strong>Diplomatie.</strong> Le titulaire ou un conseiller peut <a href={diplomaticCredentialsPath}>délivrer une lettre de créance</a> à un membre possédant Contrats ou Protocole. La signature du traité reste distincte.</p>
      <p><strong>Administration.</strong> La Régie désigne l’administrateur. Le fondateur actif d’une Maison reconnue en bénéficie aussi tant qu’il en détient le titre.</p>
    </details>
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
        <MandateChoices member={p} house={h.id} leader={Boolean(leader)}/>
        <Form action="maison-v54" back={back} values={{operation:'honneur',maison:h.id,compte:p.account}}>
          <Input name="label" label="Distinction honorifique" max={80} required/><Btn choice="accorder">Accorder</Btn><Btn choice="retirer" quiet>Retirer</Btn></Form></>}
      {modern&&leader&&!p.leader&&<details className="palace-danger"><summary>Exclusion de la Maison</summary><Form action="maison-v54" back={back} values={{operation:'exclure',maison:h.id,compte:p.account}}>
        <Input name="motif" label="Motif communiqué au joueur" max={1000} required/>
        <label><input name="confirmer" type="checkbox" value="oui" required/> Exclure ce membre sans supprimer son personnage ni ses biens.</label>
        <Btn quiet>Exclure de la Maison</Btn></Form></details>}
    </details>})}
  </Panel>}
  {section==='journal'&&<Panel title="Journal des décisions">{journal.length?journal.map((e,i)=><p key={i}>{new Date(e.created_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} · {e.action} · {e.reason}</p>):<Empty>Aucun acte V5.4.</Empty>}</Panel>}
  {section==='preferences'&&<p>Les préférences de l’annuaire et l’ouverture des candidatures restent contrôlées par les autorisations existantes.</p>}</>
}
