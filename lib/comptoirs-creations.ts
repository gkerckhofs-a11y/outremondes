import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {profile} from './professional'
import {listPossessions,explorationComponent} from './possessions'
import {businessPerson,businessOnce,businessUuid as uuid,businessNumber as number,activeCounterparty,businessOpen} from './comptoirs-business'
import {comptoirProductionEnabled,itemByModel,forbiddenOrdinaryModel} from './comptoirs-rules'
import {auraEnabled} from './aura'
import {requireIndividualModule} from './individual-modules'
async function eligibleMaker(db:Db,person:string,discipline:string){
 const p=await profile(db,person)
 return Boolean(p&&(discipline==='artisanat'?p.profession==='INGENIEUR_ARTISAN':discipline==='alchimie'&&p.profession==='MEDECIN'&&await one(db,'SELECT 1 FROM craft_apothecaries WHERE person=$1',[person])))
}
async function markable(db:Db,maker:string,item:string,revision:number){
 const p=await one(db,`SELECT i.id,i.creator,i.owner,i.ownership_revision,i.status,i.stackable,i.identified,m.category,m.legal_status
 FROM possessions i JOIN possession_model_versions m ON (m.model,m.version)=(i.model,i.model_version)
 WHERE i.id=$1 AND i.creator=$2 AND i.owner=$2 AND i.ownership_revision=$3 AND i.status='active' AND i.identified AND NOT i.stackable
 AND m.category IN ('equipement','prestige','oeuvre') AND m.legal_status='licite'
 AND NOT EXISTS(SELECT 1 FROM possession_reservations r WHERE r.item=i.id AND r.state='active')
 AND NOT EXISTS(SELECT 1 FROM comptoir_item_marks s WHERE s.item=i.id)
 FOR UPDATE OF i`,[item,maker,revision])
 requireThat(p,'signature-bien','Seul le fabricant détenteur d’un objet individuel, libre et non signé peut l’inscrire.')
 return p
}
async function sign(db:Db,a:Actor,o:{id:string;item:string;maker:string;commissioner:string|null;title:string;dedication:string;ownership_revision:number}){
 await markable(db,o.maker,o.item,o.ownership_revision)
 const maker=await profile(db,o.maker),commissioner=o.commissioner?await profile(db,o.commissioner):null
 requireThat(maker&&(!o.commissioner||commissioner),'signature-personnage','Fabricant ou commanditaire indisponible.')
 await db.query('INSERT INTO comptoir_item_marks(item,offer,maker,commissioner,title,dedication,maker_name,commissioner_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[o.item,o.id,o.maker,o.commissioner,o.title,o.dedication,maker.name,commissioner?.name??null])
 await db.query("UPDATE comptoir_mark_offers SET state='signed' WHERE id=$1",[o.id])
 await audit(db,a.id,'comptoir-signature',o.item)
}
async function mark(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation
 await requireIndividualModule(db,'possessions')
 if(op==='signature-proposer'){
  const item=uuid(f.objet),revision=number(f.revision,1,2147483647)
  const title=field(f,'nom',120),dedication=field(f,'dedicace',500,false)
  await markable(db,p.id,item,revision)
  const commissioner=f.commanditaire?await activeCounterparty(db,p.id,uuid(f.commanditaire)):null
  await db.query("UPDATE comptoir_mark_offers SET state='expired' WHERE item=$1 AND state='offered' AND expires_at<=clock_timestamp()",[item])
  requireThat(!await one(db,"SELECT 1 FROM comptoir_mark_offers WHERE item=$1 AND state='offered'",[item]),'signature-offre','Une inscription est déjà proposée.')
  await db.query("INSERT INTO comptoir_mark_offers(id,item,maker,commissioner,title,dedication,ownership_revision,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '7 days')",[id,item,p.id,commissioner?.id??null,title,dedication,revision])
  if(commissioner)await notify(db,commissioner.account,'Une inscription de création requiert votre confirmation comme commanditaire.')
  else await sign(db,a,{id,item,maker:p.id,commissioner:null,title,dedication,ownership_revision:revision})
  return
 }
 const offer=uuid(f.offre),o=await one(db,"SELECT * FROM comptoir_mark_offers WHERE id=$1 AND state='offered' AND expires_at>clock_timestamp() FOR UPDATE",[offer])
 requireThat(o,'signature-offre','Inscription indisponible.')
 if(op==='signature-annuler'||op==='signature-refuser'){
  requireThat(op==='signature-annuler'?o.maker===p.id:o.commissioner===p.id,'signature-acces','Cette inscription est privée.')
  await db.query('UPDATE comptoir_mark_offers SET state=$2 WHERE id=$1',[offer,op==='signature-annuler'?'cancelled':'refused']);return
 }
 requireThat(op==='signature-accepter'&&o.commissioner===p.id,'signature-consentement','Seul le commanditaire peut confirmer.')
 await activeCounterparty(db,p.id,o.maker)
 await sign(db,a,{id:o.id,item:o.item,maker:o.maker,commissioner:o.commissioner,title:o.title,dedication:o.dedication,ownership_revision:o.ownership_revision})
}
async function researchProposal(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation
 if(op==='invention-proposer'){
  const research=uuid(f.recherche),makerId=uuid(f.fabricant),discipline=f.discipline
  requireThat(['artisanat','alchimie'].includes(discipline),'invention-discipline','Discipline invalide.')
  requireThat(await one(db,"SELECT 1 FROM pro_research WHERE id=$1 AND researcher=$2 AND state='achevée' AND stage=2 AND btrim(result)<>''",[research,p.id]),'invention-recherche','Une recherche canonique achevée vous appartenant est requise.')
  requireThat(!await one(db,'SELECT 1 FROM comptoir_inventions WHERE research=$1',[research]),'invention-recherche','Cette recherche dispose déjà d’un dossier d’invention.')
  const maker=makerId===p.id?p:await activeCounterparty(db,p.id,makerId)
  requireThat(await eligibleMaker(db,maker.id,discipline),'invention-metier','Choisissez un fabricant qualifié.')
  const proposal=field(f,'proposition',2500);requireThat(proposal.length>=10,'invention-proposition','Décrivez l’invention et son intérêt.')
  await db.query('INSERT INTO comptoir_inventions(id,research,researcher,maker,name,proposal,discipline,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,research,p.id,maker.id,field(f,'nom',140),proposal,discipline,maker.id===p.id?'submitted':'offered'])
  if(maker.id!==p.id)await notify(db,maker.account,'Un chercheur propose de vous associer à une invention.');return
 }
 const invention=uuid(f.invention),r=await one(db,'SELECT * FROM comptoir_inventions WHERE id=$1 FOR UPDATE',[invention])
 requireThat(r&&['offered','submitted'].includes(r.state),'invention-etat','Dossier indisponible.')
 if(op==='invention-annuler'){
  requireThat([r.researcher,r.maker].includes(p.id),'invention-acces','Dossier privé.')
  await db.query("UPDATE comptoir_inventions SET state='cancelled' WHERE id=$1",[invention]);return
 }
 requireThat(op==='invention-consentir'&&r.state==='offered'&&r.maker===p.id&&await eligibleMaker(db,p.id,r.discipline),'invention-consentement','Le fabricant doit accepter sa participation.')
 await activeCounterparty(db,p.id,r.researcher)
 await db.query("UPDATE comptoir_inventions SET state='submitted' WHERE id=$1",[invention])
}
async function review(db:Db,a:Actor,f:Fields,id:string){
 await permit(db,a,'régie')
 const invention=uuid(f.invention),r=await one(db,"SELECT * FROM comptoir_inventions WHERE id=$1 AND state='submitted' FOR UPDATE",[invention])
 const reason=field(f,'motif',1000)
 requireThat(r&&reason.length>=10,'invention-decision','Dossier soumis et motif détaillé requis.')
 if(f.operation==='invention-refuser'){
  await db.query("UPDATE comptoir_inventions SET state='rejected',decided_by=$2,reason=$3,decided_at=statement_timestamp() WHERE id=$1",[invention,a.id,reason])
 }else{
  requireThat(f.operation==='invention-approuver'&&await eligibleMaker(db,r.maker,r.discipline),'invention-metier','Fabricant qualifié requis.')
  const [rawModel,rawVersion,...extra]=(f.resultat||'').split('/')
  requireThat(!extra.length,'invention-modele','Version invalide.')
  const model=uuid(rawModel),version=number(rawVersion,1,2147483647),output=await one(db,'SELECT * FROM possession_model_versions WHERE model=$1 AND version=$2 AND published_at IS NOT NULL',[model,version])
  // Inventions only create narrative ordinary objects from a new explicitly approved model.
  // Never unlock founding healing, shields, forbidden effects or strategic resources.
  requireThat(output&&!itemByModel(model)&&!forbiddenOrdinaryModel(model)&&output.legal_status==='licite'&&!output.work&&output.transferable&&
   (r.discipline==='alchimie'?output.category==='preparation':['equipement','prestige'].includes(output.category))&&
   !/nacre|érébium|larmes des anciens|bouclier|anneau de champ|lame sacrée|armure chevaleresque|stase|poison|calice de l[’']abîme|régénération|vigueur/i.test(output.name),
   'invention-modele','Choisissez un modèle ordinaire distinct du catalogue fondateur, sans effet réservé.')
  requireThat(!await one(db,'SELECT 1 FROM craft_recipes WHERE result=$1',[model]),'invention-modele','Un plan existe déjà pour ce modèle ; préparez un modèle distinct.')
  requireThat(f.narratif==='oui'&&['oui','non'].includes(f.transmissible)&&['publique','privée'].includes(f.portee),'invention-effet','Confirmez l’absence de nouvel effet mécanique et les droits de transmission.')
  const aura=number(f.aura,1,100),quantity=number(f.quantite,1,100),facility=f.installation||null
  requireThat((output.stackable||quantity===1)&&(!facility||['atelier','laboratoire'].includes(facility)),'invention-fabrication','Quantité ou installation non admissible.')
  const ingredients:{model:string;version:number;units:number}[]=[]
  for(let n=1;n<=4;n++){
   if(!f['matiere'+n])continue
   const [m,v,...more]=f['matiere'+n].split('/'),model=uuid(m),version=number(v,1,2147483647),units=number(f['unites'+n],1,100)
   requireThat(!more.length&&!ingredients.some(i=>i.model===model&&i.version===version),'invention-matiere','Regroupez chaque matière sur une ligne.')
   await explorationComponent(db,model,version);ingredients.push({model,version,units})
  }
  requireThat(ingredients.length>0,'invention-matiere','Au moins un composant est requis.')
  await db.query('INSERT INTO craft_recipes(id,edition,name,discipline,public,result,result_version,facility,author) VALUES($1,1,$2,$3,$4,$5,$6,$7,$8)',[id,r.name,r.discipline,f.portee==='publique',model,version,facility,a.id])
  for(const i of ingredients)await db.query('INSERT INTO craft_ingredients(recipe,edition,model,model_version,units) VALUES($1,1,$2,$3,$4)',[id,i.model,i.version,i.units])
  await db.query('INSERT INTO comptoir_v60_terms(recipe,edition,aura_cost,output_units,starter,transmissible) VALUES($1,1,$2,$3,false,$4)',[id,aura,quantity,f.transmissible==='oui'])
  await db.query("INSERT INTO craft_knowledge(person,recipe,edition,source,mentor) VALUES($1,$2,1,$3,$4)",[r.maker,id,'Invention reconnue · '+invention,a.id])
  await db.query("UPDATE comptoir_inventions SET state='approved',decided_by=$2,reason=$3,decided_at=statement_timestamp(),recipe=$4,edition=1 WHERE id=$1",[invention,a.id,reason,id])
 }
 await audit(db,a.id,'comptoir-invention-decision',invention)
 for(const person of new Set([r.researcher,r.maker])){
  const who=await profile(db,person);if(who)await notify(db,who.account,'La Régie a statué sur votre dossier d’invention.')
 }
}
export async function creationsAction(db:Db,a:Actor,f:Fields){
 requireThat(await businessOpen(db),'creation-ferme','Le registre des créations est fermé.')
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','creation-confirmation','Confirmez cette opération.')
  if(['invention-approuver','invention-refuser'].includes(f.operation))return review(db,a,f,id)
  const p=await businessPerson(db,a)
  if(f.operation.startsWith('signature-'))return mark(db,a,p,f,id)
  if(f.operation.startsWith('invention-'))return researchProposal(db,a,p,f,id)
  requireThat(false,'creation-action','Action inconnue.')
 })
}
export async function creationsDesk(db:Db,a:Actor){
 const p=await businessPerson(db,a)
 const [items,eligible,marks,inventions,research,contacts]=await Promise.all([
  listPossessions(db,p.id),
  rows<{id:string}>(db,"SELECT p.id FROM possessions p WHERE p.owner=$1 AND p.creator=$1 AND p.status='active' AND p.identified AND NOT p.stackable AND NOT EXISTS(SELECT 1 FROM comptoir_item_marks m WHERE m.item=p.id) AND NOT EXISTS(SELECT 1 FROM possession_reservations r WHERE r.item=p.id AND r.state='active')",[p.id]),
  rows(db,"SELECT m.*,a.sheet->>'nom' maker_name,b.sheet->>'nom' commissioner_name FROM comptoir_mark_offers m JOIN people a ON a.id=m.maker LEFT JOIN people b ON b.id=m.commissioner WHERE m.maker=$1 OR m.commissioner=$1 ORDER BY m.created_at DESC",[p.id]),
  rows(db,"SELECT i.*,p.sheet->>'nom' researcher_name,m.sheet->>'nom' maker_name FROM comptoir_inventions i JOIN people p ON p.id=i.researcher JOIN people m ON m.id=i.maker WHERE i.researcher=$1 OR i.maker=$1 ORDER BY i.created_at DESC",[p.id]),
  rows<{id:string;title:string}>(db,"SELECT r.id,m.title FROM pro_research r JOIN pro_science_models m ON m.id=r.model WHERE r.researcher=$1 AND r.state='achevée' AND r.stage=2 AND btrim(r.result)<>'' AND NOT EXISTS(SELECT 1 FROM comptoir_inventions i WHERE i.research=r.id) ORDER BY r.cycle DESC",[p.id]),
  rows<{id:string;name:string;profession:string}>(db,"SELECT id,name,profession FROM pro_players pr WHERE id<>$1 AND (published OR house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=pr.account) OR (b.contact=$3 AND b.owner=pr.account)) ORDER BY name",[p.id,p.house,a.id])
 ])
 return {p,items:items.filter(i=>eligible.some(x=>x.id===i.id)&&['equipement','prestige','oeuvre'].includes(i.category||'')),marks,inventions,research,contacts,production:comptoirProductionEnabled()&&await auraEnabled(db)}
}
export async function inventionOffice(db:Db,a:Actor){
 await permit(db,a,'régie');requireThat(await businessOpen(db),'creation-ferme','Le registre des créations est fermé.')
 const [inventions,models]=await Promise.all([
  rows(db,"SELECT i.*,p.sheet->>'nom' researcher_name,m.sheet->>'nom' maker_name,r.result research_result FROM comptoir_inventions i JOIN people p ON p.id=i.researcher JOIN people m ON m.id=i.maker JOIN pro_research r ON r.id=i.research WHERE i.state IN ('submitted','approved','rejected') ORDER BY i.created_at DESC"),
  rows<{model:string;version:number;name:string;category:string}>(db,"SELECT model,version,name,category FROM possession_model_versions WHERE published_at IS NOT NULL AND legal_status='licite' AND transferable AND work IS NULL ORDER BY name,version DESC")
 ])
 return {inventions,outputs:models.filter(x=>!itemByModel(x.model)&&['equipement','prestige','preparation'].includes(x.category)),ingredients:models.filter(x=>x.category.startsWith('composant'))}
}
