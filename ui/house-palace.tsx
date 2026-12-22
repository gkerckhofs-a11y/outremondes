import {admission,membershipFrom,membershipWhere,membershipName,membershipActive} from '../lib/house-membership'
import {HouseBoard} from './house-board'
import {ActivationCard} from './activation'
import {houseDuty} from '../lib/house-duties'
import {localMandates,mandateTitle} from '../lib/house-mandates'
import {cabinetScope} from '../lib/argentier'
import { BudgetPlanDetails, HouseActs } from './house-acts'
import { approvedHouseBudgets } from '../lib/house-acts'
import { CollectiveClaimsDesk } from './collective-claims'
import { HouseGovernment } from './house-government'
import { HouseAdministration } from './house-admin-v54'
import { HouseLibrary } from './house-library'
import { RecruitmentCasting, HouseCasting, houseCastingPath } from './casting-reservations'
import { canManageHouseCasting } from '../lib/casting-reservations'
import { houseAdministrator, launchEnabled } from '../lib/feudal-v54'
import { notFound, redirect } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { catalogue } from '../lib/catalogue'
import { authority, economyTest } from '../lib/economy-ledger'
import { distributionOffice } from '../lib/individual-distribution'
import { creditLetterDesk } from '../lib/individual-credit'
import { fiscalScope } from '../lib/feudal-tax'
import { names, type Resource } from '../lib/economy-rules'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { houseLabel } from '../lib/atlas-heraldry'
import { hasLandscape } from '../lib/observatoire'
import { courtSeat, member } from '../lib/politics'
import { rankLabel } from '../lib/identity'
import { societies } from '../lib/court'
import { publicFamily } from '../lib/community'
import { administrationHref, nominationHref, governmentHref, administrationRooms, councilHref, houseActsPath, palaceHref, palaceTabs } from '../lib/palace-routes'
import { FeudalRegister } from './feudal-register'
import { Lineage } from './lineage-explorer'
import { DirectoryForm } from './onboarding'
import { Empty, Emblem, FamilyList, Page, Panel, Portrait, type R, type Search } from './shared'
import { WorldRecord } from './reception'
import { HouseBudget } from './house-budget'
import { WarPalace } from './war-palace'
import { houseBudgetForecast } from '../lib/house-budget-forecast'
import { FiscalForecast } from './fiscal-forecast'
import { PalaceHome } from './palace-home'
import { atlasWarHref } from '../lib/atlas-routes'
import { registeredSystemId } from '../lib/stellar-register'

