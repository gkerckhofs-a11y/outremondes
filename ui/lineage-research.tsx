import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { auraEnabled } from '../lib/aura'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { authority, latestCycle } from '../lib/economy-ledger'
import { availableLineageTrails, lineageCases, lineageOffers, lineageOutcomes, lineageProgress, lineageResearchChoices } from '../lib/lineage-research'
import { lineageOfficePath, lineagePractitioner, lineageRecipe, lineageSkills, workshopPath } from '../lib/lineage-workshop'
import { skillName, type Professional } from '../lib/professional'
import { Area, Btn, Empty, Form, Input, Page, Panel, Select, type R } from './shared'
import { Decision } from './professional-common'

const researchPath=workshopPath+'?vue=recherches'
const unit=(currency:string, amount:number)=>currency==='I'?(amount===1?'point d’Aura':'points d’Aura'):'PA'
const date=new Intl.DateTimeFormat('fr-BE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Brussels'})
const states:Record<string,string>={demandée:'Demande de devis',devis:'Devis proposé',engagée:'Commande acceptée',contestée:'Remise contestée',close:'Dossier clos'}
const qualifications=lineageSkills.map(skill=>[skill,skillName(skill)] as [string,string])

function ResearchForm({row,op,label,values={},children,staff=false}:{row?:R;op:string;label:string;
  values?:Record<string,string|number>;children?:ReactNode;staff?:boolean}) {
  return <Form action={staff?'régie-recherche-lignages':'recherche-lignages'} back={staff?lineageOfficePath:researchPath}
    values={{id:row?.id||randomUUID(),version:row?.revision||0,operation:op,...values}}>
    {children}<Btn>{label}</Btn>
  </Form>
}

export async function LineageResearchDesk({a,p}:{a:Actor;p:Professional}) {
  const db=pool(),practitioner=lineagePractitioner(p)
  const [cycle,cases,offers,trails,people,manage,aura]=await Promise.all([
    latestCycle(db),lineageCases(db,p.id),lineageOffers(db,p.id),
    practitioner?availableLineageTrails(db,p.id):[],practitioner?lineageResearchChoices(db,p.id):[],
    authority(db,a,p.house),auraEnabled(db),
  ])
  return <Page title="Commandes de recherche généalogique" kicker="Atelier des lignages">
    <nav className="actions"><a href={workshopPath}>Explorer les lignages</a><a href="/jeu/registre">Mes actes</a>
      {practitioner && <a href="/jeu/professions?vue=annuaire">Publier une offre en Archives ou Héraldique</a>}</nav>
    <p>Les archives peuvent confirmer une piste, la contredire ou laisser la question ouverte. La reconnaissance d’un ancêtre ou d’un lien exige un acte distinct au registre.</p>
    <Panel title="Demander un devis">
      {!cycle?.trading ? <Empty>Vous pourrez déposer votre demande à l’ouverture du prochain cycle.</Empty> :
        <div className="pro-grid">{offers.filter(offer=>offer.person!==p.id).map(offer=><details key={offer.id} className="record">
          <summary>{offer.name} · {skillName(offer.skill)}</summary><p>{offer.description}</p><p>{offer.availability}</p>
          <ResearchForm op="demander" label="Envoyer ma demande" values={{annonce:offer.id,cycle:cycle.number}}>
            <Area name="question" label="Question de recherche" required max={800}/>
            <Select name="compte" label="Payeur" empty={null} items={manage.manage
              ? [['personnel','Ma bourse'],['maison','Trésorerie de ma Maison']] : [['personnel','Ma bourse']]}/>
          </ResearchForm>
        </details>)}</div>}
      {cycle?.trading && !offers.some(offer=>offer.person!==p.id) && <Empty>Aucun généalogiste ne propose ses services dans l’annuaire pour le moment.</Empty>}
    </Panel>
    {practitioner && <Panel title="Pistes d’archives qui me sont confiées">
      {!trails.length && <Empty>Aucune piste ouverte pour votre personnage.</Empty>}
      {trails.map(t=><details key={t.id} className="record"><summary>{t.title} · version {t.version}</summary>
        <p>{t.brief}</p>{t.period && <p>{t.period}</p>}<p>{t.question}</p>
        <p>{t.points} {unit(t.currency,t.points)} par contribution · {t.step_count*t.points} au total · délai de {t.hours} h à partir de la signature.</p>
      </details>)}
    </Panel>}
    <Panel title="Mes dossiers">
      {!cases.length && <Empty>Vous n’avez encore reçu ni devis, ni mandat, ni rapport, ni invitation.</Empty>}
      {cases.map(order=><Dossier key={order.id} order={order} p={p} cycle={cycle} trails={trails} people={people} aura={aura}/>)}
    </Panel>
  </Page>
}

