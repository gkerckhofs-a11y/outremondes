import { Honours } from './honours'
import type { ReactNode } from 'react'
import { auraBalance } from '../lib/aura'
import { ownDeathRequest } from '../lib/aura-death'
import { catalogue } from '../lib/catalogue'
import { getPerson } from '../lib/characters'
import { privatePublicProfile, publicPeople } from '../lib/community'
import { comptoirEnabled, comptoirPath } from '../lib/comptoirs-rules'
import { characterHref, characterTab, personalNavigation,personalLink, type CharacterTab } from '../lib/character-routes'
import { one, pool, rows, type Actor } from '../lib/db'
import { lifeStatus } from '../lib/dynasty-tree'
import { activeCivil, activeMember, available, economyTest, latestCycle, personalAccount } from '../lib/economy-ledger'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { rankLabel } from '../lib/identity'
import { individualModule } from '../lib/individual-modules'
import { imperialOffices, imperialRecipe } from '../lib/imperial-appointments'
import { commissionSql } from '../lib/imperial-commissions'
import { ownSouffleOffices, souffleEnabled } from '../lib/souffle-offices'
import { CharacterChronicles } from './character-chronicles'
import { IdentityDetails } from './identity'
import { Career } from './player-home'
import { PublicProfileFacts, PublicProfileProvenance } from './public-profile-facts'
import { Empty, Emblem, LinkBtn, Panel, Portrait, type R, type Search } from './shared'
import { Terminal } from './workspace'
import { MonNexus } from './mon-nexus'
import { secretsOpen } from '../lib/secrets'
import { isResearchView, researchHome } from '../lib/secrets-navigation'
import { SectionTabs } from './section-tabs'
import { item, type NavItem } from '../lib/section-navigation'
import { careerCurrent, careerServices } from '../lib/career-actions'

const dates = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'medium', timeZone: 'Europe/Brussels' })
const tabSymbols = ['✧', '◇', '✦', '♜', '⌘', '≡']

async function recordedTitles(p: R) {
  return rows(pool(), `
    SELECT t.house,t.act,t.ended_at,h.name,act.created_at,act.kind,CASE WHEN (SELECT mode FROM launch_v54 WHERE singleton)<>'legacy' AND t.ended_at IS NULL THEN coalesce(r.rank,act.details->>'rang') ELSE act.details->>'rang' END rank
    FROM titles t JOIN acts act ON act.id=t.act AND act.house=t.house JOIN houses h ON h.id=t.house LEFT JOIN house_ranks_v54 r ON r.id=t.house
    WHERE t.person=$1 ORDER BY t.ended_at NULLS FIRST,act.created_at DESC,t.house
  `, [p.id])
}

function titleName(t: R, p: R) {
  return recognizedHouseTitle(t.house,t.kind,t.rank,p.sheet.formeAdresse)
}