export async function Companions({a,h,context='compagnons',manager=false}:{a:Actor;h:R;context?:string;manager?:boolean}) {
  const modern=await launchEnabled(pool())
  const members=await rows(pool(),`SELECT p.id,p.account,${membershipName} nom,${membershipActive} active,p.profession,p.published,public_rp_identity(p.sheet)->>'formeAdresse' address,CASE WHEN $2 THEN r.rank END rank,
    CASE WHEN ${membershipActive} THEN (SELECT duty FROM house_board b WHERE b.house=p.house AND b.assigned=p.id AND duty IS NOT NULL AND outcome IS NULL) END duty,
    CASE WHEN p.published THEN p.sheet->>'portrait' END portrait,t.person IS NOT NULL lord,
    ARRAY(SELECT m.role FROM mandates m WHERE m.account=p.account AND m.scope=p.house AND m.role=ANY($3::text[]) ORDER BY role) roles
    ${membershipFrom} LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL LEFT JOIN house_ranks_v54 r ON r.id=p.house ${membershipWhere} AND p.house=$1 ORDER BY nom,p.id`,[h.id,modern,localMandates])
  return <Panel title={context==='conseil'?'Membres du Conseil':'Membres de la Maison'}><ul className="palace-members">{members.map(m=><li key={m.id}>
    <Portrait id={m.active?m.portrait:undefined} name={m.nom}/><div><strong>{m.active && m.published && h.listed?<a href={'/personnages/'+m.id+'?palais='+context}>{m.nom}</a>:m.nom}</strong>
    <span>{m.active&&[m.lord?rankLabel(m.rank||(h.state==='historique'?'DUC':'LORD'),m.address):'',catalogue.jobs.find(j=>j.id===m.profession)?.name,houseDuty(m.duty)?.[1],...m.roles.map(mandateTitle)].filter(Boolean).join(' · ')}</span>
    {!m.active&&<small>Personnage à compléter</small>}{manager&&m.active&&!m.lord&&<a href={nominationHref({member:m.id})}>Gérer les mandats</a>}
    {m.active&&m.account!==a.id && <a href={'/jeu/correspondances?onglet=rediger&destinataire='+m.account}>Écrire une missive</a>}</div></li>)}</ul>{!members.length && <Empty>Aucun membre.</Empty>}</Panel>
}
async function Treasury({a,h,q}:{a:Actor;h:R;q:Search}) {
  const db=pool()
  const section=q.salon==='journal'||q.cycle||q.nature||q.monde?'journal':q.salon==='tresorerie'?'tresorerie':'synthese'
  const pilotOpen=await economyTest(db)
  const [dossier,distribution,letters,fiscal]=await Promise.all([houseBudgetForecast(db,a,h.id,q.brouillons==='oui'),pilotOpen?distributionOffice(db,a):null,pilotOpen?creditLetterDesk(db,a):null,pilotOpen?fiscalScope(db,a):null])
  const mayOpenDesk=Boolean(await cabinetScope(db,a)||distribution||letters&&(letters.isArgentier||letters.letters.length>0)||fiscal)
  const desk=mayOpenDesk&&<p><a className="button" href="/jeu/intendance?vue=argentier">Bureau de l’Argentier</a></p>
  if(!dossier)return <Panel title="Comptes de la Maison"><p>Un mandat du Conseil ou de l’intendance est nécessaire pour consulter les comptes collectifs. Vos avoirs personnels ne sont pas ceux de la Maison.</p>{desk}{pilotOpen&&<a href="/jeu/intendance?vue=personnel">Ma bourse personnelle</a>}</Panel>
  const {pilot,stock,cycle,book,worlds,yields,forecast}=dossier
  const approved=section==='synthese'?await approvedHouseBudgets(db,a,h.id):[]
  const grants=await rows(db,'SELECT kind,goods,issued_at FROM grants WHERE beneficiary=$1 ORDER BY issued_at',[h.id])
  const at=new Date().toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
  const filtered=book.filter(row=>(!q.cycle||String(row.cycle)===q.cycle)&&(!q.nature||row.kind===q.nature)&&(!q.monde||row.fief===q.monde))
  const formatDate=(d:Date)=>d.toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
  return <>{section==='synthese'&&<><HouseBudget forecast={forecast} showDrafts={q.brouillons==='oui'}/>{pilot&&<div id="previsions-approuvees"><Panel title="Prévisions approuvées"><p>Ces documents expriment les estimations retenues par l’intendance. Ils ne sont pas additionnés entre eux ni aux flux calculés du budget.</p>{approved.length?approved.map(b=><details className="record" key={b.id}><summary>{b.payload.titre} · Cycle {b.payload.periode}</summary><p>Préparé par {b.author_name} · Approuvé par {b.signer_name}</p><BudgetPlanDetails plan={b.payload}/></details>):<Empty>Aucune prévision approuvée.</Empty>}<a href={houseActsPath}>Consulter le registre des actes</a></Panel></div>}<div className="palace-finance-links"><a href={palaceHref('intendance')+'&salon=tresorerie'}>Trésorerie et stocks →</a>{pilot&&<a href="/jeu/intendance">Intendance et dépôts →</a>}<a href={palaceHref('intendance')+'&salon=journal'}>Journal comptable →</a></div></>}
    {section==='tresorerie'&&<><Panel title="Trésorerie et stocks"><p>{cycle?'Cycle '+cycle.number+' · '+cycle.state+' · Du '+formatDate(cycle.starts)+' au '+formatDate(cycle.ends):'Aucun cycle économique ouvert'} · Situation au {at} (Bruxelles)</p>
    {stock.length?<ul className="eco-list">{stock.map(s=><li key={s.resource+String(s.fief)}><span>{names[s.resource as Resource]}{s.name && ' · '+s.name}</span><b>{s.available} disponibles · {s.reserved} réservés</b></li>)}</ul>:
      <Empty>{cycle?'Aucun avoir inscrit au registre.':'Aucun mouvement comptabilisé. Les dotations reconnues figurent ci-dessous.'}</Empty>}
    {grants.map(g=><p key={g.kind}>Dotation reconnue · {Object.entries(g.goods).map(([k,v])=>v+' '+k).join(' · ')}</p>)}
    {pilot && <p><a href="/jeu/intendance">Intendance et dépôts</a></p>}{desk}</Panel></>}
    {section==='synthese'&&<><Panel title="Fiefs et revenus">
    {yields.map(({w,income})=>{return <p key={w.id}><a href={palaceHref('domaines')+'#domaine-'+w.id}>{w.name}</a> · {pilot&&income?income.gross+' C bruts et '+income.admin+' C d’administration par cycle':'Revenu prévisionnel indisponible'}</p>})}
    {pilot && <a href="/jeu/fiscalite">Actes fiscaux et tributs</a>}</Panel>
    {pilot && <FiscalForecast a={a}/>}</>}
    {section==='journal'&&<section id="historique"><Panel title="Historique comptable">
    {!!book.length && <form method="get" action="/jeu/ma-maison" className="form"><input name="onglet" type="hidden" value="intendance"/><input name="salon" type="hidden" value="journal"/>
      <label>Cycle<select name="cycle" defaultValue={q.cycle??''}><option value="">Tous</option>{[...new Set(book.flatMap(r=>r.cycle?[Number(r.cycle)]:[]))].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Nature<select name="nature" defaultValue={q.nature??''}><option value="">Toutes</option>{[...new Set(book.map(r=>String(r.kind)))].sort().map(k=><option key={k}>{k}</option>)}</select></label>
      <label>Dépôt ou fief<select name="monde" defaultValue={q.monde??''}><option value="">Tous</option>{[...new Set(book.flatMap(r=>r.fief?[String(r.fief)]:[]))].map(id=><option key={id} value={id}>{worlds.find(w=>w.id===id)?.name??id}</option>)}</select></label><button className="btn quiet">Filtrer les écritures</button>
    </form>}{filtered.length?<ol>{filtered.slice(0,100).map((e,i)=><li key={e.id+i} id={'ecriture-'+e.id+'-'+i}>{e.created_at.toLocaleDateString('fr-BE')} · {e.label} · {e.income?'+':'−'}{e.quantity} {e.resource}{e.fief && <> · <a href={palaceHref('domaines')+'#domaine-'+e.fief}>Fief concerné</a></>}</li>)}</ol>:<Empty>Aucune écriture ne correspond à ces critères.</Empty>}{filtered.length>100&&<p>100 écritures affichées sur {filtered.length} ; affinez les filtres pour retrouver un mouvement.</p>}</Panel></section>}</>
}
async function Domains({a,h,q}:{a:Actor;h:R;q:Search}) {
  const db=pool(), rights=await authority(db,a,h.id),pilot=await economyTest(db)
  const [worlds,chart,atlas,buildings,history]=await Promise.all([rows(db,`SELECT f.*,
    CASE WHEN v.listed OR v.id=$1 OR v.overlord=$1 THEN v.name END holder_name,
    CASE WHEN v.listed OR v.id=$1 OR v.overlord=$1 THEN v.image END holder_image,
    CASE WHEN c.listed OR c.id=$1 OR c.overlord=$1 THEN c.name END control_name,v.overlord,
    EXISTS(SELECT FROM world_reservations r WHERE r.fief=f.id AND r.house=$1 AND r.status IN ('active','héritée') AND coalesce(r.review_until,r.expires_at)>now()) reserved
    FROM fiefs f LEFT JOIN houses v ON v.id=f.holder LEFT JOIN houses c ON c.id=f.controller
    WHERE $1 IN(f.ancestral,f.holder,f.controller) OR (v.overlord=$1 AND v.state IN ('historique','reconnu'))
    OR EXISTS(SELECT FROM world_reservations r WHERE r.fief=f.id AND r.house=$1 AND r.status IN ('active','héritée') AND coalesce(r.review_until,r.expires_at)>now())
    ORDER BY f.name`,[h.id]),chartedWorlds(db),publicWorlds(db),
    rights.read?rows(db,`SELECT b.* FROM eco_buildings b JOIN fiefs f ON f.id=b.fief WHERE f.controller=$1 ORDER BY b.kind`,[h.id]):[],
    rows(db,`SELECT n.fief,n.previous_name,n.new_name,n.recorded_at FROM official_name_history n JOIN fiefs f ON f.id=n.fief WHERE $1 IN(f.holder,f.controller,f.ancestral) ORDER BY n.recorded_at DESC`,[h.id])])
  const category=(w:R)=>w.ancestral===h.id?'ancestral':w.holder===h.id?'direct':w.overlord===h.id?'vassal':w.reserved?'reserve':'controle'
  const categories=[['ancestral','Fief ancestral'],['direct','Fief direct'],['vassal','Fief vassal'],['reserve','Réservation'],['controle','Territoire contrôlé']]
  const term=(q.q||'').trim().slice(0,120),fold=(v:string)=>v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const shown=worlds.filter(w=>(!q.systeme||w.system_name===q.systeme)&&(!q.statut||category(w)===q.statut)&&(!term||fold((chart.find(p=>p.id===w.id)?.name??w.name)+' '+w.system_name).includes(fold(term))))
  return <><Panel title="Registre des domaines"><p>Les titres reconnus, le contrôle effectif et les réservations sont des informations distinctes. Les ressources et dossiers sont accessibles selon vos droits.</p>
    <form className="palace-filter" action="/jeu/ma-maison" method="get"><input type="hidden" name="onglet" value="domaines"/><label>Rechercher un domaine<input type="search" name="q" defaultValue={term}/></label>
    <label>Système<select name="systeme" defaultValue={q.systeme??''}><option value="">Tous</option>{[...new Set(worlds.map(w=>String(w.system_name)))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
    <label>Statut<select name="statut" defaultValue={q.statut??''}><option value="">Tous</option>{categories.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button className="button">Filtrer</button><a href={palaceHref('domaines')}>Réinitialiser</a></form>
    <p role="status">{shown.length} domaine(s) sur {worlds.length}</p></Panel>
    {!shown.length && <Empty>Aucun fief ni droit territorial ne correspond à cette sélection.</Empty>}
    <div className="palace-domain-grid">{shown.map(w=>{const mapped=chart.find(p=>p.id===w.id), published=atlas.some(p=>p.id===w.id)
      return <section className="panel palace-domain" id={'domaine-'+w.id} key={w.id}>
        {mapped && hasLandscape(mapped) && <img loading="lazy" decoding="async" width={640} height={360}
          src={mapped.sheet.landscape} srcSet={mapped.publishedImage?undefined:mapped.sheet.landscape+'?largeur=640 1x, '+mapped.sheet.landscape+'?largeur=1280 2x'} alt={mapped.sheet.alt}/>}
        <div><small>{w.ancestral===h.id?'Fief ancestral':w.holder===h.id?'Fief direct':w.overlord===h.id?'Fief d’une Maison vassale':w.reserved?'Réservation de la Maison':'Territoire contrôlé'}</small><h2>{mapped?.name??w.name}</h2><p>{w.system_name}</p>
        <p>{w.holder_name && <Emblem id={w.holder} name={w.holder_name} image={w.holder_image}/>} Titulaire · {w.holder_name??(w.holder?'Maison non publiée':'Sans titre enregistré')}{mapped?.liegeName && <><br/>Maison suzeraine · {houseLabel(mapped.liegeName)}</>}<br/>Contrôle effectif · {w.control_name??(w.controller?'Maison non publiée':'Aucun contrôle déclaré')}</p>
        {mapped && <p>Ressources locales · {mapped.sheet.resources}<br/>{mapped.sheet.production}</p>}
        {rights.read && w.controller===h.id && <details><summary>Infrastructures et fortifications</summary>{buildings.filter(b=>b.fief===w.id).map(b=><p key={b.kind}>{b.kind} · cycle {b.active_from} · {b.damaged?'endommagé':'en état'}</p>)}{!buildings.some(b=>b.fief===w.id)&&<p>Aucun ouvrage enregistré.</p>}{pilot&&<><a href={'/jeu/intendance#depot-'+encodeURIComponent(w.id)}>Projets de construction</a> · </>}{mapped&&<a href={atlasWarHref(registeredSystemId(w.system_name),w.id)}>Commandement et garnison</a>}</details>}
        {history.some(n=>n.fief===w.id) && <details><summary>Historique des noms officiels</summary>{history.filter(n=>n.fief===w.id).map(n=><p key={n.recorded_at.toISOString()}>{n.recorded_at.toLocaleDateString('fr-BE')} · {n.previous_name} → {n.new_name}</p>)}</details>}
        <nav className="player-local">{published && <a href={'/atlas/'+w.id+'?palais=domaines'}>Consulter l’Atlas</a>}
          {mapped && <a href={'/atlas?vue=observatoire&monde='+encodeURIComponent(mapped.id)}>Observer en 3D</a>}
          {pilot&&rights.read&&w.controller===h.id&&<a href={'/jeu/intendance#depot-'+encodeURIComponent(w.id)}>Gérer le domaine</a>}{mapped && <a href={atlasWarHref(registeredSystemId(w.system_name),w.id)}>Salle de guerre</a>}</nav></div>
        {w.ancestral===h.id && <WorldRecord id={w.id} member account={a.id} landscapeImage={mapped?.publishedImage}/>}</section>})}</div></>
}
export async function HousePalace({a,q}:{a:Actor;q:Search}) {
  const db=pool(), m=await member(db,a.id)
  if(!m){
    const joined=await admission(db,a.id)
    if(!joined)redirect('/accueil')
    const h=(await one(db,'SELECT * FROM houses WHERE id=$1',[joined.house]))!
    return <Page title="Ma Maison" kicker={h.name}><ActivationCard a={a}/>
      <Panel title="Bienvenue dans votre Maison"><p>Vous êtes membre. Les compétences, mandats et actions spécialisées seront accessibles après validation de votre personnage.</p>
      <div className="actions"><a href="/jeu/politique?vue=conseil">Discussion de la Maison</a><a href="/jeu/politique?vue=hrp">Échanges entre membres</a><a href="/personnage">Mon personnage</a></div></Panel>
      <Companions a={a} h={h}/><HouseBoard a={a} home={h.id}/>
      <HouseLibrary a={a} h={h} room="fondation"/>
    </Page>
  }
  const h=(await one(db,'SELECT * FROM houses WHERE id=$1',[m.house]))!
  const tab=q.onglet==='lignage'?'archives':q.onglet??'accueil'
  const lineage=tab==='archives'&&(q.onglet==='lignage'||q.salon==='lignage')
  if(tab==='accueil')return <PalaceHome a={a} h={h} m={m}/>
  if(tab==='conseil'||tab==='diplomatie')redirect(councilHref(tab==='diplomatie'?'diplomatie':'salle'))
  const key=tab==='synthese'?'intendance':['membres','gestion'].includes(tab)?'compagnons':tab
  if(!palaceTabs.some(([id])=>id===key))notFound()
  const manage=h.founder===a.id || await allowed(db,a,'recruter',h.id) || await allowed(db,a,'hommage',h.id)
  const modern=await launchEnabled(db)
  const administrator=key==='compagnons' && await houseAdministrator(db,a,h.id)
  // Le lien de gestion historique reste valable, mais les outils sont maintenant visibles dans Administration.
  if(tab==='gestion')redirect(palaceHref('compagnons'))
  if(key==='compagnons' && q.salon==='casting')return await canManageHouseCasting(db,a,h.id)?<HouseCasting a={a} house={h.id} selectedRole={q.role}/>:<Page title="Casting de la Maison"><Panel><p>Le casting canonique requiert un mandat spécifique. L’annuaire des membres reste accessible.</p><a href={palaceHref('compagnons')}>Consulter les membres</a></Panel></Page>
  if(key==='guerre')return <WarPalace a={a} q={q}/>
  if(lineage && h.listed)return <Lineage id={h.id} q={q} mine inPalace/>
  const adminRoom=administrationRooms.find(([id])=>id===q.salon)?.[0]??'membres'
  if(key==='compagnons' && adminRoom==='gouvernement')return <HouseGovernment a={a} home={h.id} name={h.name}/>
  const fief=key==='intendance'?await one(db,'SELECT name FROM fiefs WHERE ancestral=$1',[h.id]):undefined
  const seat=key==='intendance'?await courtSeat(db,a.id):null
  const guild=seat?.chamber==='guildes'&&societies[seat.seat]
  return <Page title={key==='intendance'&&q.salon==='actes'?'Actes à signer':key==='domaines'&&q.salon==='revendications'?'Revendications territoriales':palaceTabs.find(([id])=>id===key)![1]} kicker={'Maison '+h.name}>
    {key==='intendance' && <><p>Fief ancestral · {fief?.name??'En attente d’investiture'}</p>{guild && <a href={'/institutions/'+seat!.seat}>{guild.name} · Mon siège impérial</a>}{q.salon==='actes'?<HouseActs a={a}/>:<Treasury a={a} h={h} q={q}/>}</>}
    {key==='vassalite' && <FeudalRegister a={a} house={h.id} lord={m.lord}/>}
    {key==='domaines' && (q.salon==='revendications'?<CollectiveClaimsDesk a={a}/>:<Domains a={a} h={h} q={q}/>)}
    {key==='archives' && !lineage && <HouseLibrary a={a} h={h} room={q.salon}/>}
    {key==='compagnons' && <>
      {(m.lord||administrator)&&<a className="button secondary" href="/jeu/corsaires#geoles">Les Geôles</a>}
      {adminRoom==='membres'?<><p><a href={governmentHref}>Gouvernement de la Maison</a> · Titulaires et fonctions à pourvoir</p>{(m.lord||administrator)&&<p><a className="button" href={nominationHref()}>Nominations et suivi des recrues</a></p>}<Companions a={a} h={h} manager={Boolean(m.lord||administrator)}/>{await canManageHouseCasting(db,a,h.id)&&<p><a href={houseCastingPath}>Casting des personnages canoniques</a></p>}</>:<>
        {adminRoom==='recrutement'&&<RecruitmentCasting a={a} house={h.id} showHelp={Boolean(manage||m.lord||administrator)}/>}
        {(m.lord||administrator)?<HouseAdministration a={a} h={h} section={adminRoom} q={q}/>:adminRoom!=='recrutement'&&<p className="notice">Les actes d’administration seigneuriale requièrent un titre ou un mandat adapté.</p>}
        {adminRoom==='recrutement'&&(manage||m.lord||administrator)&&<Panel title="Candidatures et recrutements"><a className="button" href="/recrutement">Ouvrir les candidatures</a></Panel>}
        {adminRoom==='preferences'&&(administrator || (modern?m.lord:h.founder===a.id))&&<Panel title="Annuaire public"><DirectoryForm h={h} back={administrationHref('preferences')}/></Panel>}
      </>}
    </>}
    {lineage && <Panel title="Registre généalogique"><FamilyList items={await publicFamily(db,h.id)}/><a href="/jeu/registre">Mes actes de lignage</a></Panel>}
  </Page>
}
