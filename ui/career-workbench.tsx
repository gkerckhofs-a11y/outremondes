import {OfficeAgenda} from './office-agenda'
import {officeAgenda} from '../lib/office-agenda'
import { one, pool, type Actor } from '../lib/db'
import { launchEnabled } from '../lib/feudal-v54'
import { JobPicker } from './jobs'
import { characterHref } from '../lib/character-routes'
import { catalogue, skills } from '../lib/catalogue'
import { professionOffice, professionOffices } from '../lib/profession-office'
import { missingInitialSkills } from '../lib/profession-rights'
import { wikiRights, wikiSections } from '../lib/wiki'
import { entryUrl } from '../lib/profession-guide'
import { careerActions, careerHome, houseCareerActions, professionHref, type CareerAction, type CareerFacts } from '../lib/career-actions'
import { careerFacts } from '../lib/career-context'
import { JobPortrait } from './job-portrait'
import { Btn, Empty, Form, Panel } from './shared'
import { OfficeGuide } from './office-guide'
import './career-office.css'

const freeActions=[
  {id:'annuaire',href:professionHref('annuaire'),title:'Proposer mes services'},
  {id:'commandes',href:professionHref('commandes'),title:'Mes commandes'},
  {id:'salon',href:'/jeu/politique?vue=sans-maison',title:'Trouver des compagnons'},
  {id:'voyager',href:'/jeu/voyages',title:'Voyager'},
]
function OfficeBanner({job,shortcuts}:{job:typeof catalogue.jobs[number];shortcuts?:CareerAction[]}){
  const plan=professionOffices[job.id]
  const [start,...links]=shortcuts??freeActions
  return <><div className="office-banner">
    <div className="office-art"><JobPortrait id={job.id} office priority/></div>
    <div className="office-title">
      <span>{shortcuts?'Mon métier':'Sans Maison'}</span>
      <h2>{plan.title}</h2>
    </div>
    <p>{plan.mission}</p>
    <a className="office-start" href={start?.href??'#competences-metier'}>
      {start?.id==='argentier'?'Ouvrir le Cabinet':start?.title??'Voir mes compétences'}<span aria-hidden="true">→</span>
    </a>
  </div>
  {links.length>0&&<nav aria-label="Raccourcis du métier" className="office-links">
    {links.map(a=><a key={a.id} href={a.href}>{a.title}<span aria-hidden="true">→</span></a>)}
  </nav>}</>
}

