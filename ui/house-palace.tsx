import { notFound, redirect } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { catalogue } from '../lib/catalogue'
import { authority, economyTest, holdings, houseAccount, latestCycle, titledWorlds } from '../lib/economy-ledger'
import { fiefIncome, names, projectCosts, type Resource } from '../lib/economy-rules'
import { chartedWorlds, publicWorlds } from '../lib/atlas'
import { courtSeat, member } from '../lib/politics'
import { rankLabel } from '../lib/identity'
import { societies } from '../lib/court'
import { publicFamily } from '../lib/community'
import { councilHref, palaceHref, palaceTabs } from '../lib/palace-routes'
import { FeudalRegister } from './feudal-register'
import { Lineage } from './lineage-explorer'
import { DirectoryForm } from './onboarding'
import { Empty, Emblem, FamilyList, Page, Panel, Portrait, type R, type Search } from './shared'
import { WorldRecord } from './reception'
import { nextFiscalForecast } from '../lib/fiscal-forecast'
import { imperialContribution, imperialPolicy } from '../lib/feudal-tax'
import { HouseBudget, type CashFlow } from './house-budget'
import { WarPalace } from './war-palace'
import { administrationDue } from '../lib/individual-distribution'
import { FiscalForecast } from './fiscal-forecast'

