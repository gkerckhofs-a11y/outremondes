import { randomUUID } from 'node:crypto'
import { auraEnabled, reserveAura, resolveAura } from './aura'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { latestCycle, openForOrders } from './economy-ledger'
import { individualModule } from './individual-modules'
import { reserveActivitySlots, settleActivitySlots } from './individual-pa'
import { directory, mayContact, payerFor, profile, stillPayer, uuid, visitor, amount, current, writing } from './professional'
import { commission } from './professional-contracts'
import { pilotPremium } from './premium'
import { genealogyAuraHours, genealogyAuraPerStep, lineagePractitioner, lineageRecipe, lineageSkills } from './lineage-workshop'

export const lineageOutcomes=['documenté','hypothèse','non concluant','contredit']
type Stage = { task:string; skill:string; finding:string }
type Trail = {
  id:string; version:number; state:string; author:string; reviewer:string|null; title:string; brief:string;
  period:string; subject:string|null; audience:string; currency:'PA'|'I'; points:number; hours:number;
  question:string; outcome:string; source:string; report:string; stages:Stage[];
}
type Order = {
  id:string; revision:number; listing:string; client:string; provider:string; cycle:number; payer_choice:string;
  question:string; contract:string|null; state:string; price:number|null; terms:string|null; rights:string|null;
  cancellation:string|null; trail:string|null; trail_version:number|null; signed_at:Date|null; dispute:string|null;
  resolution:string|null; payer:string|null; client_account:string|null; provider_account:string|null; contract_state:string|null; contract_revision:number|null; delivery:string|null;
}

const trailColumns='id,version,title,brief,period,currency,points,hours,question,jsonb_array_length(stages) AS step_count'
const getOrder=(db:Db,id:string)=>one<Order>(db,`SELECT o.*,c.payer,c.state contract_state,c.revision contract_revision,c.delivery,
  pc.account client_account,pp.account provider_account
  FROM lineage_orders o JOIN people pc ON pc.id=o.client JOIN people pp ON pp.id=o.provider
  LEFT JOIN pro_contracts c ON c.id=o.contract WHERE o.id=$1 FOR UPDATE OF o`,[id])
const getTrail=(db:Db,id:string,version:number)=>one<Trail>(db,'SELECT * FROM lineage_trails WHERE id=$1 AND version=$2',[id,version])
const checkRecipe=async(db:Db)=>requireThat(await lineageRecipe(db),'campagne','Les recherches généalogiques attendent l’ouverture de la recette.')

async function researchCurrency(db:Db,trail:Trail,cycle:number) {
  requireThat((trail.currency==='I')===await auraEnabled(db) &&
    (trail.currency!=='PA' || trail.points===0 || await individualModule(db,'pa',cycle)),
    'barème','La devise ou le barème de cette piste n’est pas actif dans ce cycle.')
}

function requireCurrentGenealogyRate(trail:Trail) {
  requireThat(trail.currency!=='I' || (trail.points===genealogyAuraPerStep &&
    trail.hours===genealogyAuraHours[trail.stages.length-1]),
    'barème','Faites relire une version de cette piste avec le barème d’Aura homologué.')
}

async function requireDeliveryWindow(db:Db,cycle:number,hours:number) {
  requireThat(await one(db,`SELECT 1 FROM eco_cycles WHERE number=$1 AND
    statement_timestamp()+make_interval(hours=>$2::int)<ends`,[cycle,hours]),
    'échéance','Le délai de cette recherche dépasse la fin du cycle ouvert.')
}

