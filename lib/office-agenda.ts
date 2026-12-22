import {one,rows,type Actor,type Db} from './db'
import {economyTest,latestCycle} from './economy-ledger'
import {orderReminders,responsibilities} from './nexus-alerts'
import {researchAffairs} from './nexus-return'
import {personalLetters} from './professional-secrets'
import {careerTargets, professionHref,type CareerFacts} from './career-actions'
import {professionOffice} from './profession-office'
import {skillName} from './professional'
import {healthDesk} from './fictional-health'
import {privateDesk} from './private-deals'
import {commercialFollowUp} from './argentier'
import {publicWorlds} from './atlas'
import {creditLetterDesk} from './individual-credit'
import {credentialsDesk} from './diplomatic-credentials'
import {houseActDesk} from './house-acts'
import {passageNoticeDesk} from './passage-notices'
import {ownFencingDuels,ownFencingPatronages} from './escrime'
import {ownSouffleOffices} from './souffle-offices'
import {lineageCases} from './lineage-research'
import {ceremonyEvents} from './ceremony-plans'
import {individualModule} from './individual-modules'
import {dailyAgenda} from './daily-agenda'

export type FollowUp={key:string;label:string;href:string;status:'Alerte'|'À traiter'|'À suivre';when?:Date;day?:string}
const stamp=(x:FollowUp)=>x.when?.getTime()??(x.day?Date.parse(x.day+'T23:59:59Z'):Infinity)
const rank={'Alerte':0,'À traiter':1,'À suivre':2}
export function orderedItems(items:FollowUp[]){
  return [...new Map(items.map(item=>[item.key,item])).values()].sort((a,b)=>
    rank[a.status]-rank[b.status]||stamp(a)-stamp(b)||a.key.localeCompare(b.key))
}