export async function Companions({a,h,context='compagnons'}:{a:Actor;h:R;context?:string}) {
  const members=await rows(pool(),`SELECT p.id,p.account,p.sheet->>'nom' nom,p.profession,p.published,public_rp_identity(p.sheet)->>'formeAdresse' address,
    CASE WHEN p.published THEN p.sheet->>'portrait' END portrait,t.person IS NOT NULL lord,
    ARRAY(SELECT m.role FROM mandates m WHERE m.account=p.account AND m.scope=p.house AND m.role IN ('hommage','conseiller','recruter','intendance') ORDER BY role) roles
    FROM people p JOIN seats s ON s.account=p.account AND s.house=p.house AND s.state='actif'
    LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL WHERE p.house=$1 AND p.state='actif' ORDER BY nom,p.id`,[h.id])
  return <Panel title={context==='conseil'?'Membres du Conseil':'Compagnons de la Maison'}><ul className="palace-members">{members.map(m=><li key={m.id}>
    <Portrait id={m.portrait} name={m.nom}/><div><strong>{m.published && h.listed?<a href={'/personnages/'+m.id+'?palais='+context}>{m.nom}</a>:m.nom}</strong>
    <span>{[m.lord?rankLabel(h.state==='historique'?'DUC':'LORD',m.address):'',catalogue.jobs.find(j=>j.id===m.profession)?.name,...m.roles].filter(Boolean).join(' · ')}</span>
    {m.account!==a.id && <a href={'/jeu/correspondances?onglet=rediger&destinataire='+m.account}>Écrire une missive</a>}</div></li>)}</ul>{!members.length && <Empty>Aucun compagnon actif.</Empty>}</Panel>
}
async function Treasury({a,h,q}:{a:Actor;h:R;q:Search}) {
  const db=pool(),rights=await authority(db,a,h.id)
  if(!rights.read) return <Panel title="Comptes de la Maison"><p>Les comptes collectifs demandent un mandat de Conseil ou d’intendance.</p></Panel>
  const pilot=await economyTest(db), owner=houseAccount(h.id)
  const [stock,grants,cycle,book,worlds]=await Promise.all([
    holdings(db,owner),rows(db,'SELECT kind,goods,issued_at FROM grants WHERE beneficiary=$1 ORDER BY issued_at',[h.id]),
    pilot?latestCycle(db):undefined,
    rows(db,`SELECT o.id,o.kind,o.label,o.cycle,o.created_at,m.resource,m.credit=$1 income,m.quantity,m.fief FROM eco_moves m JOIN eco_operations o ON o.id=m.operation
      WHERE $1 IN(m.credit,m.debit) ORDER BY o.created_at DESC,o.id,m.line`,[owner]),titledWorlds(db),
  ])
  const forecast=pilot?await nextFiscalForecast(db,a):null
  const imperial=forecast?.enabled?await imperialPolicy(db,forecast.cycle):null
  const yields=worlds.filter(w=>w.controller===h.id).map(w=>({w,income:fiefIncome(w)}))
  const at=new Date().toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
  const cycleMoves=cycle?book.filter(e=>e.cycle===cycle.number && e.resource==='C'):[]
  const entries = new Map<string,CashFlow>()
  for(const entry of cycleMoves){
    const row=entries.get(entry.kind) ?? {label:entry.kind,receipts:0,charges:0}
    if(entry.income)row.receipts+=Number(entry.quantity)
    else row.charges+=Number(entry.quantity)
    entries.set(entry.kind,row)
  }
  const projects=cycle&&cycle.state!=='publié'?await rows<{task:keyof typeof projectCosts}>(db,"SELECT task FROM eco_projects WHERE cycle=$1 AND house=$2 AND state='préparé'",[cycle.number,h.id]):[]
  const sustain=cycle?await one(db,`SELECT count(u.id)::int count
    FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    LEFT JOIN war_upkeep_choices choice ON choice.unit=u.id AND choice.cycle=$2
    WHERE g.house=$1 AND (g.place IS NOT NULL OR g.orbit IS NOT NULL) AND NOT coalesce(choice.release,false)`,[h.id,cycle.number]):null
  const mint=stock.find(s=>s.resource==='C')
  const known=yields.flatMap(y=>y.income?[y.income]:[])
  const projected=forecast&&known.length===yields.length?[
    {label:'Production et administration des fiefs contrôlés',receipts:known.reduce((sum,y)=>sum+y.gross,0),charges:known.reduce((sum,y)=>sum+y.admin+(imperial&&y.taxable?imperialContribution(y.gross,y.admin,imperial.rate):0),0)},
    {label:'Transferts féodaux recensés',receipts:forecast.receivable,charges:forecast.payable},
    {label:'Entretien à effectif inchangé (hors renforts)',receipts:0,charges:Number(sustain?.count??0)},
  ]:undefined
  const currentProjects=cycle&&cycle.state!=='publié'?projects.reduce((sum,p)=>sum+(projectCosts[p.task]?.C??0),0):undefined
  const booked=Number(mint?.total??0)
  const upfrontCharges=cycle&&cycle.state!=='publié'
    ? (await administrationDue(db,cycle.number,h.id)).length + Number(sustain?.count??0) + (currentProjects??0)
    : 0
  const closeEstimate=cycle?booked-upfrontCharges:undefined
  const followingEstimate=closeEstimate!==undefined && projected
    ? closeEstimate+projected.reduce((sum,line)=>sum+line.receipts-line.charges,0) : undefined
  const draftOrders=cycle&&q.brouillons==='oui'?await rows(db,`SELECT d.instructions,p.holder FROM war_order_drafts d
    JOIN war_groups g ON g.id=d.army LEFT JOIN fiefs p ON p.id=d.instructions->>'target'
    WHERE d.author=$1 AND d.cycle=$2 AND g.house=$3`,[a.id,cycle.number,h.id]):null
  const draftCosts=draftOrders?.reduce((sum,r)=>{
    const {action,detach,retreats,carrier}=r.instructions
    return sum+(carrier?0:action==='assiéger'?2:['naviguer','transporter','bloquer'].includes(action)?1:['marcher','attaquer','soutenir'].includes(action)||action==='réorganiser'&&detach?.length?1:0)
      +Number(action==='attaquer'&&r.holder&&r.holder!==h.id ? true:false)+Number(Boolean(retreats?.length))
  },0)
  const filtered=book.filter(row=>(!q.cycle||String(row.cycle)===q.cycle)&&(!q.nature||row.kind===q.nature)&&(!q.monde||row.fief===q.monde))
  const formatDate=(d:Date)=>d.toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})
  return <><HouseBudget current={cycle?{cycle:cycle.number,rows:[...entries.values()]}:undefined}
    following={projected&&forecast?{cycle:forecast.cycle,rows:projected}:undefined}
    available={cycle?Number(mint?.available??0):undefined} reserved={cycle?Number(mint?.reserved??0):undefined}
    planned={currentProjects} closeEstimate={closeEstimate} followingEstimate={followingEstimate}
    incompleteness={projected?['Projection partielle à contrôle territorial constant. La clôture courante retient les projets en attente, l’entretien prévu et l’administration des fiefs stériles. Les transports, renforts et contrats futurs restent à chiffrer.']:['Prévision indisponible avec les droits et données actuels.']}/>
    {cycle && <Panel title="Simulation des ordres en préparation">
      <form method="get" action="/jeu/ma-maison"><input name="onglet" type="hidden" value="intendance"/>
        <label><input name="brouillons" type="checkbox" value="oui" defaultChecked={q.brouillons==='oui'}/> Avec mes ordres en préparation</label> <button className="btn quiet">Calculer</button>
      </form>
      {draftCosts!==undefined && <p>{draftOrders?.length} brouillon(s) · {draftCosts} C de mobilisation, occupation et repli estimés. Les passages, l’entretien et les matières sont évalués à part. Le budget officiel reste celui du registre.</p>}
    </Panel>}
    <Panel title="Trésorerie et stocks"><p>{cycle?'Cycle '+cycle.number+' · '+cycle.state+' · Du '+formatDate(cycle.starts)+' au '+formatDate(cycle.ends):'Aucun cycle économique ouvert'} · Situation au {at} (Bruxelles)</p>
    {stock.length?<ul className="eco-list">{stock.map(s=><li key={s.resource+String(s.fief)}><span>{names[s.resource as Resource]}{s.name && ' · '+s.name}</span><b>{s.available} disponibles · {s.reserved} réservés</b></li>)}</ul>:
      <Empty>{cycle?'Aucun avoir inscrit au registre.':'Aucun mouvement comptabilisé. Les dotations reconnues figurent ci-dessous.'}</Empty>}
    {grants.map(g=><p key={g.kind}>Dotation reconnue · {Object.entries(g.goods).map(([k,v])=>v+' '+k).join(' · ')}</p>)}
    {pilot && <p><a href="/jeu/intendance">Intendance et dépôts</a></p>}</Panel>
    <Panel title="Fiefs et revenus">
    {yields.map(({w,income})=>{return <p key={w.id}><a href={palaceHref('domaines')+'#domaine-'+w.id}>{w.name}</a> · {pilot&&income?income.gross+' C bruts et '+income.admin+' C d’administration par cycle':'Revenu prévisionnel indisponible'}</p>})}
    {pilot && <a href="/jeu/fiscalite">Actes fiscaux et tributs</a>}</Panel>
    {pilot && <FiscalForecast a={a}/>}
    <section id="historique"><Panel title="Historique comptable">
    {!!book.length && <form method="get" action="/jeu/ma-maison" className="form"><input name="onglet" type="hidden" value="intendance"/>
      <label>Cycle<select name="cycle" defaultValue={q.cycle??''}><option value="">Tous</option>{[...new Set(book.flatMap(r=>r.cycle?[Number(r.cycle)]:[]))].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Nature<select name="nature" defaultValue={q.nature??''}><option value="">Toutes</option>{[...new Set(book.map(r=>String(r.kind)))].sort().map(k=><option key={k}>{k}</option>)}</select></label>
      <label>Dépôt ou fief<select name="monde" defaultValue={q.monde??''}><option value="">Tous</option>{[...new Set(book.flatMap(r=>r.fief?[String(r.fief)]:[]))].map(id=><option key={id} value={id}>{worlds.find(w=>w.id===id)?.name??id}</option>)}</select></label><button className="btn quiet">Filtrer les écritures</button>
    </form>}{filtered.length?<ol>{filtered.slice(0,100).map((e,i)=><li key={e.id+i} id={'ecriture-'+e.id+'-'+i}>{e.created_at.toLocaleDateString('fr-BE')} · {e.label} · {e.income?'+':'−'}{e.quantity} {e.resource}{e.fief && <> · <a href={palaceHref('domaines')+'#domaine-'+e.fief}>Fief concerné</a></>}</li>)}</ol>:<Empty>Aucune écriture collective pour cette sélection.</Empty>}</Panel></section></>
}
async function Domains({a,h}:{a:Actor;h:R}) {
  const db=pool(), rights=await authority(db,a,h.id)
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
  return <>{!worlds.length && <Empty>Aucun fief ni droit territorial enregistré.</Empty>}
    {worlds.map(w=>{const mapped=chart.find(p=>p.id===w.id), published=atlas.some(p=>p.id===w.id)
      return <section className="panel palace-domain" id={'domaine-'+w.id} key={w.id}>
        {mapped && <img loading="lazy" decoding="async" width={250} height={141}
          src={mapped.sheet.landscape} srcSet={mapped.publishedImage?undefined:mapped.sheet.landscape+'?largeur=250 1x, '+mapped.sheet.landscape+'?largeur=500 2x'} alt={mapped.sheet.alt}/>}
        <div><small>{w.ancestral===h.id?'Fief ancestral':w.holder===h.id?'Fief direct':w.overlord===h.id?'Fief d’une Maison vassale':w.reserved?'Réservation de la Maison':'Territoire contrôlé'}</small><h2>{mapped?.name??w.name}</h2><p>{w.system_name}</p>
        <p>{w.holder_name && <Emblem id={w.holder} name={w.holder_name} image={w.holder_image}/>} Titulaire · {w.holder_name??(w.holder?'Maison non publiée':'Sans titre enregistré')}<br/>Contrôle effectif · {w.control_name??(w.controller?'Maison non publiée':'Aucun contrôleur enregistré')}</p>
        {mapped && <p>Ressources locales · {mapped.sheet.resources}<br/>{mapped.sheet.production}</p>}
        {rights.read && w.controller===h.id && <details><summary>Infrastructures et fortifications</summary>{buildings.filter(b=>b.fief===w.id).map(b=><p key={b.kind}>{b.kind} · cycle {b.active_from} · {b.damaged?'endommagé':'en état'}</p>)}{!buildings.some(b=>b.fief===w.id)&&<p>Aucun ouvrage enregistré.</p>}<a href="/jeu/intendance">Projets de construction</a> · <a href={palaceHref('guerre')}>Commandement et garnison</a></details>}
        {history.some(n=>n.fief===w.id) && <details><summary>Historique des noms officiels</summary>{history.filter(n=>n.fief===w.id).map(n=><p key={n.recorded_at.toISOString()}>{n.recorded_at.toLocaleDateString('fr-BE')} · {n.previous_name} → {n.new_name}</p>)}</details>}
        <nav className="player-local">{published && <a href={'/atlas/'+w.id+'?palais=domaines'}>Consulter l’Atlas</a>}{mapped && <a href={'/carte?monde='+w.id+'&palais=domaines'}>Situer sur la carte</a>}</nav></div>
        {w.ancestral===h.id && <WorldRecord id={w.id} member account={a.id}/>}</section>})}</>
}
export async function HousePalace({a,q}:{a:Actor;q:Search}) {
  const db=pool(), m=await member(db,a.id)
  if(!m)redirect('/accueil')
  const h=(await one(db,'SELECT * FROM houses WHERE id=$1',[m.house]))!
  const tab=q.onglet??'intendance'
  if(tab==='conseil'||tab==='diplomatie')redirect(councilHref(tab==='diplomatie'?'diplomatie':'salle'))
  const key=tab==='synthese'?'intendance':['membres','gestion'].includes(tab)?'compagnons':tab
  if(!palaceTabs.some(([id])=>id===key))notFound()
  const manage=h.founder===a.id || await allowed(db,a,'recruter',h.id) || await allowed(db,a,'hommage',h.id)
  if(tab==='gestion' && !manage)notFound()
  if(key==='guerre')return <WarPalace a={a} q={q}/>
  if(key==='lignage' && h.listed)return <Lineage id={h.id} q={q} mine/>
  const fief=key==='intendance'?await one(db,'SELECT name FROM fiefs WHERE ancestral=$1',[h.id]):undefined
  const seat=key==='intendance'?await courtSeat(db,a.id):null
  const guild=seat?.chamber==='guildes'&&societies[seat.seat]
  return <Page title={palaceTabs.find(([id])=>id===key)![1]} kicker={'Maison '+h.name}>
    {key==='intendance' && <><p>Fief ancestral · {fief?.name??'En attente d’investiture'}</p>{guild && <a href={'/institutions/'+seat!.seat}>{guild.name} · Mon siège impérial</a>}<Treasury a={a} h={h} q={q}/></>}
    {key==='vassalite' && <FeudalRegister a={a} house={h.id} lord={m.lord}/>}
    {key==='domaines' && <Domains a={a} h={h}/>}
    {key==='compagnons' && <><Companions a={a} h={h}/>{manage && <Panel title="Gestion des compagnons">{h.founder===a.id && <DirectoryForm h={h} back={palaceHref('compagnons')}/>}<a href="/recrutement">Candidatures et recrutements</a></Panel>}</>}
    {key==='lignage' && <Panel title="Registre généalogique"><FamilyList items={await publicFamily(db,h.id)}/><a href="/jeu/registre">Mes actes de lignage</a></Panel>}
  </Page>
}