export async function PersonalHeader({ a, p, tab, compact = false, archived = false, navigationPath = '/personnage', navigationView }: {
  a: Actor; p: R; tab: CharacterTab; compact?: boolean; archived?: boolean; navigationPath?: string; navigationView?: string
}) {
  const db = pool()
  const [house, titles, member, pilot, published] = await Promise.all([
    one(db, 'SELECT name,image FROM houses WHERE id=$1', [p.house]),
    recordedTitles(p),
    archived ? null : activeCivil(db, a.id),
    economyTest(db),
    p.published ? one(db, publicPeople + ' AND p.id=$1', [p.id]) : null,
  ])
  const [aura, cycle] = await Promise.all([
    !archived && p.state==='actif' ? auraBalance(db, a, p.id) : null,
    !archived && p.state==='actif' && pilot ? latestCycle(db) : null,
  ])
  const credits = cycle ? await available(db, personalAccount(p.id), 'C') : null
  const title = titles.find(t => !t.ended_at && t.house === p.house)
  const job = catalogue.jobs.find(j => j.id === p.profession)
  let children: NavItem[] = [], selected = ''
  if(!archived && member) {
    if(tab==='nexus') {
      children=[item('nexus','Tableau de bord',characterHref('nexus'))]
      const privateResearch=navigationPath==='/jeu/secrets'&&isResearchView(navigationView)
      if(privateResearch||await secretsOpen(db))children.push(item('recherches','Mes recherches',researchHome))
      if(compact&&navigationPath==='/jeu/sante')children.push(item('sante','Santé','/jeu/sante?origine=personnage'))
      selected=privateResearch?'recherches':navigationPath==='/jeu/sante'?'sante':'nexus'
    } else if(tab==='carriere') {
      children=pilot?careerServices.filter(s=>member.house||!['parcours','guildes'].includes(s.id)):[careerServices[0]]
      selected=careerCurrent(navigationPath,navigationView)
    } else if(tab==='patrimoine') {
      children=[item('synthese','Synthèse',characterHref('patrimoine'))]
      if(pilot) {
        children.push(item('bourse','Bourse','/jeu/intendance?vue=personnel'))
        if(navigationPath==='/jeu/possessions'||await individualModule(db,'possessions')||await one(db,'SELECT 1 FROM possessions WHERE owner=$1 LIMIT 1',[p.id]))children.push(item('possessions','Mes possessions','/jeu/possessions'))
        if(cycle||navigationView==='echanges')children.push(item('echanges','Échanges et comptoir','/jeu/possessions?vue=echanges'))
      }
      selected=navigationPath==='/jeu/intendance'?'bourse':navigationPath==='/jeu/possessions'?navigationView==='echanges'?'echanges':'possessions':'synthese'
    }
  }
  return <header className={'personal-header' + (compact ? ' personal-header-compact' : '')}>
    {!archived && member && pilot && <a className="character-back" href="/personnage">← Mon personnage</a>}
    <div className="personal-banner">
      <div className="personal-portrait">
        {p.sheet.portrait ? <Portrait id={p.sheet.portrait} name={p.sheet.nom}/> : <span aria-hidden="true">♙</span>}
      </div>
      <div className="personal-name">
        <p className="eyebrow">{archived ? 'Archives du personnage' : 'Mon personnage'}</p>
        {compact ? <p className="personal-display-name">{p.sheet.nom}</p> : <h1>{p.sheet.nom}</h1>}
        <p>{[title && titleName(title,p), house?.name??'Sans Maison', job?.name].filter(Boolean).join(' · ')}</p>
      </div>
      {house && <div className="personal-arms"><Emblem id={p.house} name={house.name} image={house.image}/></div>}
      {!archived && <div className="personal-indicators">
        {aura && <a href={characterHref('nexus')}><strong>{aura.available}</strong> Aura disponible</a>}
        {credits !== null && <a href={characterHref('patrimoine')}><strong>{credits}</strong> {credits === 1 ? 'crédit personnel' : 'crédits personnels'}</a>}
        <a href={characterHref('carriere')+(member&&job?'#competences-metier':'')}><strong>{p.skills.length}</strong> {p.skills.length===1 ? 'compétence' : 'compétences'}</a>
      </div>}
      {!compact && !archived && <div className="personal-shortcuts">
        {p.state === 'actif' && pilot && comptoirEnabled() && <a href={comptoirPath}>Boutiques de l’Imperium</a>}
        <a href={characterHref('nexus','parametres')}><span aria-hidden="true">⚙</span> Paramètres du personnage</a>
        {published && <a href={'/personnages/' + p.id}>Voir ma fiche publique</a>}
      </div>}
    </div>
    {!archived && <SectionTabs className="personal-tabs" label="Dans mon personnage" current={['lignage','chroniques'].includes(tab)?'dignites':tab}
      items={personalNavigation.map(([id,label],index)=>({id,label,href:personalLink(id),symbol:tabSymbols[index]}))}/>}
    {children.length>1 && <SectionTabs level={3} label="Dans cette rubrique du personnage" items={children} current={selected}/>}
  </header>
}

export async function PersonalToolContext({ a, tab, path, view }: { a: Actor; tab: CharacterTab; path?: string; view?: string }) {
  const person = await getPerson(pool(), a.id)
  if (person?.state !== 'actif') return null
  return <div className="wrap personal-tool-header"><PersonalHeader a={a} p={person} tab={tab} compact navigationPath={path} navigationView={view}/></div>
}

