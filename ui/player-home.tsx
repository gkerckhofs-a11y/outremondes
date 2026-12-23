import {actionQueue} from '../lib/nexus-actions'
import {PendingActions} from './pending-actions'
import {NEXUS} from '../lib/nexus-rules'
import {landscapeHref} from '../lib/world-sheet'
import {notices,noticeLink} from '../lib/notification-links'
import {Highlights} from './nexus-inbox'
import {news as inboxNews} from '../lib/nexus-inbox'
import {responsibilities} from '../lib/nexus-alerts'
import {nexusReturn,diplomaticNews,researchAffairs} from '../lib/nexus-return'
import {NexusVisit} from './nexus-visit'
import {ActivationCard} from './activation'
import {nexusSituation} from './nexus-situation'
import { healthDesk } from '../lib/fictional-health'
import { myCaptivity } from '../lib/ransoms'
import { CaptivityStatusCard } from './captivity-status'
import {DiscoverTabs} from "./tab-tour"
import { CollectionCard } from './editorial-art'
import { courtArt } from '../lib/editorial-art'
import { redirect } from 'next/navigation'
import { one, pool, rows, type Actor } from '../lib/db'
import { dailyAgenda, type DailyItem } from '../lib/daily-agenda'
import { houseRoom } from '../lib/court'
import { economyTest, latestCycle, available, personalAccount } from '../lib/economy-ledger'
import { auraBalance } from '../lib/aura'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { civilLocationSummary } from '../lib/civil-travel'
import { careerFacts } from '../lib/career-context'
import { characterHref } from '../lib/character-routes'
import { meetingRules } from '../lib/aura-meetings'
import { guideMarks, guidePath, guideProgress, suggestions, welcomeMark, welcomeOpen } from '../lib/player-guide'
import { professionOffices } from '../lib/profession-office'
import { Preceptor } from './preceptor'
import { TodayWelcome } from './today-welcome'
import { contextFor } from '../lib/guide-context'
import { JobPortrait } from './job-portrait'
import { IntentFinder } from './intent-finder'
import { activePlayer, member } from '../lib/politics'
import { oraclePath, oracleReader } from '../lib/oracle-recipe'
import { Empty, Page, Panel, Portrait } from './shared'
import { courtCollections, courtTabs } from '../lib/section-navigation'
import { CareerWorkbench } from './career-workbench'
import {comptoirEnabled,comptoirPath} from '../lib/comptoirs-rules'
const date = new Intl.DateTimeFormat('fr-BE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Brussels',
})
function Schedule({ items, empty }: { items: DailyItem[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <ul className="player-tasks">
      {items.map((i) => (
        <li key={i.key}>
          <a href={i.href}>{i.label}</a>
          {i.when && <time dateTime={i.when.toISOString()}>{date.format(i.when)}</time>}
        </li>
      ))}
    </ul>
  )
}
export async function Today({ a, q={} }: { a: Actor; q?:Record<string,string> }) {
  const db = pool(),
    p = await activePlayer(db, a.id)
  if(p && !p.house) {
    const [pilot,marks,recap,profile]=await Promise.all([
      economyTest(db),guideMarks(db,a.id,p.person),nexusReturn(db,a.id,p.person),
      one(db,'SELECT profession FROM people WHERE id=$1',[p.person]),
    ])
    const read=marks.includes(welcomeMark),welcome=welcomeOpen(marks,recap.first)
    const progress=guideProgress(pilot,marks,recap.first,Date.now(),true)
    const office=professionOffices[profile?.profession]
    if(q.vue==='guide'){
      return <Page title="Que puis-je faire ?" kicker={'Tutoriel · '+p.name} intro="Le Précepteur vous guide pas à pas. Vous pouvez jouer sans Maison et choisir les activités qui vous intéressent. Chaque étape est facultative.">
        <nav className="actions guide-shortcuts" aria-label="Orientation"><a href="/jeu">Retour à Aujourd’hui</a><a href="#precepteur">Tutoriel du Précepteur</a><a href="#activites">Trouver une activité</a><a href="#bienvenue">Relire le guide d’accueil</a></nav>
        <Preceptor person={p.person} marks={marks} pilot={pilot} independent expanded/>
        <Panel title={office?.title??'Mon métier'} id="activites"><p>{'Découvrez les connaissances, les compétences et les activités accessibles à votre personnage.'}</p><a className="button" href={characterHref('carriere')}>Ouvrir mon bureau de métier</a></Panel>
        <Panel title="Découvrir le monde et faire des rencontres"><nav className="actions"><a href="/atlas">Explorer l’Atlas</a><a href="/jeu/correspondances?onglet=rediger">Écrire une missive</a>{pilot&&<a href="/jeu/voyages">Préparer un voyage</a>}<a href="/rencontres">Rencontres à venir</a><a href="/jeu/politique?vue=sans-maison">Salon des Sans Maison</a><a href="/accueil">Mes candidatures</a></nav></Panel>
        <TodayWelcome person={p.person} onGuide read={read}/>
      </Page>
    }
    const [wallet,position,credits,project,feed]=await Promise.all([auraBalance(db,a,p.person),civilLocationSummary(db,a),available(db,personalAccount(p.person),'C'),one(db,"SELECT h.id,h.name FROM seats s JOIN houses h ON h.id=s.house WHERE s.account=$1 AND s.state='préparatoire'",[a.id]),inboxNews(db,a.id)])
    const pending=await actionQueue(a.id,a.elevated)
    return <Page title="Aujourd’hui" kicker={p.name+" · Sans Maison"}>
      {welcome&&<TodayWelcome person={p.person} expanded/>}
      <section className="today-brief" id="mon-nexus">
        <div className="today-heading"><div><h2>Mon Nexus</h2><p>Vous êtes libre de choisir votre allégeance.</p>{position?.world&&<p>Votre position : {position.name}</p>}</div><a className="today-guide" href={guidePath}>Que puis-je faire ?</a></div>
        <div className="today-meters"><span><strong>{wallet?.available??0}</strong> points d’Aura</span><span><strong>{credits}</strong> crédits</span><a href="/personnage">Mon personnage</a><a href="/jeu/voyages">Voyager ailleurs</a></div>
      </section>
      {!welcome&&<TodayWelcome person={p.person} read={read}/>}
      <PendingActions items={pending} compact/>
      <NexusVisit/>
      <div className="today-columns">
        <div>
          {progress.show&&<Preceptor person={p.person} marks={marks} pilot={pilot} independent/>}
          {!progress.show&&<nav className="today-guide-links"><a href={guidePath+'#precepteur'}>{progress.finished?'Revoir':'Reprendre'} le tutoriel du Précepteur</a></nav>}
          <Highlights feed={feed} detained={false}/><p><a href="/jeu/notifications">Toutes mes notifications</a></p>
        </div>
        <div>
          <Panel title={office?.title??'Mon métier'}><p>{'Découvrez les connaissances, les compétences et les activités accessibles à votre personnage.'}</p><a className="button" href={characterHref('carriere')}>Mon bureau de métier</a></Panel>
          <Panel title={project?'Mon projet de Maison':'Trouver ma place'}>{project&&<p><a href={'/fondation/'+project.id}>{project.name}</a> · Vous restez libre de jouer pendant sa préparation.</p>}<p>Rencontrez les recruteurs et posez vos questions dans le salon. Une Maison donnera accès aux mandats et aux affaires politiques, si vous souhaitez en rejoindre une.</p><div className="actions"><a className="button" href="/jeu/politique?vue=sans-maison">Salon des Sans Maison</a><a href="/accueil">Mes candidatures</a><a href="/maisons">Découvrir les Maisons</a></div></Panel>
          <Panel title="Mes rencontres"><a href="/rencontres">Rencontres à venir</a> · <a href="/jeu/rencontres">Mon carnet</a></Panel>
        </div>
      </div>
    </Page>
  }
  if (!p && q.vue==='guide'){
    const priority=await ActivationCard({a,guide:true})
    if(priority)return <Page title="Que puis-je faire ?" kicker="Le Précepteur">{priority}</Page>
  }
  if (!p) redirect('/accueil')
  const pilot = await economyTest(db)
  if(q.vue==='guide'){
    const [facts,marks,meetings,returnVisit]=await Promise.all([careerFacts(db,a),guideMarks(db,a.id,p.person),pilot?meetingRules(db):null,nexusReturn(db,a.id,p.person)])
    const progress=guideProgress(pilot,marks,returnVisit.first)
    if(!progress.show&&!progress.finished&&!marks.includes('pause'))marks.push('pause')
    if(!facts)redirect('/accueil')
    const context=contextFor(q.origine||'')
    const beginner=progress.stage?.id==='premier-jour'&&progress.show&&!q.origine&&!q.q
    const mentor=<Preceptor person={p.person} marks={marks} pilot={pilot} expanded/>
    return <Page title="Que puis-je faire ?" kicker={'Tutoriel · '+p.name} intro="Le Précepteur est votre tutoriel facultatif. Suivez les étapes à votre rythme ou choisissez une activité qui vous intéresse. Les propositions tiennent compte de votre métier et de vos mandats. Dépliez « Tutoriel pas à pas » pour apprendre à la réaliser.">
      <details className="panel"><summary>Rejoindre ou fonder une Maison</summary><p>Dès que le recruteur accepte votre candidature, votre place est confirmée. Une invitation reçue reste à accepter. Sur votre accueil, choisissez « Ouvrir ma fiche » puis « Valider mon personnage » après avoir rempli les étapes.</p><p>Pour fonder votre Maison, partez d’un compte vérifié sans place occupée. Choisissez votre Maison ducale, préparez votre identité et vos armes, réunissez vos compagnons, puis suivez la demande d’hommage et l’examen du dossier. Une pause des nouvelles fondations laisse les projets existants accessibles.</p><p>Pour signaler une difficulté à la Régie, ouvrez Mon Nexus → Faire un retour.</p></details>
      <nav className="actions guide-shortcuts" aria-label="Orientation"><a href="/jeu">Retour à Aujourd’hui</a><a href="#precepteur">Tutoriel du Précepteur</a><a href="#activites">Trouver une activité</a><a href="#bienvenue">Relire le guide d’accueil</a><DiscoverTabs/></nav>
      {context&&<aside className="guide-context"><strong>{context[0]}</strong> · {context[1]}</aside>}
      {beginner&&mentor}
      <IntentFinder beginner={beginner} startGroup={context?.[2]} items={suggestions(facts,meetings?{minimum:meetings.minimum,maximum_per_cycle:meetings.maximum_per_cycle}:null)} initial={(q.q||'').slice(0,100)}/>
      {!beginner&&mentor}
      <TodayWelcome person={p.person} onGuide read={marks.includes(welcomeMark)}/>
    </Page>
  }
  const cases=pilot?(await healthDesk(pool(),a))?.cases??[]:[]
  const records=cases.filter(c=>c.patient&&c.live&&c.state!=='clos')
  const detention=pilot?await myCaptivity(a):null
  const [room, profile, day, news, cycle, aura, oracle,marks,position,credits,updates,recap,feed] = await Promise.all([
    houseRoom(db, p.house),
    one(
      db,
      "SELECT (SELECT hp FROM nexus_vitals WHERE person=p.id) hp,p.profession,p.sheet->>'formeAdresse' address,p.sheet->>'portrait' portrait,act.kind,               CASE WHEN (SELECT mode FROM launch_v54 WHERE singleton)<>'legacy' THEN coalesce(fr.rank,act.details->>'rang') ELSE act.details->>'rang' END rank FROM people p        LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL        LEFT JOIN acts act ON act.id=t.act AND act.house=t.house LEFT JOIN house_ranks_v54 fr ON fr.id=t.house WHERE p.id=$1",
      [p.person],
    ),
    dailyAgenda(db, a.id, p.house, pilot),
    rows(
      db,
      'SELECT id,title,publish_at FROM imperial_dispatches WHERE NOT withdrawn AND publish_at<=now() ORDER BY publish_at DESC,id LIMIT 4',
    ),
    pilot ? latestCycle(db) : undefined,
    auraBalance(db, a, p.person),
    oracleReader(db,a),
    guideMarks(db,a.id,p.person),
    pilot?civilLocationSummary(db,a):null,
    pilot?available(db,personalAccount(p.person),'C'):null,
    notices(db,a.id,false,5),
    nexusReturn(db,a.id,p.person),inboxNews(db,a.id),
  ])
  const [ongoing,diplomacy]=await Promise.all([
    pilot&&!detention?researchAffairs(db,a.id):[] as DailyItem[],
    recap.since&&!detention?diplomaticNews(db,a.id,recap.since):[],
  ])
  const since=recap.since
  const houseNews=since&&!detention?day.agenda.filter(i=>i.houseUpdate&&i.houseUpdate>since)
    .map(i=>({...i,label:'Rencontre de Maison · '+i.label})):[]
  const changes:DailyItem[]=[...houseNews,...diplomacy]
  const arrival=position?.tripId?position.arrivalAt:null
  const now=new Date()
  const due=arrival&&arrival<=now
  const dayFormat=new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels'})
  const sameDay=arrival&&dayFormat.format(arrival)===dayFormat.format(now)
  if(!detention&&records?.length)ongoing.push({key:'health',label:'Consulter mon suivi médical',href:'/jeu/sante',when:new Date(Math.min(...records.map(c=>new Date(c.until_at).getTime())))})
  if(!detention){
    const tasks=await responsibilities(db,a,cycle?.trading?cycle.number:undefined)
    for(const task of tasks)ongoing.push({...task,when:task.key.startsWith('mission-')?undefined:cycle?.ends})
    for(const c of cases.filter(c=>!c.patient&&c.live&&c.state==='actif'))
      ongoing.push({key:'soin-'+c.id,label:'Consultation · '+c.name,href:'/jeu/sante',when:c.until_at})
  }
  const progress=guideProgress(pilot,marks,recap.first)
  const read=marks.includes(welcomeMark)
  const welcome=!detention&&welcomeOpen(marks,recap.first)
  const finished=progress.finished
  const showGuide=!detention&&progress.show
  const pending=await actionQueue(a.id,a.elevated)
  const pendingKeys=new Set(pending.map(x=>x.key))
  const affairs=detention?[]:ongoing.filter(x=>!pendingKeys.has(x.key)).sort((a,b)=>(a.when?.getTime()??Infinity)-(b.when?.getTime()??Infinity))
  const discussions=feed.threads.filter(x=>since&&x.stamp>since&&!x.topic.startsWith('imperium/')).length
  const recent=[
    {key:'discussions',count:discussions,label:discussions===1?'message non lu dans vos espaces':'messages non lus dans vos espaces',href:'/jeu/notifications?filtre=fils'},
    {key:'letters',count:recap.letters,label:recap.letters===1?'missive reçue':'missives reçues',href:'/jeu/correspondances'},
    {key:'alerts',count:recap.alerts,label:recap.alerts===1?'notification':'notifications',href:'/jeu/notifications'},
    {key:'dispatches',count:recap.dispatches,label:recap.dispatches===1?'dépêche impériale':'dépêches impériales',href:'/actualite'},
  ].filter(item=>item.count>0&&(!detention||item.key==='letters'))
  const agenda=detention?null:<Panel title="Agenda">
        <Schedule items={day.agenda} empty="Votre agenda est libre." />
        <a href="/jeu/politique?vue=saison#calendrier-imperial">Calendrier impérial</a>
      </Panel>
  const newsPanel=<Panel title="Actualités">
        {news.length ? (
          <ul>
            {news.map((n) => (
              <li key={n.id}>
                <a href={'/actualite#annonce-' + n.id}>{n.title}</a>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Aucune annonce publiée.</Empty>
        )}
        <a href="/gazette">Lire la Gazette</a>
      </Panel>
  const office=professionOffices[profile?.profession]
  const title = p.lord ? recognizedHouseTitle(p.house, profile?.kind, profile?.rank, profile?.address) : ''
  return (
    <Page
      title="Aujourd’hui"
      room={room}
      kicker={['Maison ' + room?.name, title, p.name].filter(Boolean).join(' · ')}
      intro={cycle ? 'Cycle ' + cycle.number + ' · ' + cycle.state : 'Dans l’attente du premier cycle'}
    >
      {detention&&<CaptivityStatusCard status={detention}/>}
      {!!records?.length&&<section className="panel"><h2>Mon carnet de santé</h2>
        {records.map(c=><details key={c.id}><summary>{c.state==='actif'?'Scène en cours':'Scène proposée'} · {new Date(c.until_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})}</summary>
          <p>{c.symptom}</p><p>{c.adjustment}</p></details>)}
        <a href="/jeu/sante">Ouvrir mon carnet</a> · <a href="/bibliotheque/medecine">Consulter le Codex médical</a></section>}
      {pilot&&await nexusSituation({person:p.person,captive:!!detention,position,showLocation:false})}
      {welcome&&<TodayWelcome person={p.person} expanded/>}
      <div className="today-brief" id="mon-nexus">
        {!detention&&<div className="mobile-greeting">
          {position&&!position.tripId&&<picture><source media="(max-width: 900px)" srcSet={landscapeHref(position.world)+'?largeur=640'}/><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="/></picture>}
          <small>{[cycle&&'Cycle '+cycle.number+' · '+cycle.state,title||room?.name].filter(Boolean).join(' · ')}</small>
          <strong>Bonjour, {p.name}</strong>
        </div>}
        <div className="today-heading">
          {profile?.portrait&&<Portrait id={profile.portrait} name={p.name}/>}
          <div><h2>Mon Nexus</h2>
            {!detention&&pilot&&(!position
              ? <a href="/jeu/voyages">Choisir ma position</a>
              : <>
                <div>{position.tripId
                  ? <>Je voyage vers <strong>{position.destinationName}</strong>.</>
                  : <>Je suis sur la planète <a href="/jeu/ma-planete"><strong>{position.name}</strong></a>.</>}</div>
                {arrival&&!due&&<div>Arrivée prévue {sameDay?'à '+arrival.toLocaleTimeString('fr-BE',{timeZone:'Europe/Brussels',timeStyle:'short'}):'le '+date.format(arrival)}.</div>}
                <a className="today-travel-link" href="/jeu/voyages">
                  <svg className="travel-emblem" viewBox="0 0 32 28" aria-hidden="true" focusable="false">
                    <path fill="currentColor" d="M4 13h5l3-3h4l-2-5 5 2 4 5 7 3-7 3-4 5-5 2 2-5h-4l-3-3H4l2-2-2-2Z"/>
                    <path d="M9 15h15M17 12l5 3-5 3" fill="none" stroke="#142c3d" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                    <path d="M2 12H5M1 15h3M2 18h3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                  </svg>
                  {!position.tripId?'Voyager ailleurs':due?'Vérifier mon arrivée':'Suivre mon voyage'}
                </a>
              </>)}
          </div>
          {!detention&&<a className="today-guide" href={guidePath}>Que puis-je faire ?</a>}
        </div>
        <div className="today-meters">
          {aura&&<span><strong>{aura.available}</strong> {aura.available === 1 ? 'point d’Aura disponible' : 'points d’Aura disponibles'}</span>}
          {credits!==null&&<span><strong>{credits}</strong> crédit{credits===1?'':'s'}</span>}
          {!detention&&pilot&&profile?.hp!=null&&<span className="mobile-hp"><strong>{profile.hp} / {NEXUS.hp}</strong> PV</span>}
          {aura&&<a href="/jeu/patrimoine">Ouvrir mon Nexus</a>}
          {oracle&&<a href={oraclePath}>Interroger l’Oracle</a>}
        </div>
      </div>
      {!detention&&!welcome&&<TodayWelcome person={p.person} read={read}/>}
      <PendingActions items={pending} compact/>
      <div className={'today-columns'+(detention?' detained':'')}>
        <div>
          {showGuide&&<Preceptor person={p.person} marks={marks} pilot={pilot}/>}
          {!detention&&<NexusVisit/>}
          {!detention&&<nav className="actions" aria-label="Mon fil"><a href="/jeu/notifications">Mon fil de notifications</a><a href="/jeu/notifications?filtre=archives">Historique</a></nav>}
          {recap.since&&<Panel id="today-return" title="Depuis votre dernière visite">
            <p>Depuis le {date.format(recap.since)} (Bruxelles)</p>
            {changes.length>0&&<Schedule items={changes.slice(0,4)} empty=""/>}
            {changes.length>4&&<details><summary>Autres nouvelles ({changes.length-4})</summary><Schedule items={changes.slice(4)} empty=""/></details>}
            {recent.length?<ul>{recent.map(item=><li key={item.key}><a href={item.href}><strong>{item.count}</strong> {item.label}</a></li>)}</ul>:!changes.length&&<Empty>Aucune nouvelle à signaler.</Empty>}
          </Panel>}
          <Panel id="today-follow-up" title="Mes affaires en cours">
            {affairs.length>0&&<p className="eyebrow">Votre attention est requise</p>}
            <Schedule items={affairs.slice(0,3)} empty={detention?"Seules les missives sont disponibles pendant votre captivité.":"Aucune décision à prendre pour le moment."}/>
            {affairs.length>3&&<details><summary>Autres affaires ({affairs.length-3})</summary><Schedule items={affairs.slice(3)} empty=""/></details>}
            {!detention&&cycle?.trading&&<p>Clôture du cycle · {date.format(cycle.ends)} (Bruxelles)</p>}
          </Panel>
          {!detention&&<nav aria-label="Actions rapides" className="mobile-quick">
            <a href="/jeu/correspondances?onglet=rediger">Écrire</a>
            <a href="/jeu/politique?vue=saison#calendrier-imperial">Agenda</a>
            {oracle&&<a href={oraclePath}>Oracle</a>}
          </nav>}
          <Highlights feed={feed} detained={!!detention}/>
          {!detention&&updates.length>0&&<Panel title="Nouvelles non lues">
            <ul>{updates.map(n=><li key={n.id}><a href={noticeLink(n,p)?.href??('/jeu/notifications?filtre=alertes#notice-'+n.id)}>{n.body}</a></li>)}</ul>
            <a href="/jeu/notifications">Voir toutes les notifications</a>
          </Panel>}
          {affairs.length>0&&agenda}
        </div>
        <div>

          {!showGuide&&!detention&&<a href={guidePath+'#precepteur'}>{finished?'Revoir':'Reprendre'} le tutoriel du Précepteur</a>}
          <Panel title={office?.title??'Mes repères'}>
            <div className="today-job">
              {office&&<JobPortrait id={profile!.profession} small/>}
              <p>{office?.mission??'Retrouvez votre fiche, vos compétences et les affaires de votre Maison.'}</p>
            </div>
            <nav className="actions" aria-label="Mes raccourcis">
              {pilot&&<a href={characterHref('carriere')}>Mon bureau de métier</a>}
              <a href="/jeu/ma-maison">Ma Maison</a>
              <a href="/personnage">Mon personnage</a>
              {p.lord&&<a href="/jeu/ma-maison?onglet=intendance&salon=actes">Actes à signer</a>}
            </nav>
          </Panel>
          {!affairs.length&&agenda}
          {newsPanel}
        </div>
      </div>
    </Page>
  )
}
export async function Career({ a }: { a: Actor }) {
  return <CareerWorkbench a={a}/>
}
export function CourtHub() {
  return <Page title="Vie impériale" intro="Institutions, décisions, rencontres et vie des mondes : choisissez une rubrique." cover={courtArt.accueil}>
    {comptoirEnabled()&&<Panel title="Boutiques de l’Imperium"><p>Consultez l’annuaire pour trouver une enseigne, repérer sa planète et préparer votre visite.</p><a className="button" href={comptoirPath}>Toutes les boutiques</a></Panel>}
    <div className="section-collections">
      {courtCollections.map(collection=>{
        const tab=courtTabs.find(t=>t.id===collection.id)!
        return <CollectionCard key={tab.id} href={tab.href} label={tab.label} description={collection.description} art={courtArt[collection.id]}/>
      })}
    </div>
  </Page>
}