// Lecture seule. Les droits sont vérifiés par les dossiers sources, jamais par les paramètres de page.
export async function officeAgenda(db:Db,a:Actor,facts:CareerFacts|null){
  if(!await economyTest(db))return null
  const p=await one<{id:string;house:string|null;profession:string}>(db,`SELECT id,house,profession FROM civil_players p WHERE account=$1
    AND NOT EXISTS(SELECT FROM aura_death_recognitions WHERE person=p.id)
    AND NOT EXISTS(SELECT FROM corsair_incidents WHERE person=p.id AND state='captif')`,[a.id])
  if(!p||Boolean(p.house)!==Boolean(facts)||facts&&(!facts.pilot||facts.profession!==p.profession))return null
  const cycle=await latestCycle(db)
  const n=cycle?.trading?Number(cycle.number):undefined
  const end=n?cycle?.ends as Date:undefined
  const items:FollowUp[]=[]
  const add=(key:string,label:string,href:string,status:FollowUp['status']='À traiter',when?:Date)=>{
    items.push({key,label,href,status,when})
  }
  if(!p.house||!facts){
    if(n)for(const x of await orderReminders(db,a,n,true))add(x.key,x.label,x.href,'À traiter',end)
    return orderedItems(items)
  }
  const office=professionOffice(facts)
  const link=(id:string)=>office?.primary.find(a=>a.id===id)?.href
  for(const x of await responsibilities(db,a,n)){
    const supply=x.key.startsWith('vivres-')
    add(x.key,x.label,x.href,supply?'Alerte':'À traiter',x.key.startsWith('commande-')?end:undefined)
  }
  if(facts.personalPlis){
    const mail=await personalLetters(db,p.id)
    for(const v of mail.invitations)if(v.state==='proposée')
      add('invitation-'+v.id,'Répondre à un pli personnel',professionHref('plis'))
    for(const m of mail.missions)if(['proposée','acceptée'].includes(m.state)){
      items.push({key:'pli-'+m.id,label:!m.in_time?'Mission personnelle échue':m.state==='proposée'?'Répondre à une mission':'Remettre un compte rendu',
        day:m.deadline,status:m.in_time?'À traiter':'Alerte',href:professionHref('plis')})
    }
  }
  for(const l of await rows(db,`SELECT id,skill,state FROM pro_lessons WHERE
    (teacher=$1 AND state IN ('demandée','acceptée')) OR (student=$1 AND state='attestée')`,[p.id]))
    add('cours-'+l.id,(l.state==='demandée'?'Examiner la demande':l.state==='acceptée'?'Attester la formation':'Confirmer la formation')+' · '+skillName(l.skill),careerTargets.lessons)

  if(office?.encounters||link('diplomatie')||link('conseil')){
    const day=await dailyAgenda(db,a.id,p.house,true)
    for(const x of day.actions){
      if(x.format&&!office?.encounters)continue
      if(!x.format&&!link('conseil')&&!link('diplomatie'))continue
      if(x.href.startsWith('/recrutement'))continue
      add('agenda-'+x.key,x.label,x.href,'À traiter',x.when)
    }
  }
  for(const group of ['intendance','diplomatie'] as const){
    const href=link('actes-'+group)
    if(!href)continue
    const desk=await houseActDesk(db,a,group,false)
    for(const d of desk?.records??[]){
      if(!d.open)continue
      const due=group==='intendance'?end:undefined
      if(d.own&&d.state==='à corriger'&&desk?.kinds.includes(d.kind))
        add('acte-'+d.id,'Corriger · '+d.label,href+'#acte-'+d.id,'Alerte',due)
      else if(d.state==='transmis'&&(desk?.manage||d.own))
        add('acte-'+d.id,(desk?.manage?'Examiner · ':'En attente de validation · ')+d.label,href+'#acte-'+d.id,desk?.manage?'À traiter':'À suivre',due)
    }
  }
  const credentials=link('lettres-creance')
  if(credentials)for(const l of (await credentialsDesk(db,a))?.letters??[])
    if(l.own&&l.status==='en vigueur')add('lettre-'+l.id,'Lettre de créance · '+l.partner_name,credentials,'À suivre',l.until_at)
  if(link('commerce')||link('bourse')||link('argentier')){
    const desk=await privateDesk(db,a)
    if(desk?.deals.length){
      const places=new Map((await publicWorlds(db)).map(w=>[w.id,w.name]))
      for(const t of commercialFollowUp(desk,Number(cycle?.number),!!n,places).tasks)
        add(t.id,t.label+' · '+t.detail,t.href,t.priority===0?'Alerte':t.priority===1?'À traiter':'À suivre',t.priority===0?end:undefined)
    }
  }
  const auctions=link('encheres')
  if(n&&auctions&&await individualModule(db,'possessions',n)){
    const offers=await rows(db,`SELECT id,state,deadline FROM individual_auctions WHERE broker=$1 AND cycle=$2
      AND state IN ('proposée','ouverte') AND deadline>statement_timestamp()`,[p.id,n])
    for(const x of offers)add('enchère-'+x.id,x.state==='proposée'?'Examiner le mandat de vente':'Vente aux enchères en cours',
      auctions,x.state==='proposée'?'À traiter':'À suivre',x.deadline)
  }
  const cabinet=link('argentier')
  if(cabinet)for(const l of (await creditLetterDesk(db,a))?.letters??[])
    if(l.canConsent||l.canIssue)add('credit-'+l.id,l.canConsent?'Examiner le financement':'Émettre la lettre de crédit',cabinet,'À traiter',l.expiry)
  const health=link('medecine')
  if(health)for(const c of (await healthDesk(db,a))?.cases??[])
    if(!c.patient&&c.live&&c.state==='actif')add('soin-'+c.id,'Consultation à suivre',health,'À traiter',c.until_at)
  if(link('sciences'))for(const x of await researchAffairs(db,a.id))add(x.key,x.label,x.href,'À suivre')
  const travel=link('bureau-passeurs')
  if(travel){
    const desk=await passageNoticeDesk(db,a)
    if(desk?.pending.length)add('passages','Passages à examiner · '+desk.pending.length,travel)
    for(const x of desk?.notices??[])if(x.live&&x.invitation&&!x.own)
      add('avis-'+x.id,'Invitation de passage · '+x.origin+' → '+x.destination,travel,'À suivre',end)
  }
  const lineage=link('genealogie')
  if(lineage)for(const x of await lineageCases(db,p.id)){
    if(x.invitation==='invitée'&&x.contract_state==='signée')add('branche-'+x.id,'Invitation à une recherche',lineage)
    else if([x.client,x.provider].includes(p.id)&&x.state!=='close')
      add('branche-'+x.id,'Recherche généalogique · '+x.state,lineage,'À suivre')
  }
  const blades=link('ballet-lames')
  if(blades){
    for(const d of await ownFencingDuels(db,p.id)){
      const answer=d.invited===p.id&&d.state==='proposé'
      if(['proposé','accepté','autorisé'].includes(d.state))add('duel-'+d.id,answer?'Répondre au défi · '+d.title:'Duel '+d.state+' · '+d.title,blades,answer?'À traiter':'À suivre')
    }
    for(const d of await ownFencingPatronages(db,p.id))if(d.state==='accepté'&&!d.patron_accepted_at)
      add('prix-'+d.id,'Examiner la dotation du duel',blades)
  }
  const ceremonies=link('ceremonials')
  if(ceremonies)for(const e of await ceremonyEvents(db,a))
    add('cérémonie-'+e.id,'Cérémonial · '+e.title,ceremonies,'À suivre',e.starts_at)
  const tradition=link('souffle')
  if(tradition)for(const o of await ownSouffleOffices(db,p.id))if(o.state==='proposée')
    add('charge-'+o.id,'Répondre à une proposition de charge',tradition)

  const studies=link('etudes')
  if(n&&studies)for(const x of await rows(db,`SELECT id,partner,state FROM pro_studies
    WHERE $1 IN(cartographer,partner) AND cycle=$2 AND state IN ('proposée','réservée')`,[p.id,n]))
    add('étude-'+x.id,'Étude cartographique '+x.state,studies,x.partner===p.id&&x.state==='proposée'?'À traiter':'À suivre',end)
  const workshop=link('atelier')
  if(n&&workshop&&await one(db,"SELECT 1 FROM craft_orders WHERE person=$1 AND state='préparé' AND cycle=$2",[p.id,n]))
    add('atelier','Fabrication en préparation',workshop,'À suivre',end)
  const explorer=link('explorer')
  if(explorer&&await one(db,"SELECT 1 FROM individual_expeditions WHERE person=$1 AND state='active'",[p.id]))
    add('exploration','Expédition en cours',explorer,'À suivre')
  const art=link('arts')
  if(art&&await one(db,"SELECT FROM pro_art a JOIN works w ON w.id=a.work WHERE a.author=$1 AND a.state='présentée' AND NOT w.hidden",[p.id]))
    add('oeuvre','Œuvre en attente de décision',art,'À suivre')
  if(link('gazette')){
    const editions=await rows(db,`SELECT e.work,e.version,e.title,e.state FROM editions e JOIN works w ON w.id=e.work
      WHERE e.author=$1 AND w.category='Gazette' AND e.state IN ('brouillon','soumis') AND NOT w.hidden`,[a.id])
    for(const e of editions)add('gazette-'+e.work+'-'+e.version,
      (e.state==='brouillon'?'Reprendre l’article':'Article soumis')+' · '+e.title,
      '/bibliotheque/contribuer?ouvrage='+e.work+'&edition='+e.version+'#edition-'+e.work+'-'+e.version,
      e.state==='brouillon'?'À traiter':'À suivre')
  }
  const intelligence=link('renseignement')
  if(n&&intelligence&&await one(db,'SELECT FROM war_intelligence WHERE agent=$1 AND cycle=$2',[p.id,n]))
    add('renseignement','Mission de renseignement enregistrée',intelligence,'À suivre')
  const chapter=link('chapitre')
  if(chapter)for(const v of await rows(db,`SELECT v.id,v.state FROM pro_novices v JOIN pro_players m ON m.id=v.mentor
    WHERE v.person=$1 AND v.state IN ('demandé','noviciat','examen')`,[p.id]))
    add('novice-'+v.id,'Parcours chevaleresque · '+v.state,chapter,'À suivre')
  return orderedItems(items)
}