async function Identity({ a, p }: { a: Actor; p: R }) {
  const db = pool()
  const [publicIdentity, published, aura, death] = await Promise.all([
    privatePublicProfile(db,a.id),
    p.published ? one(db, publicPeople + ' AND p.id=$1', [p.id]) : null,
    auraBalance(db,a,p.id),
    ownDeathRequest(db,a,p.id),
  ])
  const shape = lifeStatus({ life: p.sheet.vie || '', death: p.sheet.décès || '' })
  const job = catalogue.jobs.find(j=>j.id===p.profession)
  return <>
    <Panel title="État civil">
      <dl className="personal-facts">
        <div><dt>Statut</dt><dd>{shape.label}</dd></div>
        {p.sheet.origine && <div><dt>Origine</dt><dd>{p.sheet.origine}</dd></div>}
        {job && <div><dt>Métier</dt><dd>{job.name}</dd></div>}
        {p.sheet.croyance && <div><dt>Croyance</dt><dd>{p.sheet.croyance}</dd></div>}
      </dl>
    </Panel>
    <Panel title="Présentation publique">
      <p>{published ? 'La fiche est publiée.' : p.published ? 'La fiche reste invisible au public tant que votre Maison ne remplit pas les conditions de publication.' : 'La fiche est privée.'}</p>
      {p.sheet.présentation && <p className="personal-prose">{p.sheet.présentation}</p>}
      {publicIdentity && <details className="record"><summary>Aperçu des informations publiques</summary>
        <PublicProfileFacts p={publicIdentity} preview/>
        <PublicProfileProvenance p={publicIdentity}/>
      </details>}
    </Panel>
    <Panel title="Mes informations personnelles">
      <IdentityDetails identity={p.sheet}/>
      {p.sheet.ban && <p>Fonction de ban · {p.sheet.ban}</p>}
      <a href={characterHref('chroniques')}>Ouvrir mes chroniques privées</a>
    </Panel>
    {(aura || death) && <Panel title="Paramètres du personnage">
      <a href={characterHref('identite','cloture')}>Clôture du Nexus</a>
    </Panel>}
  </>
}

async function Dignities({ a, p }: { a: Actor; p: R }) {
  const db = pool()
  const [government, religious, economy] = await Promise.all([imperialRecipe(db), souffleEnabled(db), economyTest(db)])
  const [titles, appointments, commissions, offices, knight, dignitaries, honours] = await Promise.all([
    recordedTitles(p),
    government ? rows(db, 'SELECT document,office,state,started_at,ended_at FROM imperial_appointments WHERE nominee=$1 AND nominee_account=$2 ORDER BY ended_at NULLS FIRST,started_at DESC', [p.id,a.id]) : [],
    government ? rows(db, 'SELECT * FROM ('+commissionSql+') c WHERE c.candidate=$1 AND c.candidate_account=$2 ORDER BY c.created_at DESC', [p.id,a.id]) : [],
    religious ? ownSouffleOffices(db,p.id) : [],
    economy ? one(db, 'SELECT k.chapter,k.act,a.signed_at FROM pro_knights k JOIN nobility_acts a ON a.id=k.act WHERE k.person=$1', [p.id]) : null,
    rows(db,'SELECT id,label,kind,granted_at,ended_at FROM imperial_dignities_v541 WHERE person=$1 ORDER BY granted_at DESC',[p.id]),
    rows(db,'SELECT n.house,n.label,n.awarded_at,h.name FROM house_honours_v54 n JOIN houses h ON h.id=n.house WHERE n.person=$1',[p.id]),
  ])
  type Dignity = { key: string; label: string; from?: Date; until?: Date; status: string; active: boolean }
  const register: Dignity[] = [
    ...titles.map(t=>({ key:t.act, label:titleName(t,p)+' · '+t.name, from:t.created_at, until:t.ended_at,
      status:t.ended_at?'Terminée':'En vigueur', active:!t.ended_at })),
    ...appointments.map(n=>({ key:n.document, label:imperialOffices[n.office as keyof typeof imperialOffices].title,
      from:n.started_at, until:n.ended_at, status:n.state, active:n.state==='en fonction' })),
    ...commissions.map(c=>({ key:c.id, label:'Commissariat impérial · '+c.house_name, from:c.effective_at, until:c.closed_at,
      status:c.active?'En fonction':c.closure || (c.published_at?'Publié':c.accepted_at?'Accepté':'Proposé'), active:c.active })),
    ...offices.map(o=>({ key:o.id, label:o.role+' · '+o.tradition+' · '+o.place, from:o.accepted_at, until:o.ended_at,
      status:o.expired?'Échu':o.state, active:o.state==='active'&&!o.expired })),
    ...dignitaries.map(d=>({key:d.id,label:d.label+(d.kind==='distinction'?' · Distinction impériale':d.kind==='mission'?' · Mission impériale':' · Cour des Sceaux'),
      from:d.granted_at,until:d.ended_at,status:d.ended_at?'Terminée':'En vigueur',active:!d.ended_at})),
    ...honours.map(d=>({key:d.house+'/'+d.label,label:d.label+' · Maison '+d.name,from:d.awarded_at,status:'Distinction interne',active:true})),
  ]
  if (knight) register.push({key:knight.act,label:rankLabel('CHEVALIER',p.sheet.formeAdresse)+' · '+knight.chapter,
    from:knight.signed_at,status:'Investiture reconnue',active:true})
  const list = (items: Dignity[]) => <ul className="personal-register">{items.map(d => <li key={d.key}>
    <strong>{d.label}</strong> <span>· {d.status}</span>
    {d.from && <time dateTime={d.from.toISOString()}>{dates.format(d.from)}</time>}
    {d.until && <time dateTime={d.until.toISOString()}>Fin · {dates.format(d.until)}</time>}
    <small>Référence · {d.key}</small>
  </li>)}</ul>
  const active = register.filter(d=>d.active)
  const other = register.filter(d=>!d.active)
  return <>
    <Panel title="Mes dignités en vigueur">{active.length ? list(active) : <Empty>Vous n’exercez aucune dignité pour le moment.</Empty>}</Panel>
    {other.length > 0 && <Panel title="Démarches et historique">{list(other)}</Panel>}
    {government && <p><a href="/institutions/gouvernement">Consulter le Gouvernement impérial</a></p>}
  </>
}