async function Dossier({order:o,p,cycle,trails,people,aura}:{order:R;p:Professional;cycle?:R;trails:R[];people:R[];aura:boolean}) {
  const provider=o.provider===p.id,client=o.client===p.id,
    open=cycle?.trading && cycle.number===o.cycle && !['réglée','annulée','expirée'].includes(o.contract_state),signed=o.contract_state==='signée'
  const [progress,invitations]=await Promise.all([
    o.trail && (provider || o.invitation==='acceptée')?lineageProgress(pool(),o.id,p.id):[],
    provider?rows(pool(),`SELECT i.person,i.state,p.sheet->>'nom' name FROM lineage_invitations i
      JOIN people p ON p.id=i.person WHERE i.dossier=$1 ORDER BY name`,[o.id]):[],
  ])
  const quoteReady=trails.filter(t=>(t.currency==='I')===aura)
  const next=progress.find(step=>!step.complete)
  const name=o.trail_title || (provider?o.customer:o.professional)
  return <details className="record">
    <summary>{name} · {o.contract_state || states[o.state]}{o.state==='contestée'?' · Contestation en cours':''}</summary>
    {o.plan && <><p>{o.customer} · {o.professional} · Cycle {o.cycle}</p><p>{o.plan.question}</p></>}
    {o.trail_title && <><h3>{o.trail_title}</h3><p>{o.trail_brief}</p>{o.trail_period && <p>{o.trail_period}</p>}
      <p>{o.points} {unit(o.currency,o.points)} par contribution, pour son auteur · {o.step_count*o.points} au total · {o.hours} h de délai à partir de la signature.</p></>}
    {o.plan?.terms && <dl className="facts">
      <dt>Devis</dt><dd>{o.plan.price} crédits · {o.plan.payer==='maison'?'trésorerie de la Maison':'bourse personnelle'}</dd>
      <dt>Rapport attendu</dt><dd>{o.plan.terms}</dd><dt>Diffusion</dt><dd>{o.plan.rights}</dd>
      <dt>Conditions convenues</dt><dd>{o.plan.cancellation}</dd>
      <dt>Échéance</dt><dd>Clôture du cycle {o.cycle}{open && cycle?.ends ? ' · '+date.format(cycle.ends)+' (Bruxelles)':''}</dd>
    </dl>}
    {o.delivery && <section><h3>Rapport remis</h3>{String(o.delivery).split('\n\n').map((paragraph,index)=><p key={index}>{paragraph}</p>)}</section>}
    {o.plan?.dispute && <p>Contestation · {o.plan.dispute}</p>}
    {o.plan?.resolution && <p>Décision · {o.plan.resolution}</p>}
    {o.contract_reason && <p>{o.contract_reason}</p>}
    {open && provider && ['demandée','devis'].includes(o.state) && (quoteReady.length ?
      <ResearchForm row={o} op="devis" label="Envoyer le devis">
        <Select name="piste" label="Piste préparée" required items={quoteReady.map(t=>[t.id+'/'+t.version,t.title+' · version '+t.version])}/>
        <Input name="prix" label="Prix en crédits" type="number" value="0" required/>
        <Area name="livrable" label="Contenu du rapport, même si la recherche reste sans conclusion" required max={1000}/>
        <Input name="diffusion" label="Droits de lecture et de transmission" value="Remise privée au commanditaire" required max={350}/>
        <Area name="conditions" label="Conditions d’annulation et de remise" required max={500}/>
      </ResearchForm>:<p>Pour envoyer un devis, attendez l’ouverture d’une piste compatible avec la devise du cycle.</p>)}
    {open && client && o.state==='devis' && <ResearchForm row={o} op="accepter-devis" label="Accepter le devis">
      <Decision name="accord" label="J’accepte le prix, les droits de lecture, l’échéance et les conditions du devis."/>
    </ResearchForm>}
    {open && provider && o.contract_state==='proposée' && <ResearchForm row={o} op="signer" label="Signer et réserver le prix convenu">
      <Decision name="accord" label="J’accepte le devis. La somme convenue sera réservée sur le compte du payeur."/>
    </ResearchForm>}
    {open && provider && signed && people.some(c=>c.id!==o.client) && <ResearchForm row={o} op="inviter" label="Inviter un collègue">
      <Select name="personne" label="Personnage compétent" items={people.filter(c=>c.id!==o.client && progress.some(s=>c.skills.includes(s.skill))).map(c=>[c.id,c.name])} required/>
    </ResearchForm>}
    {provider && invitations.map(invite=><div key={invite.person}><p>{invite.name} · {invite.state}</p>
      {open && signed && ['invitée','acceptée'].includes(invite.state) &&
        <ResearchForm row={o} op="révoquer" label="Révoquer l’accès" values={{personne:invite.person}}/>}</div>)}
    {open && signed && o.invitation==='invitée' && <div className="actions">
      <ResearchForm row={o} op="répondre" label="Accepter l’invitation" values={{accord:'oui'}}/>
      <ResearchForm row={o} op="répondre" label="Décliner" values={{accord:'non'}}/>
    </div>}
    {progress.length>0 && <section><h3>Étapes de recherche</h3><ol>
      {progress.map(step=><li key={step.index}><strong>{step.task}</strong> · {skillName(step.skill)} · {step.complete?'Terminée':'À examiner'}
        {step.note && <p>Note de contribution · {step.note}</p>}
        {step.finding && <p>Pièce révélée · {step.finding}</p>}
        {open && signed && next?.index===step.index && p.skills.includes(step.skill) && (o.currency==='I')===aura &&
          <ResearchForm row={o} op="étudier" label="Consigner et résoudre cette étape"
            values={{étape:step.index,points:o.points,devise:o.currency}}>
            <Area name="note" label="Sources comparées, éléments relevés et contradictions" required max={800}/>
            <Decision name="accord" label={o.points?('Je consens à dépenser '+o.points+' '+unit(o.currency,o.points)+' pour cette contribution.'):'Je confirme cette contribution sans coût.'}/>
          </ResearchForm>}
      </li>)}
    </ol></section>}
    {open && signed && provider && progress.length>0 && !next && <ResearchForm row={o} op="livrer" label="Remettre le rapport au commanditaire">
      <Area name="rapport" label="Note de synthèse complémentaire (facultative)" max={450}/>
    </ResearchForm>}
    {open && client && o.state==='engagée' && o.contract_state==='livrée' && <>
      <ResearchForm row={o} op="recevoir" label="Accepter le rapport et payer"/>
      <ResearchForm row={o} op="contester" label="Contester la remise"><Area name="motif" label="Motif de la contestation" required max={800}/></ResearchForm>
    </>}
    {open && (provider || client) && !['close','contestée'].includes(o.state) && o.contract_state!=='livrée' &&
      <details className="record"><summary>Annuler la demande ou la commande</summary>
        <ResearchForm row={o} op="annuler" label="Confirmer l’annulation"><Input name="motif" label="Motif" required max={800}/></ResearchForm>
      </details>}
  </details>
}