export async function registerLineageTrail(db:Db,a:Actor,f:Fields) {
  await checkRecipe(db)
  await permit(db,a,'régie')
  const id=uuid(f.id),version=amount(f.version,10000)
  const prior=await one<Trail>(db,'SELECT * FROM lineage_trails WHERE id=$1 ORDER BY version DESC LIMIT 1',[id])
  const base=version>0 ? await getTrail(db,id,version) : undefined
  requireThat(version===0 ? !prior : base,'version','Cette version de piste a changé.')
  if(f.operation==='préparer') {
    requireThat(!base || prior?.version===version,'version','Repartez de la dernière version de la piste.')
    const audience=uuid(f.personne)
    const recipient=await profile(db,audience)
    requireThat(recipient && lineagePractitioner(recipient),'métier','Choisissez un généalogiste actif.')
    const subject=f.sujet ? uuid(f.sujet) : null
    requireThat(!subject || await one(db,'SELECT 1 FROM people WHERE id=$1',[subject]),'personnage','Cette personne est indisponible.')
    requireThat(['PA','I'].includes(f.devise) && lineageOutcomes.includes(f.issue),'barème','Vérifiez la devise et la conclusion.')
    const stages:Stage[]=[]
    for(let i=1;i<=3;i++){
      const task=field(f,'étape'+i,450,false), skill=f['compétence'+i], finding=field(f,'indice'+i,800,false)
      if(!task && !skill && !finding)continue
      requireThat(task && finding && lineageSkills.includes(skill) && i===stages.length+1,'étape','Renseignez chaque étape dans l’ordre.')
      stages.push({task,skill,finding})
    }
    requireThat(stages.length,'étape','Une première étape est nécessaire.')
    const points=f.devise==='I' ? genealogyAuraPerStep : amount(f.points,42)
    const hours=f.devise==='I' ? genealogyAuraHours[stages.length-1] : amount(f.heures,168)
    await db.query(`INSERT INTO lineage_trails(id,version,state,author,title,brief,period,subject,audience,currency,points,hours,question,outcome,source,report,stages)
      VALUES($1,$2,'brouillon',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,[
      id,version+1,a.id,field(f,'titre',140),field(f,'présentation',800),field(f,'période',100,false),subject,audience,
      f.devise,points,hours,field(f,'question',500),f.issue,field(f,'source',500),
      field(f,'résultat',1000),JSON.stringify(stages),
    ])
  } else {
    requireThat(base,'piste','Piste indisponible.')
    if(f.operation==='relire') {
      requireThat(base.state==='brouillon' && prior?.version===version,'état','Seul le dernier brouillon peut partir en relecture.')
      await db.query("UPDATE lineage_trails SET state='relecture' WHERE id=$1 AND version=$2",[id,version])
    } else if(f.operation==='ouvrir') {
      requireThat(base.state==='relecture' && prior?.version===version && base.author!==a.id,'relecture','Une relecture indépendante de la dernière version est requise.')
      await db.query("UPDATE lineage_trails SET state='archivée' WHERE id=$1 AND state='ouverte'",[id])
      await db.query("UPDATE lineage_trails SET state='ouverte',reviewer=$3 WHERE id=$1 AND version=$2",[id,version,a.id])
    } else {
      requireThat(f.operation==='archiver' && base.state!=='archivée','état','Cette piste est déjà archivée.')
      await db.query("UPDATE lineage_trails SET state='archivée' WHERE id=$1 AND version=$2",[id,version])
    }
  }
  await audit(db,a.id,'recherche-lignage.'+f.operation,id,String(f.operation==='préparer'?version+1:version))
}

export async function lineageOffers(db:Db,person:string) {
  const offers=(await directory(db,person,'','service')).filter(l=>lineageSkills.slice(0,2).includes(l.skill) && l.profession==='HERAUT')
  return offers.filter((offer,index)=>offers.findIndex(other=>other.person===offer.person)===index)
}

export async function lineageCases(db:Db,person:string, staff=false) {
  return rows(db,`SELECT o.id,o.revision,o.client,o.provider,o.cycle,o.state,o.trail,o.trail_version,o.signed_at,
    c.state contract_state,CASE WHEN $2 OR $1 IN(o.client,o.provider) THEN c.delivery END delivery,
    CASE WHEN $2 OR $1 IN(o.client,o.provider) THEN c.reason END contract_reason,
    CASE WHEN $2 OR $1 IN(o.client,o.provider) THEN jsonb_build_object('question',o.question,
      'price',o.price,'terms',o.terms,'rights',o.rights,'cancellation',o.cancellation,'dispute',o.dispute,
      'resolution',o.resolution,'payer',o.payer_choice) END plan,pc.sheet->>'nom' customer,
    pp.sheet->>'nom' professional,i.state invitation,
    t.title trail_title,t.brief trail_brief,t.period trail_period,t.currency,t.points,t.hours,jsonb_array_length(t.stages) step_count,
    CASE WHEN $2 OR o.provider=$1 THEN t.question ELSE NULL END objective
    FROM lineage_orders o JOIN people pc ON pc.id=o.client JOIN people pp ON pp.id=o.provider
    LEFT JOIN pro_contracts c ON c.id=o.contract
    LEFT JOIN lineage_invitations i ON i.dossier=o.id AND i.person=$1
    LEFT JOIN lineage_trails t ON t.id=o.trail AND t.version=o.trail_version
    WHERE $2 OR o.client=$1 OR o.provider=$1 OR i.state IN ('invitée','acceptée','déclinée')
    ORDER BY o.cycle DESC,o.created_at DESC`,[person,staff])
}

export async function lineageProgress(db:Db,id:string,person:string) {
  return rows<{index:number;task:string;skill:string;finding:string|null;note:string|null;complete:boolean}>(db,`
    SELECT (s.n-1)::int AS index,s.stage->>'task' task,s.stage->>'skill' skill,
      CASE WHEN c.id IS NOT NULL AND (o.provider=$2 OR c.person=$2) THEN s.stage->>'finding' END finding,
      CASE WHEN o.provider=$2 OR c.person=$2 THEN c.note END note,c.id IS NOT NULL complete
    FROM lineage_orders o JOIN lineage_trails t ON t.id=o.trail AND t.version=o.trail_version
    CROSS JOIN jsonb_array_elements(t.stages) WITH ORDINALITY s(stage,n)
    LEFT JOIN lineage_contributions c ON c.dossier=o.id AND c.step=s.n-1
    WHERE o.id=$1 AND (o.provider=$2 OR EXISTS(SELECT FROM lineage_invitations
      WHERE dossier=o.id AND person=$2 AND state='acceptée'))
      AND NOT EXISTS(SELECT FROM social_blocks b JOIN people viewer ON viewer.id=$2
        JOIN people party ON party.id IN(o.client,o.provider)
        WHERE (b.owner=viewer.account AND b.contact=party.account) OR (b.contact=viewer.account AND b.owner=party.account))
    ORDER BY s.n`,[id,person])
}
export const availableLineageTrails=(db:Db,person:string)=>rows(db,`SELECT ${trailColumns}
  FROM lineage_trails WHERE audience=$1 AND state='ouverte' ORDER BY title,id`,[person])

export async function lineageResearch(db:Db,a:Actor,f:Fields,staff=false) {
  await checkRecipe(db)
  if(staff) await permit(db,a,'régie')
  const p=staff ? null : await visitor(db,a)
  const id=uuid(f.id),o=await getOrder(db,id)
  if(f.operation==='demander' && p) {
    const listing=uuid(f.annonce), question=field(f,'question',800)
    if(o) {
      requireThat(o.client===p.id && o.listing===listing && o.question===question && o.payer_choice===f.compte,
        'dossier','Cette référence appartient à un autre dossier.')
      return
    }
    const cycle=await openForOrders(db,Number(f.cycle)), offer=(await lineageOffers(db,p.id)).find(l=>l.id===listing)
    requireThat(offer && offer.person!==p.id,'annonce','Cette offre est indisponible.')
    await payerFor(db,p,a,f.compte)
    await db.query(`INSERT INTO lineage_orders(id,listing,client,provider,cycle,payer_choice,question) VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [id,listing,p.id,offer.person,cycle,f.compte,question])
    await writing(db,p,offer.person,'Demande de devis généalogique','Une demande de devis vous attend dans l’Atelier des lignages.')
    return
  }
  const member=p && o && await one(db,'SELECT state FROM lineage_invitations WHERE dossier=$1 AND person=$2',[id,p.id])
  const client=Boolean(p && o?.client===p.id),provider=Boolean(p && o?.provider===p.id)
  requireThat(o && (staff || client || provider || member && member.state!=='révoquée'),'dossier','Dossier indisponible.')
  current(o,f)
  await openForOrders(db,o.cycle)
  const trail=o.trail && o.trail_version ? await getTrail(db,o.trail,o.trail_version) : undefined
  const contractFields={id,cycle:String(o.cycle),version:String(o.contract_revision)}
  const contract=(actor:Actor,person:NonNullable<typeof p>,operation:string,extra:Fields={})=>
    commission(db,actor,person,{...contractFields,operation,...extra},true)
  const liveProvider=await profile(db,o.provider)
  const partiesLive=async()=>requireThat(liveProvider && lineagePractitioner(liveProvider) &&
    await mayContact(db,o.client,o.provider),'mandat','Le professionnel ou le contact n’est plus habilité.')

  switch(f.operation) {
    case 'devis': {
      requireThat(provider && ['demandée','devis'].includes(o.state),'devis','Cette demande attend un devis du prestataire.')
      await partiesLive()
      const [trailId,trailVersion]=String(f.piste||'').split('/')
      const template=await getTrail(db,uuid(trailId),amount(trailVersion,10000))
      requireThat(template?.state==='ouverte' && template.audience===o.provider,'piste','Cette piste est indisponible.')
      requireCurrentGenealogyRate(template)
      await researchCurrency(db,template,o.cycle)
      await requireDeliveryWindow(db,o.cycle,template.hours)
      await db.query(`UPDATE lineage_orders SET price=$2,terms=$3,rights=$4,cancellation=$5,trail=$6,trail_version=$7,state='devis' WHERE id=$1`,
        [id,amount(f.prix),field(f,'livrable',1000),field(f,'diffusion',350),field(f,'conditions',500),template.id,template.version])
      break
    }
    case 'accepter-devis':
      requireThat(client && p && o.state==='devis' && trail?.state==='ouverte' && f.accord==='oui','devis','Relisez le devis et confirmez votre accord.')
      await partiesLive()
      requireCurrentGenealogyRate(trail)
      await researchCurrency(db,trail,o.cycle)
      await requireDeliveryWindow(db,o.cycle,trail.hours)
      await contract(a,p,'commander',{annonce:o.listing,compte:o.payer_choice,prix:String(o.price),livrable:o.terms!,
        diffusion:o.rights!,portee:'ordinaire'})
      await db.query("UPDATE lineage_orders SET contract=id,state='engagée' WHERE id=$1",[id])
      break
    case 'signer':
      requireThat(provider && p && o.state==='engagée' && trail?.state==='ouverte' && f.accord==='oui','signature','Ce devis doit être ouvert et accepté.')
      await partiesLive()
      requireCurrentGenealogyRate(trail)
      await researchCurrency(db,trail,o.cycle)
      await requireDeliveryWindow(db,o.cycle,trail.hours)
      requireThat(await pilotPremium(db,'individuel',a.id,o.cycle),'premium_individuel','Le droit individuel est nécessaire pour engager la recherche.')
      await contract(a,p,'signer-commande')
      await db.query('UPDATE lineage_orders SET signed_at=statement_timestamp() WHERE id=$1',[id])
      break
    case 'inviter':
    case 'révoquer': {
      requireThat(provider && o.contract_state==='signée','droits','Le prestataire gère les invitations d’un dossier signé.')
      await partiesLive()
      const invite=uuid(f.personne)
      if(f.operation==='inviter') {
        const colleague=await profile(db,invite)
        requireThat(invite!==o.provider && invite!==o.client && colleague && trail?.stages.some(s=>colleague.skills.includes(s.skill))
          && await mayContact(db,o.provider,invite) && await mayContact(db,o.client,invite),'destinataire','Ce personnage ne peut pas participer.')
        await db.query(`INSERT INTO lineage_invitations(dossier,person,state) VALUES($1,$2,'invitée')
          ON CONFLICT(dossier,person) DO UPDATE SET state='invitée' WHERE lineage_invitations.state IN ('déclinée','révoquée')`,[id,invite])
      } else {
        requireThat(await one(db,'SELECT 1 FROM lineage_invitations WHERE dossier=$1 AND person=$2',[id,invite]),'invitation','Invitation indisponible.')
        await db.query("UPDATE lineage_invitations SET state='révoquée' WHERE dossier=$1 AND person=$2",[id,invite])
      }
      break
    }
    case 'répondre':
      requireThat(p && member?.state==='invitée' && o.contract_state==='signée' && ['oui','non'].includes(f.accord),
        'invitation','Invitation indisponible.')
      requireThat(await mayContact(db,o.provider,p.id) && await mayContact(db,o.client,p.id),'invitation','Invitation indisponible.')
      await db.query('UPDATE lineage_invitations SET state=$3 WHERE dossier=$1 AND person=$2',[id,p.id,f.accord==='oui'?'acceptée':'déclinée'])
      break
    case 'étudier': {
      requireThat(p && (provider || member?.state==='acceptée') && o.contract_state==='signée' && trail,'recherche','Cette étape est indisponible.')
      await partiesLive()
      requireThat(o.payer && await stillPayer(db,o.client,o.payer),'mandat','Le payeur doit encore être habilité.')
      requireThat(await mayContact(db,o.provider,p.id) && await mayContact(db,o.client,p.id) &&
        await pilotPremium(db,'individuel',p.account,o.cycle),'droits','Le droit individuel et les accès au dossier sont nécessaires.')
      const step=amount(f.étape,2), stage=trail.stages[step]
      const done=await one(db,'SELECT count(*)::int count FROM lineage_contributions WHERE dossier=$1',[id])
      requireThat(stage && done?.count===step && p.skills.includes(stage.skill),'étape','L’étape doit être la prochaine et relever d’une compétence acquise.')
      requireThat(f.accord==='oui' && f.points===String(trail.points) && f.devise===trail.currency,'consentement','Relisez le coût et confirmez votre contribution.')
      await researchCurrency(db,trail,o.cycle)
      const ref=randomUUID()
      if(trail.currency==='PA' && trail.points>0) {
        await reserveActivitySlots(db,o.cycle,[p.id],'étude',ref,trail.points)
        await settleActivitySlots(db,o.cycle,'étude',ref,true)
      }
      if(trail.currency==='I' && trail.points>0) {
        const ledger='lignage/'+ref
        await reserveAura(db,a,p.id,trail.points,'étude-généalogique',ledger)
        await resolveAura(db,a,p.id,ledger,'committed')
      }
      await db.query('INSERT INTO lineage_contributions(id,dossier,step,person,note) VALUES($1,$2,$3,$4,$5)',
        [ref,id,step,p.id,field(f,'note',800)])
      break
    }
    case 'livrer': {
      requireThat(provider && p && trail && o.contract_state==='signée' && o.signed_at,'remise','Dossier indisponible pour la remise.')
      await partiesLive()
      requireThat(o.payer && await stillPayer(db,o.client,o.payer),'mandat','Le payeur doit encore être habilité.')
      const ready=await one(db,`SELECT count(*)::int=$2 AND statement_timestamp()>=$3::timestamptz+make_interval(hours=>$4) ready
        FROM lineage_contributions WHERE dossier=$1`,[id,trail.stages.length,o.signed_at,trail.hours])
      requireThat(ready?.ready,'remise','Terminez les étapes et respectez l’échéance annoncée.')
      const prepared=[trail.outcome,trail.report,'Source · '+trail.source].join('\n\n')
      const summary=field(f,'rapport',450,false)
      requireThat(!summary || prepared.length+2+summary.length<=1600,'rapport','La note complémentaire dépasse la place disponible pour ce rapport.')
      await contract(a,p,'livrer',{preuve:summary ? prepared+'\n\n'+summary : prepared})
      break
    }
    case 'recevoir':
      requireThat(client && p && o.state==='engagée','réception','Le commanditaire doit constater la remise.')
      await contract(a,p,'recevoir')
      await db.query("UPDATE lineage_orders SET state='close' WHERE id=$1",[id])
      break
    case 'contester':
      requireThat(client && o.state==='engagée' && o.contract_state==='livrée','recours','Seul le commanditaire peut contester cette remise.')
      await db.query("UPDATE lineage_orders SET state='contestée',dispute=$2 WHERE id=$1",[id,field(f,'motif',800)])
      break
    case 'juger': {
      const currentClient=await profile(db,o.client)
      requireThat(staff && o.state==='contestée' && o.contract_state==='livrée' &&
        o.client_account!==a.id && o.provider_account!==a.id && ['régler','rembourser'].includes(f.choix),
        'recours','Une Régie indépendante doit statuer sur une remise contestée.')
      const decision=field(f,'motif',800)
      if(f.choix==='régler') {
        requireThat(currentClient,'mandat','Le commanditaire doit encore être habilité.')
        await contract({id:currentClient.account,elevated:false},currentClient,'recevoir')
      } else {
        const party=currentClient || liveProvider
        requireThat(party,'contrat','Le contrat sera remboursé à la clôture du cycle.')
        await contract({id:party.account,elevated:false},party,'annuler-commande')
      }
      await db.query("UPDATE lineage_orders SET state='close',resolution=$2 WHERE id=$1",[id,decision])
      break
    }
    case 'annuler':
      requireThat((client || provider) && p && !['contestée','close'].includes(o.state) && o.contract_state!=='livrée',
        'annulation','Un rapport remis peut être réceptionné ou contesté.')
      if(o.contract) await contract(a,p,'annuler-commande')
      await db.query("UPDATE lineage_orders SET state='close',resolution=$2 WHERE id=$1",[id,field(f,'motif',800)])
      break
    default: requireThat(false,'opération','Opération indisponible.')
  }
  await db.query('UPDATE lineage_orders SET revision=revision+1 WHERE id=$1',[id])
  await audit(db,a.id,'commande-lignage.'+f.operation,id)
}

export async function lineageResearchChoices(db:Db,provider:string) {
  const cycle=await latestCycle(db)
  return cycle?.trading ? rows(db,`SELECT id,name,skills FROM pro_players WHERE id<>$1 ORDER BY name,id`,[provider]) : []
}
