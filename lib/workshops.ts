import { allowed, audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { civilPresence } from './civil-travel'
import { individualModule, requireIndividualModule } from './individual-modules'
import { consumeWorkshopInput, explorationComponent, makeWorkshopItem, releasePossession, reservePossession } from './possessions'
import { finishSlots, profile, reserveSlot, uuid, type Professional } from './professional'
import { latestCycle, economyTest } from './economy-ledger'
import { auraEnabled,reserveAura,resolveAura } from './aura'
import { comptoirProductionEnabled,comptoirPath,itemByModel,forbiddenOrdinaryModel } from './comptoirs-rules'
const productionReservation=(job:string)=>'comptoir/atelier/'+job
const productionTerms=(db:Db,r:{id:string;edition:number})=>one(db,'SELECT * FROM comptoir_v60_terms WHERE recipe=$1 AND edition=$2',[r.id,r.edition])

type Recipe={id:string;edition:number;name:string;discipline:'alchimie'|'artisanat'|'arts';facility:string|null;public:boolean;result:string;result_version:number}
const professions={alchimie:'MEDECIN',artisanat:'INGENIEUR_ARTISAN',arts:'MENESTREL_ARTISTE'} as const
const activity=(r:Recipe)=>r.discipline==='arts'?'œuvre':'commande'
const categories={alchimie:['preparation'],artisanat:['prestige','equipement'],arts:['oeuvre']} as const
const patron=(db:Db,a:Actor)=>one<Professional>(db,'SELECT * FROM pro_players WHERE account=$1',[a.id])
const number=(s:string,max=2147483647)=>{
  requireThat(/^\d+$/.test(s)&&Number(s)<=max&&Number(s)>0,'quantité','Quantité ou édition invalide.')
  return Number(s)
}
async function workshopEligible(db:Db,p:Professional,r:Recipe) {
  return p.profession===professions[r.discipline] && (r.discipline!=='alchimie' ||
    Boolean(await one(db,'SELECT 1 FROM craft_apothecaries WHERE person=$1',[p.id])))
}
async function eligible(db:Db,p:Professional,r:Recipe) {
  requireThat(await workshopEligible(db,p,r),'métier','Cette fabrication demande le métier actif et la spécialisation indiqués.')
}
async function facilities(db:Db,p:Professional) {
  const presence=await civilPresence(db,p.id)
  return rows<{id:string;name:string;kind:string}>(db,`SELECT f.id,f.name,f.kind FROM pro_facilities f WHERE f.fief=$1 AND f.state='actif'
    AND (f.master=$2 OR EXISTS(SELECT FROM pro_lab_users u WHERE u.facility=f.id AND u.person=$2)) ORDER BY f.name,f.id`,[presence.world,p.id])
}
async function content(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  if(f.operation==='spécialiser') {
    const p=await profile(db,uuid(f.personne)),source=field(f,'source',300)
    requireThat(p?.profession==='MEDECIN' && await one(db,`SELECT 1 FROM pro_evidence WHERE id=$1 AND person=$2 AND skill='MEDECINE' AND state='reconnue'
      UNION ALL SELECT 1 FROM pro_lessons WHERE id::text=$1 AND student=$2 AND skill='MEDECINE' AND state='acquise'`,[source,p.id]),'formation','Une activité médicale reconnue ou une formation acquise doit attester ce parcours.')
    await db.query('INSERT INTO craft_apothecaries VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[p.id,source,a.id])
    return audit(db,a.id,'atelier.spécialisation',p.id,source)
  }
  if(f.operation==='enseigner'){
    const p=await profile(db,uuid(f.personne)),id=uuid(f.recette),v=number(f.edition),source=field(f,'source',300)
    requireThat(p && await one(db,'SELECT 1 FROM craft_recipes WHERE id=$1 AND edition=$2',[id,v]),'recette','Personnage ou édition inconnu.')
    await db.query('INSERT INTO craft_knowledge VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[p.id,id,v,source,a.id])
    return audit(db,a.id,'atelier.transmettre',id,source)
  }
  const id=uuid(f.id),edition=number(f.edition), discipline=f.discipline as Recipe['discipline']
  requireThat(Object.hasOwn(professions,discipline)&&['publique','privée'].includes(f.portee),'recette','Choisissez la discipline et la visibilité.')
  const previous=await one(db,'SELECT max(edition) AS n FROM craft_recipes WHERE id=$1',[id])
  requireThat(edition===(previous?.n??0)+1,'version','Cette édition doit suivre la dernière publication.')
  const [model,version]=field(f,'resultat',100).split('/'),v=number(version)
  const output=await one(db,'SELECT * FROM possession_model_versions WHERE model=$1 AND version=$2 AND published_at IS NOT NULL',[uuid(model),v])
  requireThat(!await one(db,'SELECT 1 FROM craft_recipes r JOIN comptoir_v60_terms t ON t.recipe=r.id AND t.edition=r.edition WHERE r.result=$1',[model]),'comptoir-modele','Les nouveaux plans des Comptoirs suivent leur procédure de validation et leur coût d’Aura.')
   const ritual=f.rite==='calice'
  requireThat(!ritual || discipline==='alchimie' && output?.category==='preparation' && !output.stackable,'calice','Un calice est une préparation alchimique individuelle.')
  requireThat(output?.legal_status==='licite' && !output.work && (categories[discipline] as readonly string[]).includes(output.category) &&
    !itemByModel(model) && !forbiddenOrdinaryModel(model) && !/nacre|érébium|larmes des anciens|lame sacrée|armure chevaleresque/i.test(output.name) && (ritual||!/calice de l[’']abîme/i.test(output.name)),'résultat','Choisissez un résultat ordinaire autorisé. Les rites relèvent du chapitre.')
  const facility=f.installation||null
  requireThat(!facility||['atelier','laboratoire','salon'].includes(facility),'atelier','Type d’établissement inconnu.')
  const materials:{id:string;v:number;units:number}[]=[]
  for(let i=1;i<=4;i++) if(f['matiere'+i]){
    const [item,raw]=f['matiere'+i].split('/'),v=number(raw)
    requireThat(!materials.some(m=>m.id===item && m.v===v),'matière','Regroupez chaque matière sur une ligne.')
    await explorationComponent(db,uuid(item),v)
    materials.push({id:item,v,units:number(f['quantite'+i],100)})
  }
  requireThat(materials.length,'matière','Le modèle demande au moins un composant fictif.')
  await db.query('INSERT INTO craft_recipes VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,edition,field(f,'nom',140),discipline,f.portee==='publique',model,v,facility,a.id])
  if(ritual)await db.query('INSERT INTO chapter_cup_recipes VALUES($1,$2)',[id,edition])
  for(const m of materials) await db.query('INSERT INTO craft_ingredients VALUES($1,$2,$3,$4,$5)',[id,edition,m.id,m.v,m.units])
  await audit(db,a.id,'atelier.publier',id,String(edition))
}
export async function workshopAction(db:Db,a:Actor,f:Fields) {
  requireThat(await economyTest(db),'campagne','Cette activité relève du pilote.')
  if(['publier','spécialiser','enseigner'].includes(f.operation))return content(db,a,f)
  const p=await patron(db,a)
  requireThat(p,'personnage','Un personnage actif est requis.')
  const jobId=uuid(f.id),id=uuid(f.recette),edition=number(f.edition)
  const job=await one(db,'SELECT * FROM craft_orders WHERE id=$1',[jobId])
  requireThat(!job || job.person===p.id && job.recipe===id && job.edition===edition,'référence','Référence de fabrication indisponible.')
  const known=await one(db,'SELECT 1 FROM craft_knowledge WHERE person=$1 AND recipe=$2 AND edition=$3',[p.id,id,edition])
  const recipe=await one<Recipe>(db,'SELECT * FROM craft_recipes WHERE id=$1 AND edition=$2 AND (public OR $3 OR $4)',[id,edition,!!known,!!job])
  requireThat(recipe,'recette','Cette recette est indisponible.')
  if(f.operation==='annuler'){
    requireThat(job && job.state!=='achevé','commande','Ce travail ne peut plus être annulé.')
    if(job.state==='préparé') await finishWork(db,job.id,p.id,job.cycle,recipe,false)
    return
  }
  if(job && (f.operation==='préparer'||f.operation==='achever'&&job.state==='achevé')) return
  const {cycle}=await requireIndividualModule(db,'ateliers',Number(f.cycle))
  const terms=await productionTerms(db,recipe)
  if(terms)requireThat(comptoirProductionEnabled()&&await auraEnabled(db),'comptoir-production','La production V6.0 est fermée.')
  if(f.operation==='apprendre') {
    requireThat(!terms,'comptoir-savoir','Choisissez votre initiation dans les Comptoirs ou obtenez une transmission du savoir.')
    requireThat(recipe.public,'recette','Une transmission nominative est requise.')
    await db.query("INSERT INTO craft_knowledge VALUES($1,$2,$3,'Traité publié',NULL) ON CONFLICT DO NOTHING",[p.id,id,edition]);return
  }
  requireThat(known,'recette','Apprenez d’abord cette édition du plan.')
  await eligible(db,p,recipe)
  if(!await auraEnabled(db))await requireIndividualModule(db,'pa',cycle)
  await requireIndividualModule(db,'possessions',cycle)
  const building=job?.facility??(f.installation?uuid(f.installation):null)
  if(recipe.facility) requireThat((await facilities(db,p)).some(s=>s.id===building && s.kind===recipe.facility),'atelier','Votre présence et un droit d’accès à cet établissement actif sont requis.')
  else requireThat(!building,'atelier','Cette fabrication ne demande pas d’établissement.')
  if(f.operation==='achever'){
    requireThat(job?.state==='préparé' && job.cycle===cycle,'commande','Ce travail n’est pas en cours.')
    await finishWork(db,job.id,p.id,cycle,recipe,true);return
  }
  requireThat(f.operation==='préparer','commande','Action de fabrication inconnue.')
  if(terms)await reserveAura(db,a,p.id,terms.aura_cost,'comptoir-fabrication',productionReservation(jobId))
  else await reserveSlot(db,cycle,[p.id],activity(recipe),jobId,'atelier-ordinaire')
  await db.query("INSERT INTO craft_orders(id,cycle,person,recipe,edition,facility,state) VALUES($1,$2,$3,$4,$5,$6,'préparé')",[jobId,cycle,p.id,id,edition,building])
  for(const m of await rows(db,'SELECT * FROM craft_ingredients WHERE recipe=$1 AND edition=$2 ORDER BY model,model_version',[id,edition])){
    let needed=m.units
    const lots=await rows(db,`SELECT p.id,p.quantity-coalesce((SELECT sum(r.quantity) FROM possession_reservations r WHERE r.item=p.id AND r.state='active'),0)::int AS free
      FROM possessions p WHERE p.owner=$1 AND p.model=$2 AND p.model_version=$3 AND p.status='active' AND p.identified ORDER BY p.created_at,p.id`,[p.id,m.model,m.model_version])
    for(const lot of lots) {
      const quantity=Math.min(needed,lot.free)
      if(quantity<=0)continue
      await reservePossession(db,{ref:jobId,item:lot.id,owner:p.id,quantity})
      await db.query('INSERT INTO craft_inputs VALUES($1,$2,$3)',[jobId,lot.id,quantity])
      needed-=quantity
      if(!needed)break
    }
    requireThat(!needed,'stock','Les composants libres ne couvrent pas la recette.')
  }
}
async function finishWork(db:Db,id:string,person:string,cycle:number,r:Recipe,complete:boolean){
  const terms=await productionTerms(db,r)
  if(terms&&complete){
    requireThat(comptoirProductionEnabled()&&await auraEnabled(db),'comptoir-production','La production V6.0 est fermée.')
    const owner=await one(db,"SELECT account FROM people WHERE id=$1 AND state='actif'",[person])
    requireThat(owner?.account,'comptoir-metier','Le fabricant doit être actif.')
    const hold=await one(db,"SELECT amount,state,person FROM aura_reservations WHERE reference=$1",[productionReservation(id)])
    requireThat(hold?.state==='reserved'&&hold.person===person&&hold.amount===terms.aura_cost,'comptoir-aura','Réservation d’Aura indisponible.')
    await resolveAura(db,{id:owner.account,elevated:false},person,productionReservation(id),'committed')
  }
  if(terms&&!complete)await db.query("UPDATE aura_reservations SET state='released',resolved_at=statement_timestamp() WHERE reference=$1 AND person=$2 AND state='reserved'",[productionReservation(id),person])
  for(const m of await rows(db,'SELECT * FROM craft_inputs WHERE job=$1 ORDER BY item',[id])) {
    const hold={ref:id,item:m.item,owner:person,quantity:m.units}
    if(complete) await consumeWorkshopInput(db,hold)
    else await releasePossession(db,hold)
  }
  if(complete) await makeWorkshopItem(db,{id,model:r.result,version:r.result_version,person,title:r.name,quantity:terms?.output_units??1})
  if(!terms)await finishSlots(db,cycle,activity(r),id,complete)
  await db.query('UPDATE craft_orders SET state=$2,result=$3 WHERE id=$1',[id,complete?'achevé':'annulé',complete?id:null])
}
export async function expireWork(db:Db,cycle:number){
  const jobs=await rows<Recipe & {job:string;person:string}>(db,`SELECT r.*,j.id AS job,j.person FROM craft_orders j JOIN craft_recipes r ON r.id=j.recipe AND r.edition=j.edition
    WHERE j.cycle=$1 AND j.state='préparé' ORDER BY j.id`,[cycle])
  for(const j of jobs) await finishWork(db,j.job,j.person,cycle,j,false)
  return jobs.length
}
export async function workshopDesk(db:Db,a:Actor,staff:boolean){
  requireThat(await economyTest(db),'campagne','Ce registre appartient à l’essai.')
  if(staff) await permit(db,a,'régie')
  const p=await patron(db,a),n=(await latestCycle(db))?.number??0,active=await individualModule(db,'ateliers',n)
  const recipes=p||staff?await rows<Recipe & {known:boolean;materials:string}>(db,`SELECT r.*,
    k.person IS NOT NULL AS known,string_agg(v.name||' × '||i.units,', ' ORDER BY v.name) AS materials
    FROM craft_recipes r JOIN craft_ingredients i ON i.recipe=r.id AND i.edition=r.edition
    JOIN possession_model_versions v ON v.model=i.model AND v.version=i.model_version
    LEFT JOIN craft_knowledge k ON k.person=$1 AND k.recipe=r.id AND k.edition=r.edition
    WHERE $2 OR k.person IS NOT NULL OR r.public GROUP BY r.id,r.edition,k.person ORDER BY r.name,r.edition DESC`,[p?.id??null,staff]):[]
  const jobs=p?await rows(db,'SELECT j.*,r.name FROM craft_orders j JOIN craft_recipes r ON r.id=j.recipe AND r.edition=j.edition WHERE person=$1 ORDER BY cycle DESC,j.id',[p.id]):[]
  const eligibleRecipes=await Promise.all(recipes.map(async recipe=>({...recipe,terms:await productionTerms(db,recipe),eligible:Boolean(p&&await workshopEligible(db,p,recipe))})))
  return {p,n,active,recipes:eligibleRecipes,jobs,places:p?await facilities(db,p):[],registrar:await allowed(db,a,'régie')}
}
