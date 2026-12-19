import {CollegeDesk} from './college-desk'
import {formulas} from '../lib/officine'
import { HealthEditor } from './health-editor'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { fictionalSymptoms, healthDesk } from '../lib/fictional-health'
import { workshopDesk } from '../lib/workshops'
import { individualModule } from '../lib/individual-modules'
import { auraEnabled } from '../lib/aura'
import { comptoirProductionEnabled,comptoirPath } from '../lib/comptoirs-rules'
import { Area, Btn, Empty, Form, Input, Page, Panel, Select } from './shared'
const shop='/jeu/ateliers',registry='/regie/ateliers',health='/jeu/sante'
export async function Workshop({a,staff=false}:{a:Actor;staff?:boolean}){
  const db=pool()
  if(staff&&!await allowed(db,a,'régie'))notFound()
  const desk=await workshopDesk(db,a,staff),back=staff?registry:shop
  const aura=await auraEnabled(db)
  const models=staff?await rows(db,`SELECT model,version,name,category FROM possession_model_versions WHERE published_at IS NOT NULL AND legal_status='licite'
    AND work IS NULL ORDER BY name,version DESC`):[]
  const items=(categories:string[])=>models.filter(m=>categories.includes(m.category)).map(m=>[m.model+'/'+m.version,m.name+' · éd. '+m.version] as [string,string])
  const people=staff?await rows(db,'SELECT id,name,profession FROM pro_players ORDER BY name,id'):[]
  const docs=desk.recipes.map(r=>[r.id,r.name] as [string,string])
  return <Page title={staff?'Greffe des ateliers':'Grimoire et carnet d’atelier'}>
    <nav className="subnav"><a href="/jeu/guide-pilote-v3">Guide du cycle</a><a href="/jeu/possessions">Mes possessions</a>{!staff && <a href="/jeu/illustrations-militaires">Illustrations militaires</a>}<a href="/jeu/sante">Santé de mon personnage</a>{staff && <a href="/regie/possessions">Modèles de possessions</a>}</nav>
    {staff && <Panel title="Publier un plan ou une recette"><Form action="ateliers" back={back} values={{operation:'publier'}}>
      <Input name="id" label="Référence du plan" value={randomUUID()} required/><Input name="edition" type="number" label="Édition" value="1" required/>
      <Input name="nom" label="Titre du plan ou de la recette" required/><Select name="discipline" label="Discipline" items={['artisanat','alchimie','arts']} required/>
      <Select name="portee" label="Diffusion" items={['privée','publique']} required/><Select name="resultat" label="Objet obtenu" items={items(['equipement','prestige','oeuvre','preparation'])} required/>
      <label><input type="checkbox" name="rite" value="calice"/> Préparation individuelle du Calice de l’Abîme pour un chapitre</label><small>La réserve de Nacre sera engagée au moment de la communion.</small>
      <Select name="installation" label="Établissement requis" empty="Aucun" items={['atelier','laboratoire','salon']}/>
      {[1,2,3,4].map(i=><fieldset key={i}><legend>Composant {i}</legend><Select name={'matiere'+i} label="Modèle" items={items(['composant-biologique','composant-mineral'])} required={i===1}/>
        <Input type="number" name={'quantite'+i} label="Unités" value="1"/></fieldset>)}<Btn>Publier cette édition</Btn></Form></Panel>}
    {staff && <Panel title="Transmettre un savoir">
      {!!docs.length && <Form action="ateliers" back={back} values={{operation:'enseigner'}}>
        <Select name="personne" label="Personnage" items={people.map(p=>[p.id,p.name])} required/><Select name="recette" label="Plan" items={[...new Map(docs).entries()]} required/>
        <Input name="edition" label="Édition" type="number" value="1" required/><Input name="source" label="Source de l’apprentissage" required/><Btn>Consigner la transmission</Btn></Form>}
      <Form action="ateliers" back={back} values={{operation:'spécialiser'}}>
        <Select name="personne" label="Médecin initié à l’alchimie" items={people.filter(p=>p.profession==='MEDECIN').map(p=>[p.id,p.name])} required/>
        <Input name="source" label="Référence d’une preuve médicale reconnue ou d’une formation acquise" required/><Btn>Reconnaître la spécialisation</Btn></Form>
    </Panel>}
    <Panel title={staff?'Éditions inscrites':'Plans accessibles'}>{!desk.recipes.length && <Empty>Votre grimoire ne contient encore ni plan ni recette.</Empty>}
      {desk.recipes.map(r=><article key={r.id+r.edition} className="article"><h3>{r.name}</h3><p>{r.discipline} · Édition {r.edition} · {r.public?'Traité public':'Transmission personnelle'}</p>
        <p>{r.materials}{r.facility && ' · '+r.facility+' requis'}{r.terms&&' · '+r.terms.aura_cost+' Aura · '+r.terms.output_units+' unité(s) produite(s)'}</p>{staff && <code>{r.id}</code>}
        {!staff && !r.eligible && <p className="muted">Consultation uniquement : le métier ou la spécialisation requis ne sont pas acquis.</p>}
        {!staff&&r.terms&&!r.known&&<p><a href={comptoirPath+'?vue=savoirs'}>Obtenir ce savoir dans les Comptoirs</a></p>}
        {!staff && r.eligible && desk.active && (!r.terms||comptoirProductionEnabled()&&aura&&r.known) && <Form action="ateliers" back={back} values={{id:randomUUID(),recette:r.id,edition:r.edition,cycle:desk.n,operation:r.known?'préparer':'apprendre'}}>
          {r.facility && r.known && <Select name="installation" label="Établissement accessible sur place" required items={desk.places.filter(p=>p.kind===r.facility).map(p=>[p.id,p.name])}/>}
          <Btn>{r.known?(r.terms?'Réserver les composants et '+r.terms.aura_cost+' Aura':aura?'Réserver les composants et mon action du cycle':'Réserver les composants et les PA'):'Apprendre cette édition'}</Btn></Form>}</article>)}</Panel>
    {!staff && <Panel title="Travaux et créations">{!desk.jobs.length&&<Empty>Aucune fabrication en cours.</Empty>}{desk.jobs.map(j=><article key={j.id}><h3>{j.name}</h3><p>Cycle {j.cycle} · {j.state}</p>
      {j.state==='préparé' && ['achever','annuler'].map(op=><Form key={op} action="ateliers" back={back} values={{operation:op,id:j.id,cycle:j.cycle,recette:j.recipe,edition:j.edition}}>
        <Btn>{op==='achever'?'Achever la fabrication':'Annuler et libérer les réserves'}</Btn></Form>)}</article>)}</Panel>}
    {staff && <HealthEditor people={people} open={!!await individualModule(db,'santé')}/>}
    {staff && await individualModule(db,'santé') && <Panel title="Proposer une scène de santé"><Form action="santé" back={back} values={{operation:'proposer',id:randomUUID()}}>
      <Select name="patient" label="Personnage" items={people.map(p=>[p.id,p.name])} required/><Select name="symptome" label="État fictionnel" items={fictionalSymptoms} required/>
      <Input name="cause" label="Indice de jeu réservé à l’examen" required/><Input name="heures" type="number" label="Durée maximale en heures" value="24" required/><Btn>Inviter le joueur</Btn></Form></Panel>}
  </Page>
}
export async function Health({a}:{a:Actor}){
  const desk=await healthDesk(pool(),a)
  if(!desk)notFound()
  return <Page title={desk.physician?'Mon cabinet médical':'Santé de mon personnage'}><nav className="subnav"><a href="/bibliotheque/medecine#officine">Pharmacopée</a><a href={shop}>Grimoire et atelier</a><a href="/jeu/rencontres">Carnet de rencontre</a></nav>
    <CollegeDesk a={a}/>
    {desk.physician&&<Panel title="Consultations en attente"><img src="/art/medecine/officine.webp" alt="" style={{width:'100%',maxHeight:230,objectFit:'cover',borderRadius:8}}/>
      <p>Chaque patient autorise votre examen. Les honoraires sont versés quand il accepte le soin. Une nouvelle proposition remplace la précédente.</p>
      {desk.cases.filter(c=>!c.patient).map(c=><p key={c.id}><a href={'#consultation-'+c.id}>{c.name} · {c.treatment?'Réponse attendue':c.examined?'Rédiger le devis':'Examiner'}</a></p>)}
      {!desk.cases.some(c=>!c.patient)&&<p>Aucun patient en attente.</p>}</Panel>}
    <Panel title="Scènes de jeu">{!desk.cases.length && <Empty>Aucune scène proposée.</Empty>}{desk.cases.map(c=>{
      const values={id:c.id,version:c.revision},active=c.live&&c.state!=='clos'
      return <article id={'consultation-'+c.id} className="article" key={c.id}><h3>{c.symptom}</h3><p>{c.name} · {c.treated_at?'Soins reçus':c.state==='clos'?'Scène close':c.live?c.state:'Échu'} · {new Date(c.until_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles)</p>
        {c.edition&&<><p>Édition {c.edition} · {c.severity}</p><p>{c.constraint_text}</p><p>{c.adjustment}</p></>}
        {c.patient && active && c.state==='proposé' && <Form action="santé" back={health} values={{...values,operation:'accepter'}}><Btn>Participer à la scène</Btn></Form>}
        {c.patient && active && c.state==='actif' && <Form action="santé" back={health} values={{...values,operation:'autoriser'}}>
          {c.doctor&&<p>Médecin actuel · {c.doctor}. Une nouvelle autorisation annule le devis en cours.</p>}<Select name="medecin" label="Médecin autorisé à examiner mon personnage" items={desk.doctors.map(d=>[d.id,d.name])} required/><Btn>Autoriser l’examen</Btn></Form>}
        {!c.patient && !c.examined && <Form action="santé" back={health} values={{...values,operation:'examiner'}}><Btn>Consulter l’indice de la scène</Btn></Form>}
        {!c.patient && c.examined && <><p>{c.finding}</p>{c.remedy&&<p>{c.remedy}</p>}<Form action="santé" back={health} values={{...values,operation:'proposer-soin'}}>
          <Area name="note" label="Compte rendu fictionnel" required/><Input name="soin" label="Soin proposé en jeu" required/>{formulas.some(x=>x.finding===c.finding&&x.symptom===c.symptom)&&<Select name="reserve" label="Réserve à utiliser avec l’accord du patient" empty="Scène narrative sans objet" items={[['patient','Dose fournie par le patient'],['cabinet','Dose du cabinet']]}/>}
          <Input name="honoraires" label="Honoraires en crédits · 0 pour un soin gratuit" type="number" value={String(c.fee)} required/><Btn>Soumettre au patient</Btn></Form></>}
        {c.dose&&<p>{c.cure} · {c.personal?'Réserve du patient':'Réserve du cabinet'} · {c.treated_at?'Dose utilisée':'Une dose réservée jusqu’à échéance'}</p>}
        {c.treatment && <p>{c.note} · {c.treatment} · {c.fee} C</p>}
        {c.patient && active && c.treatment && <Form action="santé" back={health} values={{...values,operation:'consentir-soin',montant:c.fee,dose:c.dose||""}}><p>Votre bourse · {desk.balance} C</p><Btn>{c.dose?'Confirmer la dose et les honoraires de '+c.fee+' C':c.fee?'Accepter le soin et payer '+c.fee+' C':'Accepter le soin et clore la scène'}</Btn></Form>}
        {c.patient&&c.treated_at&&<details><summary>Attestation privée de soins</summary><p>{c.name} · Soins de {c.practitioner} le {new Date(c.treated_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} · {c.fee} C réglés. Cette attestation de jeu ne vaut pas autorisation de voyage.</p></details>}
        {c.patient && active && <Form action="santé" back={health} values={{...values,operation:'retirer'}}><Btn quiet>Me retirer de la scène</Btn></Form>}
      </article>})}</Panel></Page>
}