export async function LineageResearchOffice({a}:{a:Actor}) {
  const db=pool()
  if(!await allowed(db,a,'régie') || !await lineageRecipe(db))notFound()
  const [trails,people,subjects,cases,cycle]=await Promise.all([
    rows(db,'SELECT * FROM lineage_trails ORDER BY title,id,version DESC'),
    rows(db,"SELECT id,name FROM pro_players WHERE profession='HERAUT' AND skills && ARRAY['ARCHIVES','HERALDIQUE'] ORDER BY name,id"),
    rows(db,"SELECT id,sheet->>'nom' name FROM people WHERE historical OR state='actif' ORDER BY name,id"),
    lineageCases(db,a.id,true),latestCycle(db),
  ])
  return <Page title="Régie des archives généalogiques" kicker="Recette fermée">
    <nav className="actions"><a href="/regie">Retour à la Régie</a><a href="/jeu/registre">Registre impérial</a></nav>
    <Panel title="Préparer et relire les pistes">
      {people.length>0 && <details className="record"><summary>Nouvelle piste</summary><TrailFields people={people} subjects={subjects}/></details>}
      {trails.map(t=><details className="record" key={t.id+'/'+t.version}>
        <summary>{t.title} · version {t.version} · {t.state}</summary>
        <p>{t.brief}</p><p>{t.source}</p><p>{t.outcome} · {t.report}</p>
        <ol>{t.stages.map((s:R,i:number)=><li key={i}>{skillName(s.skill)} · {s.task}<p>{s.finding}</p></li>)}</ol>
        {trails.find(other=>other.id===t.id)?.version===t.version &&
          <details className="record"><summary>Préparer une nouvelle version</summary><TrailFields t={t} people={people} subjects={subjects}/></details>}
        {t.state==='brouillon' && <TrailDecision t={t} op="relire" label="Envoyer en relecture"/>}
        {t.state==='relecture' && t.author!==a.id && <TrailDecision t={t} op="ouvrir" label="Valider et ouvrir"/>}
        {t.state!=='archivée' && <TrailDecision t={t} op="archiver" label="Archiver cette version"/>}
      </details>)}
    </Panel>
    <Panel title="Remises contestées">
      {!cases.some(c=>c.state==='contestée' && c.contract_state==='livrée') && <Empty>Aucun recours en attente.</Empty>}
      {cases.filter(c=>c.state==='contestée' && c.contract_state==='livrée').map(c=><details className="record" key={c.id}>
        <summary>{c.customer} · {c.professional} · Cycle {c.cycle}</summary>
        <p>{c.plan?.terms}</p><p>{c.delivery}</p><p>{c.plan?.dispute}</p>
        {cycle?.trading && cycle.number===c.cycle && <ResearchForm staff row={c} op="juger" label="Enregistrer la décision">
          <Select name="choix" label="Décision" required items={['régler','rembourser']}/>
          <Area name="motif" label="Motif communiqué aux parties" required max={800}/>
        </ResearchForm>}
      </details>)}
    </Panel>
  </Page>
}
function TrailFields({t,people,subjects}:{t?:R;people:R[];subjects:R[]}) {
  return <Form action="régie-piste-lignages" back={lineageOfficePath}
    values={{id:t?.id||randomUUID(),version:t?.version||0,operation:'préparer'}}>
    <Input name="titre" label="Titre de la piste" value={t?.title} max={140} required/>
    <Area name="présentation" label="Présentation communicable au commanditaire" value={t?.brief} max={800} required/>
    <Input name="période" label="Période de l’histoire impériale" value={t?.period} max={100}/>
    <Select name="sujet" label="Personne concernée, pour la Régie" value={t?.subject} items={subjects.map(p=>[p.id,p.name||p.id])}/>
    <Select name="personne" label="Généalogiste destinataire" value={t?.audience} items={people.map(p=>[p.id,p.name])} required/>
    <Area name="question" label="Question réservée au généalogiste" value={t?.question} max={500} required/>
    <Select name="devise" label="Devise de la recherche" value={t?.currency} items={[[ 'PA','Points d’activité' ],[ 'I','Aura' ]]} required/>
    <p>En Aura, chaque étape coûte 1 point à son auteur. Le délai minimal est de 0 h, 24 h ou 48 h pour une, deux ou trois étapes.</p>
    <details className="record"><summary>Coût et délai en points d’activité</summary>
      <Input name="points" label="PA par contribution" value={t?.currency==='PA'?t.points:1} type="number"/>
      <Input name="heures" label="Délai minimal en heures (mode PA)" value={t?.currency==='PA'?t.hours:0} type="number"/>
    </details>
    {[1,2,3].map(i=><fieldset key={i}><legend>Étape {i}{i>1?' (facultative)':''}</legend>
      <Input name={'étape'+i} label="Travail annoncé" value={t?.stages[i-1]?.task} max={450} required={i===1}/>
      <Select name={'compétence'+i} label="Compétence" value={t?.stages[i-1]?.skill} items={qualifications} required={i===1}/>
      <Area name={'indice'+i} label="Pièce ou indice révélé après contribution" value={t?.stages[i-1]?.finding} max={800} required={i===1}/>
    </fieldset>)}
    <Select name="issue" label="Niveau de certitude" value={t?.outcome} items={lineageOutcomes} required/>
    <Area name="résultat" label="Conclusion préparée, réservée jusqu’à la remise" value={t?.report} max={1000} required/>
    <Input name="source" label="Source communicable avec le rapport" value={t?.source} max={500} required/>
    <Btn>Enregistrer le brouillon</Btn>
  </Form>
}
function TrailDecision({t,op,label}:{t:R;op:string;label:string}) {
  return <Form action="régie-piste-lignages" back={lineageOfficePath} values={{id:t.id,version:t.version,operation:op}}><Btn>{label}</Btn></Form>
}
