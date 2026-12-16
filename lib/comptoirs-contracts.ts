import {civilPresence} from './civil-travel'
import {nearby} from './shop-location'
import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,economyTest,latestCycle,personalAccount,post} from './economy-ledger'
import {requireIndividualModule} from './individual-modules'
import {profile,mayContact} from './professional'
import {listTradeablePossessionModels,listPossessions,reservePossession,releasePossession,transferPossession,transferablePossession} from './possessions'
import {businessPerson,businessOnce,businessMove,businessUuid as uuid,businessNumber as number,activeCounterparty,businessOpen} from './comptoirs-business'
import {splitCommission} from './comptoirs-business-rules'
import {comptoirProductionEnabled,forbiddenOrdinaryModel,itemByModel,recipeId} from './comptoirs-rules'
import {auraEnabled} from './aura'
const escrow=(id:string)=>'séquestre:comptoirs/contrat/'+id
const remaining=(c:{units:number;cycles:number;delivered:number;unit_price:number})=>(c.units*c.cycles-c.delivered)*c.unit_price
export type Contract={id:string;buyer:string;invited:string|null;supplier:string|null;model:string;units:number;unit_price:number;cycles:number;start_cycle:number;partial:boolean;delivered:number;state:string;buyer_cancel:boolean;supplier_cancel:boolean}
export async function closeContract(db:Db,c:Contract,state:'expired'|'cancelled',actor?:Actor){
 const left=remaining(c)
 requireThat(await available(db,escrow(c.id),'C')===left,'contrat-provision','Séquestre incohérent : saisissez la Régie.')
 if(left)await post(db,{id:'comptoir-contrat/retour/'+c.id,cycle:null,kind:'comptoir-contrat-retour',label:'Restitution du solde non livré',actor:actor?.id,detail:{contract:c.id,state}},[{asset:'C',units:left,from:escrow(c.id),to:personalAccount(c.buyer)}])
 await db.query('UPDATE comptoir_supply_contracts SET state=$2 WHERE id=$1',[c.id,state])
 await audit(db,actor?.id??null,'comptoir-contrat-'+state,c.id)
}
async function closeConsignment(db:Db,c:{id:string;item:string;owner:string;units:number},state:string){
 await releasePossession(db,{ref:c.id,item:c.item,owner:c.owner,quantity:c.units})
 await db.query('UPDATE comptoir_consignment SET state=$2 WHERE id=$1',[c.id,state])
}
// Called from scheduled expiry and before new commercial mutations, even when closing the pilot.
// A missed tranche ends the remaining contract; previously delivered goods/payments remain.
export async function expireCommerce(db:Db){
 if(!await economyTest(db))return 0
 if(!(await one(db,"SELECT to_regclass('comptoir_supply_contracts') AS relation"))?.relation)return 0
 const cycle=await latestCycle(db)
 const current=Number(cycle?.number??0),ended=cycle&&!cycle.trading&&(cycle.state==='publié'||new Date(cycle.ends).getTime()<=Date.now())
 let count=0
 for(const c of await rows<Contract>(db,"SELECT c.* FROM comptoir_supply_contracts c WHERE c.state IN ('offered','active') ORDER BY c.id FOR UPDATE")){
  const elapsed=Math.max(0,Math.min(c.cycles,current-c.start_cycle+(ended?1:0)))
  if(c.delivered<elapsed*c.units||!await profile(db,c.buyer)||c.supplier&&!await profile(db,c.supplier)){
   await closeContract(db,c,'expired');count++
  }
 }
 for(const c of await rows<{id:string;item:string;owner:string;units:number}>(db,"SELECT c.id,c.item,c.owner,c.units FROM comptoir_consignment c JOIN comptoir_shops s ON s.id=c.shop WHERE c.state IN ('offered','active') AND (c.expires_at<=clock_timestamp() OR NOT EXISTS(SELECT 1 FROM pro_players WHERE id=c.owner) OR NOT EXISTS(SELECT 1 FROM pro_players WHERE id=s.owner)) ORDER BY c.id FOR UPDATE OF c")){
  await closeConsignment(db,c,'expired');count++
 }
 await db.query("UPDATE comptoir_knowledge_offers SET state='expired' WHERE state='offered' AND expires_at<=clock_timestamp()")
 return count
}
async function supply(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation
 if(op==='contrat-creer'){
  const {cycle}=await requireIndividualModule(db,'possessions')
  const model=uuid(f.modele),units=number(f.quantite,1,1000),price=number(f.prix),cycles=number(f.cycles,1,12)
  const start=number(f.debut,cycle,cycle+1),total=units*price*cycles
  requireThat(total<=1000000&&['oui','non'].includes(f.partiel)&&!forbiddenOrdinaryModel(model)&&(await listTradeablePossessionModels(db)).some(x=>x.id===model),'contrat-modele','Modèle ou montant du contrat indisponible.')
  const invited=f.fournisseur?uuid(f.fournisseur):null
  if(invited)await activeCounterparty(db,p.id,invited)
  else requireThat(await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND published',[p.id]),'contrat-public','Publiez votre fiche avant une commande publique.')
  await businessMove(db,a,id,'Réservation de la commande commerciale',[{asset:'C',units:total,from:personalAccount(p.id),to:escrow(id)}],{contract:id})
  await db.query("INSERT INTO comptoir_supply_contracts(id,buyer,invited,model,units,unit_price,cycles,start_cycle,partial,description) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[id,p.id,invited,model,units,price,cycles,start,f.partiel==='oui',field(f,'description',1000,false)])
  if(invited){const target=await profile(db,invited);if(target)await notify(db,target.account,'Une commande commerciale vous attend.')}
  return
 }
 const contract=uuid(f.contrat),c=await one<Contract>(db,'SELECT * FROM comptoir_supply_contracts WHERE id=$1 FOR UPDATE',[contract])
 requireThat(c&&['offered','active'].includes(c.state),'contrat-etat','Contrat clos ou indisponible.')
 if(op==='contrat-accepter'){
  requireThat(c.state==='offered'&&c.buyer!==p.id&&(!c.invited||c.invited===p.id),'contrat-fournisseur','Cette commande ne vous est pas ouverte.')
  const buyer=await activeCounterparty(db,p.id,c.buyer)
  requireThat(c.invited||await one(db,'SELECT 1 FROM pro_players WHERE id=ANY($1::uuid[]) AND published HAVING count(*)=2',[[p.id,c.buyer]]),'contrat-public','Les fiches publiques sont requises pour une commande ouverte.')
  const current=await latestCycle(db)
  requireThat(current&&Number(current.number)<=c.start_cycle,'contrat-cycle','La première livraison a déjà expiré.')
  await db.query("UPDATE comptoir_supply_contracts SET supplier=$2,state='active' WHERE id=$1",[contract,p.id]);await notify(db,buyer.account,'Votre contrat commercial a trouvé un fournisseur.');return
 }
 requireThat(c.buyer===p.id||c.supplier===p.id||c.invited===p.id,'contrat-acces','Contrat privé.')
 if(op==='contrat-annuler'){
  if(c.state==='offered'){requireThat(c.buyer===p.id||c.invited===p.id,'contrat-acces','Annulation indisponible.');await closeContract(db,c,'cancelled',a);return}
  requireThat(c.buyer===p.id||c.supplier===p.id,'contrat-acces','Annulation indisponible.')
  const column=c.buyer===p.id?'buyer_cancel':'supplier_cancel'
  await db.query('UPDATE comptoir_supply_contracts SET '+column+'=true WHERE id=$1',[contract])
  if(c.buyer===p.id?c.supplier_cancel:c.buyer_cancel)await closeContract(db,c,'cancelled',a)
  return
 }
 requireThat(op==='contrat-livrer'&&c.state==='active'&&c.supplier===p.id,'contrat-livraison','Livraison indisponible.')
 await activeCounterparty(db,p.id,c.buyer)
 const {cycle}=await requireIndividualModule(db,'possessions')
 const index=cycle-c.start_cycle
 requireThat(index>=0&&index<c.cycles,'contrat-cycle','Aucune livraison prévue pour ce cycle.')
 const previous=Number((await one(db,'SELECT coalesce(sum(units),0) n FROM comptoir_supply_deliveries WHERE contract=$1 AND cycle=$2',[contract,cycle]))?.n??0)
 requireThat(c.delivered===index*c.units+previous,'contrat-cycle','Les livraisons précédentes ne sont pas complètes.')
 const units=number(f.quantite,1,c.units-previous)
 requireThat(c.partial||units===c.units,'contrat-partiel','Ce contrat exige la totalité du lot.')
 const item=uuid(f.objet),holding=await transferablePossession(db,p.id,item)
 requireThat(holding.model===c.model&&holding.available>=units,'contrat-bien','Le lot ne correspond pas à la commande.')
 const price=units*c.unit_price
 await reservePossession(db,{ref:id,item,owner:p.id,quantity:units})
 await businessMove(db,a,id,'Paiement de la livraison',[{asset:'C',units:price,from:escrow(contract),to:personalAccount(p.id)}],{contract,cycle,units})
 const received=await transferPossession(db,{ref:id,item,owner:p.id,recipient:c.buyer,quantity:units,price})
 await db.query('INSERT INTO comptoir_supply_deliveries(id,contract,cycle,item,received,supplier,units,credits) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,contract,cycle,item,received,p.id,units,price])
 await db.query("UPDATE comptoir_supply_contracts SET delivered=delivered+$2,state=CASE WHEN delivered+$2=units*cycles THEN 'done' ELSE state END WHERE id=$1",[contract,units])
}
async function deposit(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation
 if(op==='depot-proposer'){
  await requireIndividualModule(db,'possessions')
  const shop=uuid(f.enseigne),item=uuid(f.objet),units=number(f.quantite,1,1000),total=number(f.prix),bps=number(f.commission,0,10000),days=number(f.jours,1,30)
  const s=await one(db,'SELECT s.* FROM comptoir_shops s JOIN pro_players p ON p.id=s.owner WHERE s.id=$1 AND s.active AND p.published',[shop])
  requireThat(s,'depot-enseigne','Enseigne indisponible.')
  await activeCounterparty(db,p.id,s.owner)
  const holding=await transferablePossession(db,p.id,item)
  requireThat(holding.legalStatus==='licite'&&holding.available>=units&&!forbiddenOrdinaryModel(holding.model||''),'depot-bien','Ce lot n’est pas admis au dépôt-vente ordinaire.')
  await reservePossession(db,{ref:id,item,owner:p.id,quantity:units})
  await db.query("INSERT INTO comptoir_consignment(id,owner,shop,item,units,total_price,commission_bps,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+$8*interval '1 day')",[id,p.id,shop,item,units,total,bps,days])
  const merchant=await profile(db,s.owner);if(merchant)await notify(db,merchant.account,'Un dépôt-vente vous est proposé.');return
 }
 const dep=uuid(f.depot),c=await one(db,"SELECT c.*,s.owner merchant,s.active shop_active,s.world FROM comptoir_consignment c JOIN comptoir_shops s ON s.id=c.shop WHERE c.id=$1 AND c.state IN ('offered','active') AND c.expires_at>clock_timestamp() FOR UPDATE OF c",[dep])
 requireThat(c,'depot-etat','Dépôt-vente indisponible.')
 if(op==='depot-annuler'){requireThat([c.owner,c.merchant].includes(p.id),'depot-acces','Dépôt privé.');await closeConsignment(db,{id:c.id,item:c.item,owner:c.owner,units:c.units},'cancelled');return}
 if(op==='depot-accepter'){
  requireThat(c.merchant===p.id&&c.state==='offered'&&c.shop_active,'depot-acces','Seul le négociant peut accepter.')
  await activeCounterparty(db,p.id,c.owner)
  requireThat(await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND published',[p.id]),'depot-public','L’enseigne doit être publique.')
  await db.query("UPDATE comptoir_consignment SET state='active' WHERE id=$1",[dep]);return
 }
 requireThat(op==='depot-acheter'&&c.state==='active'&&c.shop_active&&p.id!==c.owner&&p.id!==c.merchant,'depot-acces','Offre indisponible.')
 await requireIndividualModule(db,'possessions')
 requireThat(nearby(c.world,(await civilPresence(db,p.id)).world),'commerce-distance','Rejoignez la planète du dépôt-vente pour acheter ce bien.')
 const merchant=await activeCounterparty(db,p.id,c.merchant)
 await activeCounterparty(db,p.id,c.owner)
 requireThat(await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND published',[merchant.id]),'depot-public','Enseigne indisponible.')
 requireThat(number(f.prix)===c.total_price,'depot-prix','Le montant ne correspond pas à l’offre.')
 const {commission,proceeds}=splitCommission(c.total_price,c.commission_bps)
 await businessMove(db,a,id,'Règlement du dépôt-vente',[{asset:'C',units:proceeds,from:personalAccount(p.id),to:personalAccount(c.owner)},{asset:'C',units:commission,from:personalAccount(p.id),to:personalAccount(c.merchant)}].filter(x=>x.units>0) as import('./economy-ledger').Move[],{deposit:dep,commission,proceeds})
 const received=await transferPossession(db,{ref:dep,item:c.item,owner:c.owner,recipient:p.id,quantity:c.units,price:c.total_price})
 await db.query("UPDATE comptoir_consignment SET state='sold',buyer=$2,received=$3 WHERE id=$1",[dep,p.id,received])
}
async function eligibleKnowledge(db:Db,person:string,recipe:string,edition:number){
 const p=await profile(db,person),r=await one(db,'SELECT r.discipline FROM craft_recipes r JOIN comptoir_v60_terms t ON t.recipe=r.id AND t.edition=r.edition WHERE r.id=$1 AND r.edition=$2 AND t.transmissible',[recipe,edition])
 return Boolean(p&&r&&(r.discipline==='artisanat'?p.profession==='INGENIEUR_ARTISAN':r.discipline==='alchimie'&&p.profession==='MEDECIN'&&await one(db,'SELECT 1 FROM craft_apothecaries WHERE person=$1',[person])))
}
async function knowledge(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 requireThat(comptoirProductionEnabled()&&await auraEnabled(db),'savoir-ferme','La production et les transmissions sont fermées.')
 if(f.operation==='savoir-proposer'){
  const [rawRecipe,rawEdition,...extra]=(f.recetteEdition||'').split('/')
  requireThat(!extra.length,'savoir-reference','Édition invalide.')
  const student=await activeCounterparty(db,p.id,uuid(f.destinataire)),recipe=uuid(rawRecipe),edition=number(rawEdition,1,2147483647),price=number(f.prix,0)
  requireThat(await eligibleKnowledge(db,p.id,recipe,edition)&&await eligibleKnowledge(db,student.id,recipe,edition)&&await one(db,'SELECT 1 FROM craft_knowledge WHERE person=$1 AND recipe=$2 AND edition=$3',[p.id,recipe,edition])&&!await one(db,'SELECT 1 FROM craft_knowledge WHERE person=$1 AND recipe=$2 AND edition=$3',[student.id,recipe,edition]),'savoir-droit','Savoir ou destinataire non admissible.')
  await db.query("INSERT INTO comptoir_knowledge_offers(id,teacher,student,recipe,edition,price,expires_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()+interval '7 days')",[id,p.id,student.id,recipe,edition,price])
  await notify(db,student.account,'Une transmission de savoir vous est proposée.');return
 }
 const offer=uuid(f.offre),r=await one(db,"SELECT * FROM comptoir_knowledge_offers WHERE id=$1 AND state='offered' AND expires_at>clock_timestamp() FOR UPDATE",[offer])
 requireThat(r,'savoir-offre','Transmission indisponible.')
 if(f.operation==='savoir-refuser'||f.operation==='savoir-annuler'){
  requireThat(f.operation==='savoir-refuser'?r.student===p.id:r.teacher===p.id,'savoir-acces','Offre privée.')
  await db.query('UPDATE comptoir_knowledge_offers SET state=$2 WHERE id=$1',[offer,f.operation==='savoir-refuser'?'refused':'cancelled']);return
 }
 requireThat(f.operation==='savoir-accepter'&&r.student===p.id,'savoir-acces','Offre privée.')
 await activeCounterparty(db,p.id,r.teacher)
 requireThat(await eligibleKnowledge(db,p.id,r.recipe,r.edition)&&await eligibleKnowledge(db,r.teacher,r.recipe,r.edition)&&await one(db,'SELECT 1 FROM craft_knowledge WHERE person=$1 AND recipe=$2 AND edition=$3',[r.teacher,r.recipe,r.edition])&&!await one(db,'SELECT 1 FROM craft_knowledge WHERE person=$1 AND recipe=$2 AND edition=$3',[p.id,r.recipe,r.edition]),'savoir-droit','Les conditions de transmission ne sont plus réunies.')
 if(r.price)await businessMove(db,a,id,'Transmission de savoir',[{asset:'C',units:r.price,from:personalAccount(p.id),to:personalAccount(r.teacher)}],{offer})
 await db.query("INSERT INTO craft_knowledge(person,recipe,edition,source,mentor) VALUES($1,$2,$3,$4,(SELECT account FROM people WHERE id=$5))",[p.id,r.recipe,r.edition,'Transmission commerciale '+offer,r.teacher])
 await db.query("UPDATE comptoir_knowledge_offers SET state='accepted' WHERE id=$1",[offer])
}
export async function contractsAction(db:Db,a:Actor,f:Fields){
 const p=await businessPerson(db,a)
 await expireCommerce(db)
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','affaires-confirmation','Confirmez cette opération.')
  if(f.operation.startsWith('contrat-'))return supply(db,a,p,f,id)
  if(f.operation.startsWith('depot-'))return deposit(db,a,p,f,id)
  if(f.operation.startsWith('savoir-'))return knowledge(db,a,p,f,id)
  if(f.operation==='gazette-publier'){
   requireThat(await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND published',[p.id])&&['annonce','fournisseur','enchère','découverte','financement'].includes(f.type),'gazette-public','Publiez votre fiche et choisissez un type d’annonce.')
   await db.query('INSERT INTO comptoir_gazette(id,author,title,body,kind) VALUES($1,$2,$3,$4,$5)',[id,p.id,field(f,'titre',120),field(f,'texte',1500),f.type]);return
  }
  if(f.operation==='gazette-retirer'){
   const article=uuid(f.article)
   const own=await one(db,'SELECT author FROM comptoir_gazette WHERE id=$1',[article])
   requireThat(own,'gazette-article','Annonce inconnue.')
   if(own.author!==p.id)await permit(db,a,'régie')
   await db.query('UPDATE comptoir_gazette SET withdrawn=true WHERE id=$1',[article]);return
  }
  requireThat(false,'affaires-action','Action commerciale inconnue.')
 })
}
export async function contractsDesk(db:Db,a:Actor){
 requireThat(await businessOpen(db),'affaires-ferme','Les contrats sont fermés.')
 const p=await businessPerson(db,a)
 const [contracts,deposits,knowledge,news,models,items,cycle,shops,known]=await Promise.all([
  rows(db,`SELECT c.*,b.sheet->>'nom' buyer_name,s.sheet->>'nom' supplier_name,m.name AS model_name,
   coalesce((SELECT sum(d.units) FROM comptoir_supply_deliveries d WHERE d.contract=c.id AND d.cycle=(SELECT max(number) FROM eco_cycles)),0)::int AS current_units
   FROM comptoir_supply_contracts c JOIN people b ON b.id=c.buyer LEFT JOIN people s ON s.id=c.supplier
   JOIN LATERAL(SELECT name FROM possession_model_versions WHERE model=c.model AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1)m ON true
   WHERE c.buyer=$1 OR c.supplier=$1 OR c.invited=$1 OR (c.state='offered' AND c.invited IS NULL AND EXISTS(SELECT 1 FROM pro_players WHERE id=c.buyer AND published) AND NOT EXISTS(SELECT 1 FROM social_blocks x WHERE (x.owner=$2 AND x.contact=b.account) OR (x.contact=$2 AND x.owner=b.account))) ORDER BY c.created_at DESC`,[p.id,a.id]),
  rows(db,`SELECT c.*,s.name shop_name,s.owner merchant,s.world,m.name item_name FROM comptoir_consignment c JOIN comptoir_shops s ON s.id=c.shop JOIN possessions i ON i.id=c.item JOIN possession_model_versions m ON (m.model,m.version)=(i.model,i.model_version)
   WHERE c.owner=$1 OR s.owner=$1 OR c.buyer=$1 OR (c.state='active' AND c.expires_at>clock_timestamp() AND s.active AND EXISTS(SELECT 1 FROM pro_players WHERE id=s.owner AND published) AND EXISTS(SELECT 1 FROM pro_players WHERE id=c.owner) AND NOT EXISTS(SELECT 1 FROM social_blocks x JOIN people z ON z.account=CASE WHEN x.owner=$2 THEN x.contact ELSE x.owner END WHERE (x.owner=$2 OR x.contact=$2) AND z.id IN(c.owner,s.owner))) ORDER BY c.created_at DESC`,[p.id,a.id]),
  rows(db,"SELECT o.*,r.name,p.sheet->>'nom' teacher_name,q.sheet->>'nom' student_name FROM comptoir_knowledge_offers o JOIN craft_recipes r ON r.id=o.recipe AND r.edition=o.edition JOIN people p ON p.id=o.teacher JOIN people q ON q.id=o.student WHERE o.teacher=$1 OR o.student=$1 ORDER BY o.created_at DESC",[p.id]),
  rows(db,"SELECT g.*,p.name author_name FROM comptoir_gazette g JOIN pro_players p ON p.id=g.author WHERE NOT g.withdrawn AND p.published AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$1 AND b.contact=p.account) OR (b.contact=$1 AND b.owner=p.account)) ORDER BY g.created_at DESC LIMIT 100",[a.id]),
  listTradeablePossessionModels(db),listPossessions(db,p.id),latestCycle(db),
  rows<{id:string;name:string}>(db,"SELECT s.id,s.name FROM comptoir_shops s JOIN pro_players p ON p.id=s.owner WHERE s.active AND p.published AND s.owner<>$1 AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$2 AND b.contact=p.account) OR (b.contact=$2 AND b.owner=p.account)) ORDER BY s.name",[p.id,a.id]),
  rows<{id:string;edition:number;name:string}>(db,'SELECT r.id,r.edition,r.name FROM craft_knowledge k JOIN craft_recipes r ON r.id=k.recipe AND r.edition=k.edition JOIN comptoir_v60_terms t ON t.recipe=r.id AND t.edition=r.edition WHERE k.person=$1 AND t.transmissible ORDER BY r.name',[p.id])
 ])
 const position=await civilPresence(db,p.id)
 return {p,contracts,deposits:deposits.filter(d=>[d.owner,d.merchant,d.buyer].includes(p.id)||nearby(d.world,position.world)),knowledge,news,models,items,cycle,shops,known,production:comptoirProductionEnabled()&&await auraEnabled(db)}
}