const modeLabels={action:'Accès à votre dossier',conditions:'Conditions à vérifier',consultation:'Consultation'} as const
function ActionCards({actions}:{actions:CareerAction[]}) {
  return <div className="career-actions">
    {actions.map(action=><article className="career-action" key={action.id}>
      <p className="career-action-reason">{action.reason}</p>
      <h3><a href={action.href}>{action.title}</a></h3>
      <p>{action.detail}</p><small>{modeLabels[action.mode]}</small>
    </article>)}
  </div>
}
export function HouseResponsibilities({facts,fromHouse=false,shown=[]}:{facts:CareerFacts;fromHouse?:boolean;shown?:CareerAction[]}) {
  return <Panel title={fromHouse?'Mon rôle dans la Maison':'Mes responsabilités dans ma Maison'}>
    <p>{fromHouse?'Les outils ci-dessous correspondent à votre situation dans la Maison.':'Votre métier et vos compétences sont personnels ; vos mandats et les ressources de la Maison restent collectifs.'} Une compétence ne remplace jamais un mandat. Les décisions restent dans leur rubrique de référence.</p>
    <details className="record"><summary>Comment agir au nom de ma Maison ?</summary>
      <p>Repérez la raison indiquée au-dessus de chaque dossier. Ouvrez son titre pour consulter les pièces et vérifier votre rôle.</p>
      <ul>
        <li>{facts.council?'Préparez les délibérations du Conseil selon votre mandat.':'Consultez les délibérations que le Conseil vous a ouvertes.'}</li>
        {facts.treasuryRead&&<li>{facts.treasuryManage?'Vérifiez les réserves et les engagements avant de signer un acte d’intendance.':'Vous pouvez consulter les comptes. Confiez les dépenses à un mandataire de gestion.'}</li>}
        {facts.war&&<li>{facts.command?'Vérifiez la formation et le cycle couverts par votre commandement avant de donner un ordre.':'Pour donner un ordre, vérifiez qui détient le commandement de la formation.'}</li>}
        {facts.recruit&&<li>Consultez les candidatures et les tâches dans Recrutement et compagnons.</li>}
      </ul>
    </details>
    <ActionCards actions={houseCareerActions(facts).filter(a=>!shown.some(b=>a.href===b.href))}/>
    {fromHouse?<p><a href={careerHome}>Retrouver mon bureau de métier et mes compétences</a></p>:<p><a href="/jeu/ma-maison">Ouvrir Ma Maison</a></p>}
  </Panel>
}
export async function HouseCareerPanel({a}:{a:Actor}) {
  const facts=await careerFacts(pool(),a)
  return facts?<HouseResponsibilities facts={facts} fromHouse/>:null
}
export async function CareerWorkbench({a}:{a:Actor}) {
  const db=pool(), facts=await careerFacts(db,a)
  if(!facts){
    const p=await one(db,"SELECT * FROM independent_players WHERE account=$1",[a.id])
    if(p){
      const job=catalogue.jobs.find(j=>j.id===p.profession)
      return <section className="office-desk">
        {job?<OfficeBanner job={job}/>:<h2>Mon métier</h2>}
        {job&&<OfficeAgenda items={await officeAgenda(db,a,null)}/>}
        {job&&<OfficeGuide account={a.id} job={job.id}/>}
        <Panel title="Mes compétences acquises">
          <p>{catalogue.skills.filter(s=>p.skills.includes(s.id)).map(s=>s.name).join(' · ')}</p>
          {!job&&<div className="actions">{freeActions.map(a=><a key={a.id} href={a.href}>{a.title}</a>)}</div>}
        </Panel>
      </section>
    }
    return <Panel title="Mon bureau"><Empty>Votre personnage doit être actif.</Empty></Panel>
  }
  const job=catalogue.jobs.find(j=>j.id===facts.profession)
  const unchosen=!facts.profession&&await launchEnabled(db)?await one(db,`SELECT p.revision,p.sheet FROM people p JOIN dynasty_roles d ON d.person=p.id
    JOIN dynasty_batches b ON b.version=d.version AND b.approved_at IS NOT NULL WHERE p.account=$1 AND p.state='actif' AND p.profession IS NULL`,[a.id]):null
  const office=professionOffice(facts)
  const tools=office?.primary.filter(a=>!office.shortcuts.includes(a))??[]
  const actions=careerActions(facts).filter(action=>!office?.primary.some(primary=>primary.id===action.id))
  const missing=job?missingInitialSkills(job.id,facts.skills)??[]:[]
  const rights=await wikiRights(db,a.id)
  const sections=wikiSections.filter(s=>facts.skills.includes(s.id))
  const writing=wikiSections.filter(s=>rights.has(s.id))
  return <>
    {job&&office?<section className="office-desk" id="bureau-metier">
      <OfficeBanner job={job} shortcuts={office.shortcuts}/>
      <OfficeAgenda items={await officeAgenda(db,a,facts)}/>
      <OfficeGuide account={a.id} job={job.id} actions={office.primary} specialist={office.specialist} shortcuts={office.shortcuts}/>
      {(tools.length>0||!office.shortcuts.length)&&<Panel title="Mon espace de travail">
        {tools.length?<ActionCards actions={tools}/>:<Empty>Les outils professionnels seront accessibles selon l’ouverture des modules et vos autorisations. Les notices de vos compétences restent accessibles.</Empty>}
      </Panel>}
    </section>:<Panel title="Mon métier">
      {unchosen && <Form action="canon-premier-metier" back={characterHref('carriere')} values={{revision:unchosen.revision}}>
        <p>Votre personnage canonique est déjà actif. Choisissez maintenant votre premier métier et sa compétence complémentaire.</p>
        <JobPicker jobs={catalogue.jobs} skills={catalogue.skills} job={unchosen.sheet.métier||''} extra={unchosen.sheet.complément||''}/>
        <label className="check"><input name="confirmer" type="checkbox" value="oui" required/> Je confirme mon premier métier.</label>
        <Btn>Enregistrer mon métier</Btn>
      </Form>}
    </Panel>}
    <Panel title="Mes autres actions et dossiers" id="actions-metier">
      <p>Ce sont vos outils et dossiers pertinents, pas une promesse que chaque action est ouverte. Les ressources, le cycle, les consentements et les droits sont vérifiés dans chaque outil.</p>
      {facts.pilot&&!facts.cycleOpen&&<p className="notice">Aucun cycle d’action ouvert : vos dossiers et consultations restent accessibles selon leurs règles.</p>}
      {actions.length?<ActionCards actions={actions}/>:<Empty>Pas d’outil spécialisé ouvert actuellement. Vos compétences restent utilisables en rencontre et dans les services communs.</Empty>}
    </Panel>
    <HouseResponsibilities facts={facts} shown={office?.primary}/>
    <Panel title="Mes compétences acquises" id="competences-metier">
      {job&&<p>{missing.length?'Compétences initiales encore à acquérir · '+missing.map(id=>skills.get(id)?.name??id).join(', ')+'.':'Les compétences initiales de ce métier sont acquises.'}</p>}
      {job&&facts.pilot&&<a href={professionHref('parcours')}>Préparer ma progression ou une reconversion</a>}
      {!sections.length&&<Empty>Aucune compétence acquise.</Empty>}
      <div className="career-actions">
        {sections.map(s=><article className="career-action" key={s.id}>
          <h3><a href={entryUrl('competences',s.id)+'?origine=personnage'}>{s.name}</a></h3>
          <p><strong>En rencontre :</strong> {s.gn}</p>
          <p><strong>Entre les rencontres :</strong> {s.online}</p>
          <a href={s.href}>Consulter la rubrique de l’Encyclopédie</a>{rights.has(s.id)&&<p><a href={'/bibliotheque/contribuer?rubrique='+encodeURIComponent(s.slug)}>Proposer une notice</a></p>}
        </article>)}
      </div>
      <p>Ces usages proviennent du référentiel des compétences. Certains se jouent en présence ou nécessitent une intervention de l’organisation ; ils ne sont pas tous des actions automatisées.</p>
    </Panel>
    {writing.length>0&&<Panel title="Mes contributions à la Bibliothèque">
      <p>Rubriques dans lesquelles vos compétences acquises autorisent une proposition de notice. La publication reste soumise à la procédure éditoriale.</p>
      <ul>{writing.map(s=><li key={s.id}><a href={'/bibliotheque/contribuer?rubrique='+encodeURIComponent(s.slug)}>{s.section}</a></li>)}</ul>
    </Panel>}
    {facts.pilot&&<Panel title="Services communs et autres dossiers">
      <p>Tout personnage peut demander une prestation ou une formation et participer à des activités accessibles. Ces accès ne vous accordent pas les compétences ou mandats des prestataires.</p>
      <div className="actions">
        <a href={professionHref('annuaire')}>Annuaire des services</a>
        {!office?.primary.some(a=>a.id==='commandes-metier')&&<a href={professionHref('commandes')}>Mes commandes</a>}
        <a href={professionHref('parcours')}>Mon apprentissage</a>
        <a href={professionHref('guildes')}>Mes affiliations</a>
        <a href={professionHref('salons')}>Salons et lectures</a>
        {(facts.voyages||facts.voyageHistory)&&<a href="/jeu/voyages?origine=personnage">Mes voyages</a>}
        {facts.lineage&&<a href="/jeu/lignages?vue=recherches">Commander ou retrouver une recherche généalogique</a>}
      </div>
      <details className="record"><summary>Autres services, institutions et dossiers antérieurs</summary>
        <p>Retrouvez un dossier ouvert, même après un changement de métier ou de mandat. Les formulaires restent soumis aux droits actuels.</p>
        <div className="actions">
          <a href={professionHref('arts')}>Jardins des Arts</a>
          <a href={professionHref('sciences')}>Établissements, sciences et mécénat</a>
          <a href={professionHref('expeditions')}>Pistes et études cartographiques</a>
          <a href={professionHref('chapitres')}>Ordres de chevalerie</a>
          <a href={professionHref('plis')}>Mes plis personnels</a>
          <a href="/jeu/ateliers?origine=personnage">Plans et travaux d’atelier</a>
          <a href="/jeu/exploration?origine=personnage">Carnets d’exploration</a>
          <a href="/jeu/sante?origine=personnage">Santé de mon personnage</a>
          <a href="/jeu/voyages?origine=personnage">Voyages civils</a>
          {facts.souffle&&<a href={professionHref('souffle')}>Institutions du Souffle</a>}
        </div>
      </details>
    </Panel>}
  </>
}
