import {buyDose} from './officine'
import {assignAddress,commercialMap,requireImperialPurchase} from './shop-location'
import {randomUUID} from 'node:crypto'
import {parseComptoirCart} from './comptoirs-cart-rules'
import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,economyTest,personalAccount,post} from './economy-ledger'
import {auraEnabled,ownAura} from './aura'
import {accountLegalStatus} from './legal-access'
import {requireIndividualModule,individualModule} from './individual-modules'
import {consumeComptoirPreparation,listPossessions,mintComptoirPurchase} from './possessions'
import {settleNexus,vital} from './nexus'
import {nexusEnabled} from './nexus-rules'
import {comptoirCatalogue,comptoirRecipes,comptoirEnabled,comptoirProductionEnabled,itemByNumber,itemByModel,modelId,recipeId,totalPrice,restoredHealth,comptoirIllustration,foundingStock,eligibleFoundingStock,storefrontOffers,type ShopStock} from './comptoirs-rules'
import {visitor} from './professional'
const uuidPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const uuid=(x:string)=>{requireThat(uuidPattern.test(x||''),'comptoir-ref','Référence invalide.');return x.toLowerCase()}
const whole=(x:string,min:number,max:number)=>{const n=Number(x);requireThat(/^\d+$/.test(x||'')&&Number.isSafeInteger(n)&&n>=min&&n<=max,'comptoir-montant','Quantité ou montant invalide.');return n}
export async function comptoirAvailable(db:Db){return comptoirEnabled()&&await economyTest(db)}
async function requireOpen(db:Db){requireThat(await comptoirAvailable(db),'comptoir-ferme','Les Comptoirs V6.0 ne sont pas ouverts.')}
async function participant(db:Db,a:Actor){
 const p=await visitor(db,a)
 requireThat(await accountLegalStatus(db,a.id)==='admis','comptoir-personnage','Ce compte n’est pas admissible au jeu.')
 requireThat(!await one(db,"SELECT 1 FROM aura_wallets WHERE person=$1 AND closed_at IS NOT NULL",[p.id]),'comptoir-personnage','Ce Nexus est clos.')
 requireThat(!await one(db,"SELECT 1 FROM nexus_vitals WHERE person=$1 AND hp=0",[p.id])&&!await one(db,"SELECT 1 FROM nexus_stases WHERE person=$1 AND state IN ('active','expired')",[p.id]),'comptoir-personnage','Votre personnage est hors combat.')
 return p
}
async function install(db:Db,a:Actor){
 await permit(db,a,'régie')
 // Never silently duplicate an existing manually-created model.
 for(const c of comptoirCatalogue){
  const id=modelId(c.number)
  const registered=await one(db,'SELECT * FROM comptoir_v60_refs WHERE number=$1',[c.number])
  if(registered){requireThat(registered.model===id,'comptoir-import','Référence déjà associée à un autre modèle.');continue}
  requireThat(!await one(db,"SELECT 1 FROM possession_model_versions WHERE lower(name)=lower($1) AND model<>$2 LIMIT 1",[c.name,id]),'comptoir-import','Modèle homonyme à rapprocher dans le registre : '+c.name)
  requireThat(!await one(db,'SELECT 1 FROM possession_models WHERE id=$1',[id]),'comptoir-import','Identifiant de modèle déjà utilisé : '+c.name)
  await db.query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)',[id,a.id])
  await db.query(`INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,legal_status,transferable,effects,illustration,published_at)
    VALUES($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,statement_timestamp())`,
    [id,c.name,c.category,c.effect+(c.provenance?' Provenance proposée : '+c.provenance+'.':''),c.rarity,c.stackable,c.deferred?'restreint':'licite',!c.deferred,c.effect,comptoirIllustration(c.number)])
  await db.query('INSERT INTO comptoir_v60_refs(number,model,version,price) VALUES($1,$2,1,$3)',[c.number,id,c.price])
 }
 for(const r of comptoirRecipes){
  const id=recipeId(r.output),c=itemByNumber(r.output)!
  if(await one(db,'SELECT 1 FROM comptoir_v60_terms WHERE recipe=$1 AND edition=1',[id]))continue
  requireThat(!await one(db,'SELECT 1 FROM craft_recipes WHERE id=$1',[id]),'comptoir-import','Identifiant de recette déjà utilisé.')
  await db.query(`INSERT INTO craft_recipes(id,edition,name,discipline,public,result,result_version,facility,author)
    VALUES($1,1,$2,$3,true,$4,1,NULL,$5)`,[id,c.name,r.discipline,modelId(r.output),a.id])
  for(const i of r.ingredients)await db.query('INSERT INTO craft_ingredients(recipe,edition,model,model_version,units) VALUES($1,1,$2,1,$3)',[id,modelId(i.number),i.units])
  await db.query('INSERT INTO comptoir_v60_terms(recipe,edition,aura_cost,output_units,starter) VALUES($1,1,$2,$3,$4)',[id,r.aura,r.quantity,r.starter])
 }
 await db.query("INSERT INTO comptoir_v60_rings(slot,channel) VALUES(1,'vente exceptionnelle'),(2,'succession'),(3,'découverte') ON CONFLICT(slot) DO NOTHING")
 await audit(db,a.id,'comptoir-import','v60','Référentiel fondateur ; aucun stock distribué.')
}
async function setStock(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 const number=whole(f.numero,1,50),id=uuid(f.reference),rev=whole(f.revision,1,2147483647),stock=whole(f.stock,0,1000000),price=whole(f.prix,1,1000000),reason=field(f,'motif',1000)
 const c=itemByNumber(number)!
 requireThat(!c.deferred&&!c.exceptional&&['oui','non'].includes(f.vente)&&reason.length>=3,'comptoir-stock','Référence exceptionnelle, différée ou paramètres invalides.')
 const selling=f.vente==='oui'
 const prior=await one(db,'SELECT * FROM comptoir_v60_stock_events WHERE id=$1',[id])
 if(prior){requireThat(prior.actor===a.id&&prior.reference===number&&prior.new_stock===stock&&prior.price===price&&prior.selling===selling&&prior.revision===rev&&prior.reason===reason,'comptoir-ref','Cette opération a déjà été utilisée.');return}
 const row=await one(db,'SELECT * FROM comptoir_v60_refs WHERE number=$1 FOR UPDATE',[number])
 requireThat(row&&row.revision===rev,'comptoir-version','Le stock ou le tarif a changé. Rechargez la page.')
 await db.query('UPDATE comptoir_v60_refs SET stock=$2,price=$3,selling=$4,revision=revision+1 WHERE number=$1',[number,stock,price,selling])
 await db.query('INSERT INTO comptoir_v60_stock_events(id,reference,actor,previous_stock,new_stock,price,selling,revision,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,number,a.id,row.stock,stock,price,selling,rev,reason])
 await audit(db,a.id,'comptoir-stock',String(number),reason)
}
// Explicit, auditable first supply only. Never refill a previously managed or purchased line.
async function stockFoundingShops(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 requireThat(f.confirmation==='oui','comptoir-confirmation','Confirmez l’approvisionnement fondateur.')
 const stock=await rows(db,'SELECT number,stock,price,selling,revision FROM comptoir_v60_refs ORDER BY number FOR UPDATE')
 requireThat(stock.length===comptoirCatalogue.length,'comptoir-stock','Importez d’abord les références fondatrices.')
 let supplied=0,units=0
 for(const c of foundingStock){
  const row=stock.find(r=>r.number===c.number)
  if(!row||!eligibleFoundingStock({revision:row.revision,stock:row.stock,selling:row.selling,price:row.price},c.price))continue
  await setStock(db,a,{numero:String(c.number),reference:randomUUID(),revision:String(row.revision),stock:String(c.suggestedStock),prix:String(c.price),vente:'oui',motif:'Approvisionnement fondateur des boutiques impériales – campagne de test V6.0'})
  supplied++;units+=c.suggestedStock
 }
 await audit(db,a.id,'comptoir-stock-fondateur','v60',supplied+' référence(s) · '+units+' unité(s) ; lignes déjà gérées préservées.')
}
async function purchase(db:Db,a:Actor,f:Fields){
 const p=await participant(db,a),id=uuid(f.reference),number=whole(f.numero,1,50),revision=whole(f.revision,1,2147483647),version=whole(f.version,1,2147483647),quantity=whole(f.quantite,1,1000),price=whole(f.prix,1,1000000)
 requireThat(f.confirmation==='oui','comptoir-confirmation','Confirmez l’achat et son prix total.')
 const prior=await one(db,'SELECT * FROM comptoir_v60_receipts WHERE id=$1',[id])
 if(prior){requireThat(prior.account===a.id&&prior.buyer===p.id&&prior.reference===number&&prior.revision===revision&&prior.version===version&&prior.quantity===quantity&&prior.unit_price===price,'comptoir-ref','Cette référence désigne un autre achat.');return}
 const {cycle}=await requireIndividualModule(db,'possessions')
 await requireImperialPurchase(db,p.id,[number])
 const c=itemByNumber(number)!
 requireThat(!c.deferred&&!c.exceptional,'comptoir-objet','Ce bien ne peut pas être acheté librement.')
 const stock=await one(db,'SELECT * FROM comptoir_v60_refs WHERE number=$1 FOR UPDATE',[number])
 requireThat(stock&&stock.selling&&stock.revision===revision&&stock.version===version&&stock.price===price&&stock.stock>=quantity,'comptoir-version','Offre modifiée, fermée ou épuisée. Confirmez à nouveau après rechargement.')
 const total=price*quantity
 requireThat(total<=1000000&&totalPrice(price,quantity)===total,'comptoir-montant','Le montant est trop élevé.')
 const wallet=personalAccount(p.id)
 requireThat(await available(db,wallet,'C')>=total,'comptoir-solde','Crédits disponibles insuffisants.')
 await post(db,{id:'comptoir-v60/achat/'+id,cycle,kind:'comptoir-v60-achat',actor:a.id,label:'Achat au Comptoir impérial',detail:{buyer:p.id,number,quantity,price,total}},[{asset:'C',units:total,from:wallet,to:'imperium:comptoirs'}])
 const items:string[]=[]
 const count=c.stackable?1:quantity
 for(let n=0;n<count;n++){
  const item=randomUUID()
  await mintComptoirPurchase(db,{id:item,model:stock.model,version:stock.version,person:p.id,quantity:c.stackable?quantity:1,purchase:id})
  items.push(item)
 }
 await db.query('UPDATE comptoir_v60_refs SET stock=stock-$2,revision=revision+1 WHERE number=$1',[number,quantity])
 await db.query('INSERT INTO comptoir_v60_receipts(id,buyer,account,reference,version,unit_price,quantity,revision,items) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,p.id,a.id,number,version,price,quantity,revision,items])
 await notify(db,a.id,'Achat enregistré : '+quantity+' × '+c.name+' pour '+total+' C. Retrouvez votre acquisition dans vos possessions.')
 await audit(db,a.id,'comptoir-achat',id,String(total)+' C')
}
// A basket is one ledger movement and one database transaction (the action route
// serializes campaign writes). The immutable journal also serves as its replay key.
async function purchaseCart(db:Db,a:Actor,f:Fields){
 const id=uuid(f.reference),person=uuid(f.personnage)
 requireThat(f.confirmation==='oui','comptoir-confirmation','Confirmez l’achat et son prix total.')
 const cart=parseComptoirCart(f.panier)
 requireThat(cart,'comptoir-panier','Panier invalide ou trop important (1 000 unités et 1 000 000 C au maximum).')
 const {lines,total}=cart,operation='comptoir-v60/panier/'+id,kind='comptoir-v60-achat'
 const detail={buyer:person,lines,total}
 const prior=await one(db,'SELECT kind=$2 AND actor=$3 AND detail=$4::jsonb AS same FROM eco_operations WHERE id=$1',[operation,kind,a.id,JSON.stringify(detail)])
 if(prior){requireThat(prior.same,'comptoir-ref','Cette référence appartient à un autre achat.');return}
 await requireOpen(db)
 const p=await participant(db,a)
 requireThat(person===p.id,'comptoir-personnage','Le personnage actif a changé. Rechargez la boutique.')
 const {cycle}=await requireIndividualModule(db,'possessions')
 await requireImperialPurchase(db,p.id,lines.map(l=>l.number))
 const offers=[]
 for(const line of lines){
  const c=itemByNumber(line.number)
  requireThat(c&&!c.deferred&&!c.exceptional,'comptoir-objet','Un article du panier ne peut pas être acheté librement.')
  const stock=await one(db,'SELECT * FROM comptoir_v60_refs WHERE number=$1 FOR UPDATE',[line.number])
  requireThat(stock&&stock.selling&&stock.revision===line.revision&&stock.version===line.version&&stock.price===line.price&&stock.stock>=line.quantity,'comptoir-version','Offre modifiée, fermée ou épuisée : '+c.name+'. Aucun achat effectué. Rechargez et vérifiez le panier.')
  offers.push({line,c,stock})
 }
 const wallet=personalAccount(p.id)
 requireThat(await available(db,wallet,'C')>=total,'comptoir-solde','Crédits disponibles insuffisants pour l’ensemble du panier.')
 await post(db,{id:operation,cycle,kind,actor:a.id,label:'Achat au Comptoir impérial (panier)',detail},[{asset:'C',units:total,from:wallet,to:'imperium:comptoirs'}])
 for(const {line,c,stock} of offers){
  const receipt=randomUUID(),items:string[]=[]
  for(let n=0;n<(c.stackable?1:line.quantity);n++){
   const item=randomUUID()
   await mintComptoirPurchase(db,{id:item,model:stock.model,version:stock.version,person:p.id,quantity:c.stackable?line.quantity:1,purchase:receipt})
   items.push(item)
  }
  await db.query('UPDATE comptoir_v60_refs SET stock=stock-$2,revision=revision+1 WHERE number=$1',[line.number,line.quantity])
  await db.query('INSERT INTO comptoir_v60_receipts(id,buyer,account,reference,version,unit_price,quantity,revision,items) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[receipt,p.id,a.id,line.number,line.version,line.price,line.quantity,line.revision,items])
  await audit(db,a.id,'comptoir-achat',receipt,String(line.price*line.quantity)+' C · panier '+id)
 }
 await notify(db,a.id,'Achat enregistré : '+cart.units+' unité(s), '+total+' C. Retrouvez vos acquisitions dans vos possessions.')
 await audit(db,a.id,'comptoir-panier',id,String(total)+' C · '+lines.length+' référence(s)')
}

async function heal(db:Db,a:Actor,f:Fields){
 requireThat(nexusEnabled()&&await auraEnabled(db),'comptoir-sante','Le module de santé n’est pas actif.')
 const p=await participant(db,a),id=uuid(f.reference),item=uuid(f.objet)
 const prior=await one(db,'SELECT * FROM comptoir_v60_consumptions WHERE id=$1',[id])
 if(prior){requireThat(prior.person===p.id&&prior.item===item,'comptoir-ref','Référence de consommation déjà utilisée.');return}
 requireThat(f.confirmation==='oui','comptoir-confirmation','Confirmez la consommation.')
 await requireIndividualModule(db,'possessions')
 await ownAura(db,a,p.id);await settleNexus(db)
 const v=await vital(db,p.id)
 const i=await one(db,'SELECT model FROM possessions WHERE id=$1 AND owner=$2',[item,p.id])
 const c=i?itemByModel(i.model):undefined
 const after=restoredHealth(Number(v.hp),c?.number??0)
 requireThat(after!==null&&!await one(db,"SELECT 1 FROM nexus_stases WHERE person=$1 AND state IN ('active','expired')",[p.id]),'comptoir-sante','Cette préparation ne peut pas être utilisée à cet état vital.')
 if(c?.number===17&&Number(v.hp)===2)requireThat(f.perte==='oui','comptoir-sante','Confirmez la perte du point de soin excédentaire.')
 await consumeComptoirPreparation(db,id,item,p.id)
 await db.query('UPDATE nexus_vitals SET hp=$2,revision=revision+1 WHERE person=$1',[p.id,after])
 await db.query('INSERT INTO comptoir_v60_consumptions(id,person,item,before_hp,after_hp) VALUES($1,$2,$3,$4,$5)',[id,p.id,item,v.hp,after])
 await audit(db,a.id,'comptoir-soin',item,v.hp+' → '+after+' PV')
}
async function starter(db:Db,a:Actor,f:Fields){
 requireThat(comptoirProductionEnabled()&&await auraEnabled(db),'comptoir-production','La production V6.0 est fermée.')
 const p=await participant(db,a),output=whole(f.numero,1,50),r=comptoirRecipes.find(x=>x.output===output),id=recipeId(output)
 requireThat(r?.starter&&await one(db,'SELECT 1 FROM comptoir_v60_terms WHERE recipe=$1 AND edition=1 AND starter',[id]),'comptoir-savoir','Ce savoir n’est pas une initiation.')
 requireThat(r.discipline==='artisanat'?p.profession==='INGENIEUR_ARTISAN':p.profession==='MEDECIN'&&await one(db,'SELECT 1 FROM craft_apothecaries WHERE person=$1',[p.id]),'comptoir-metier','Votre métier ou spécialisation ne permet pas cette initiation.')
 if(await one(db,'SELECT 1 FROM craft_knowledge WHERE person=$1 AND recipe=$2 AND edition=1',[p.id,id]))return
 const count=Number((await one(db,'SELECT count(*) n FROM comptoir_v60_starters WHERE person=$1',[p.id]))?.n??0)
 requireThat(count<2,'comptoir-savoir','Vos deux savoirs gratuits ont déjà été acquis.')
 await db.query('INSERT INTO comptoir_v60_starters(person,recipe,edition) VALUES($1,$2,1)',[p.id,id])
 await db.query("INSERT INTO craft_knowledge(person,recipe,edition,source) VALUES($1,$2,1,'Initiation V6.0')",[p.id,id])
 await audit(db,a.id,'comptoir-initiation',id)
}
export async function comptoirAction(db:Db,a:Actor,f:Fields){
 if(f.operation==='acheter-panier')return purchaseCart(db,a,f)
 await requireOpen(db)
 switch(f.operation){
 case 'adresse':return assignAddress(db,a,f)
 case 'importer':requireThat(f.confirmation==='oui','comptoir-confirmation','Confirmez l’import des modèles et plans.');return install(db,a)
 case 'stock':return setStock(db,a,f)
 case 'stock-fondateur':return stockFoundingShops(db,a,f)
 case 'acheter-remede':return buyDose(db,a,(await participant(db,a)).id,f)
 case 'acheter':return purchase(db,a,f)
 case 'utiliser':return heal(db,a,f)
 case 'initiation':return starter(db,a,f)
 default:requireThat(false,'comptoir-action','Action commerciale inconnue.')
 }
}
export async function comptoirDesk(db:Db,a:Actor){
 await requireOpen(db)
 const p=await visitor(db,a)
 requireThat(await accountLegalStatus(db,a.id)==='admis','comptoir-personnage','Compte non admissible.')
 const [stock,credits,receipts,items,known,used,apothecary,active,hp]=await Promise.all([
  rows<ShopStock>(db,'SELECT r.*,v.illustration,v.published_at IS NOT NULL AS published FROM comptoir_v60_refs r JOIN possession_model_versions v ON (r.model,r.version)=(v.model,v.version) ORDER BY r.number'),
  available(db,personalAccount(p.id),'C'),
  rows(db,'SELECT * FROM comptoir_v60_receipts WHERE buyer=$1 ORDER BY created_at DESC LIMIT 50',[p.id]),
  listPossessions(db,p.id),
  rows(db,'SELECT recipe FROM craft_knowledge WHERE person=$1 AND edition=1',[p.id]),
  one(db,'SELECT count(*) n FROM comptoir_v60_starters WHERE person=$1',[p.id]),
  one(db,'SELECT 1 FROM craft_apothecaries WHERE person=$1',[p.id]),
  individualModule(db,'possessions'),
  one(db,'SELECT hp FROM nexus_vitals WHERE person=$1',[p.id])
 ])
 const production=comptoirProductionEnabled()&&await auraEnabled(db)
 const geography=await commercialMap(db,p.id)
 return {p,geography,offers:storefrontOffers(stock).filter(o=>geography.canEnter(o.shop.id)),catalogueReady:stock.length===comptoirCatalogue.length,credits,receipts,items,known:known.map(x=>String(x.recipe)),used:Number(used?.n??0),apothecary:!!apothecary,active:!!active,production,hp:Number(hp?.hp??3),health:nexusEnabled()&&await auraEnabled(db)}
}
export async function comptoirOfficeDesk(db:Db,a:Actor){
 await requireOpen(db);await permit(db,a,'régie')
 const [stock,summary,sales,rings,production]=await Promise.all([
  rows(db,'SELECT r.*,v.name,v.illustration FROM comptoir_v60_refs r JOIN possession_model_versions v ON (r.model,r.version)=(v.model,v.version) ORDER BY r.number'),
  one(db,'SELECT count(*) AS transactions,coalesce(sum(unit_price::bigint*quantity),0) AS credits,coalesce(sum(quantity),0) AS units FROM comptoir_v60_receipts'),
  rows(db,'SELECT reference,count(*) AS transactions,sum(quantity) AS units,sum(unit_price::bigint*quantity) AS credits FROM comptoir_v60_receipts GROUP BY reference ORDER BY reference'),
  rows(db,'SELECT slot,channel,item FROM comptoir_v60_rings ORDER BY slot'),
  one(db,"SELECT count(*) n FROM craft_orders o JOIN comptoir_v60_terms t ON t.recipe=o.recipe AND t.edition=o.edition WHERE o.state='achevé'")
 ])
 return {stock,summary,sales,rings,produced:Number(production?.n??0)}
}