export async function ActiveCharacter({ a, p, q, edit, nobility, family }: {
  a: Actor; p: R; q: Search; edit: ReactNode; nobility: ReactNode; family: ReactNode
}) {
  const tab = characterTab(q.onglet)
  const editing = tab==='nexus' && (q.onglet==='modifier' || q.vue==='modifier')
  const closing = tab==='nexus' && q.vue==='cloture'
  const parameters = tab==='nexus' && (q.vue==='parametres' || q.onglet==='identite')
  return <main className="wrap page personal-dossier" id="contenu">
    <PersonalHeader a={a} p={p} tab={tab}/>
    {tab==='nexus' && (editing ? edit : closing ? <Terminal a={a} personal="cloture"/> : parameters ? <><div className="actions"><a href={characterHref('nexus')}>Retour à Mon Nexus</a><LinkBtn href={characterHref('identite','modifier')}>Modifier mon identité</LinkBtn></div><Identity a={a} p={p}/></> : <><MonNexus a={a} p={p} q={q}/><div id="nexus-aura"><Terminal a={a} personal="nexus"/></div></>)}
    {tab==='patrimoine' && <Terminal a={a} personal="patrimoine"/>}
    {tab==='carriere' && <Career a={a}/>}
    {['dignites','lignage','chroniques'].includes(tab) && <div className="legend">
      <div className="legend-title"><h2>Ma légende</h2><nav aria-label="Ma légende">
        <a href="#dignites">Dignités</a><a href="#honneurs">Mes honneurs</a><a href="#lignage">Lignage</a><a href="#chroniques">Chroniques</a>
      </nav></div>
      <section id="dignites"><Dignities a={a} p={p}/>{nobility}<Honours a={a} person={p.id} name={p.sheet.nom}/></section>
      <section id="lignage">{family}</section>
      <section id="chroniques"><CharacterChronicles a={a} p={p} q={q} editable={Boolean(await activeMember(pool(),a.id))}/></section>
    </div>}
  </main>
}

export async function ArchivedCharacter({ a, p, q }: { a: Actor; p: R; q: Search }) {
  const [header, chronicles] = await Promise.all([
    PersonalHeader({a,p,tab:'chroniques',archived:true}),
    CharacterChronicles({a,p,q,editable:false}),
  ])
  return <main className="wrap page personal-dossier" id="contenu">
    {header}
    <Panel title="Décès reconnu"><LinkBtn href="/jeu/patrimoine">Consulter les archives de mon Nexus</LinkBtn></Panel>
    {chronicles}
  </main>
}
