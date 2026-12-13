import {audit,notify,one,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,economyTest,personalAccount} from './economy-ledger'
import {requireIndividualModule} from './individual-modules'
import {profile} from './professional'
import {listPossessions,reservePossession,releasePossession,transferablePossession,transferCompanyPossession} from './possessions'
import {businessPerson,businessOnce,businessMove,businessUuid as uuid,businessNumber as number,activeCounterparty,businessOpen} from './comptoirs-business'
import {companyWallet} from './comptoirs-business-rules'
import {forbiddenOrdinaryModel,itemByModel} from './comptoirs-rules'
const manager=(role:string,side:'achats'|'ventes')=>['directeur',side].includes(role)
export async function activeCompany(db:Db,id:string){
 const c=await one(db,"SELECT * FROM comptoir_companies WHERE id=$1 AND state='active' FOR UPDATE",[id])
 requireThat(c,'collectif-compagnie','Cette compagnie n’est pas active.')
 return c
}
const member=(db:Db,company:string,p:string)=>one(db,'SELECT * FROM comptoir_company_members WHERE company=$1 AND person=$2',[company,p])
async function mayManage(db:Db,company:string,p:string,side:'achats'|'ventes'){
 const m=await member(db,company,p)
 requireThat(m&&manager(m.role,side),'collectif-mandat','Un mandat de direction ou de '+side+' est requis.')
 return m
}
export async function wholeLot(db:Db,p:string,item:string){
 const h=await transferablePossession(db,p,item)
 requireThat(h.available===h.quantity&&h.identified&&h.legalStatus==='licite'&&h.model&&!forbiddenOrdinaryModel(h.model)&&itemByModel(h.model)?.number!==50,'collectif-lot','Choisissez un lot entier, libre et licite ; les biens exceptionnels ne sont pas admis.')
 requireThat(!await one(db,"SELECT 1 FROM nexus_gear WHERE possession=$1 AND kind='bouclier'",[item]),'collectif-lot','Un champ nobiliaire est exclu du patrimoine commercial.')
 return h
}
async function assetEvent(db:Db,a:Actor,id:string,asset:string,kind:string,price:number|null){
 await db.query('INSERT INTO comptoir_company_asset_events(id,asset,actor,kind,price) VALUES($1,$2,$3,$4,$5)',[id,asset,a.id,kind,price])
}
export async function establishAsset(db:Db,a:Actor,asset:string,company:string,item:string,custodian:string,units:number,price:number,event:string){
 // Revoke personal QR consent and unequip before the guard begins protecting the collective lot.
 await db.query('UPDATE possessions SET ownership_revision=ownership_revision+1 WHERE id=$1',[item])
 await db.query('UPDATE nexus_vitals SET armour=NULL,revision=revision+1 WHERE armour=$1',[item])
 await db.query('INSERT INTO comptoir_company_assets(id,company,item,custodian,units,acquisition_price) VALUES($1,$2,$3,$4,$5,$6)',[asset,company,item,custodian,units,price])
 await assetEvent(db,a,event,asset,price?'achat':'apport',price)
}
async function closeAcquisition(db:Db,x:{id:string;item:string;seller:string;units:number},state:string){
 await releasePossession(db,{ref:x.id,item:x.item,owner:x.seller,quantity:x.units})
 await db.query('UPDATE comptoir_company_acquisitions SET state=$2 WHERE id=$1',[x.id,state])
}
export async function expireCollective(db:Db){
 if(!await economyTest(db)||!(await one(db,"SELECT to_regclass('comptoir_company_assets') AS relation"))?.relation)return 0
 let count=0
 for(const x of await rows<{id:string;item:string;seller:string;units:number}>(db,"SELECT a.id,a.item,a.seller,a.units FROM comptoir_company_acquisitions a JOIN comptoir_companies c ON c.id=a.company WHERE a.state='offered' AND (a.expires_at<=clock_timestamp() OR c.state<>'active' OR NOT EXISTS(SELECT 1 FROM pro_players WHERE id=a.seller)) ORDER BY a.id FOR UPDATE OF a")){
  await closeAcquisition(db,x,'expired');count++
 }
 await db.query("UPDATE comptoir_share_offers o SET state='expired' FROM comptoir_companies c WHERE o.company=c.id AND o.state='offered' AND (o.expires_at<=clock_timestamp() OR c.state<>'active' OR c.revision<>o.company_revision OR NOT EXISTS(SELECT 1 FROM pro_players p WHERE p.id=o.seller) OR NOT EXISTS(SELECT 1 FROM pro_players p WHERE p.id=o.buyer))")
 await db.query("UPDATE comptoir_company_votes SET state='cancelled' WHERE state='open' AND expires_at<=clock_timestamp()")
 return count
}
export async function assertLiquidatable(db:Db,company:string,vote?:string){
 await (await import('./comptoirs-financement')).assertNoCompanyEngagements(db,company)
 requireThat(!await one(db,"SELECT 1 FROM comptoir_company_assets WHERE company=$1 AND state IN ('held','listed')",[company])&&!await one(db,"SELECT 1 FROM comptoir_company_acquisitions WHERE company=$1 AND state='offered'",[company])&&!await one(db,"SELECT 1 FROM comptoir_share_offers WHERE company=$1 AND state='offered' AND expires_at>clock_timestamp()",[company])&&!await one(db,"SELECT 1 FROM comptoir_company_votes WHERE company=$1 AND state='open' AND expires_at>clock_timestamp() AND ($2::uuid IS NULL OR id<>$2)",[company,vote??null]),'collectif-liquidation','Vendez les biens, clôturez les offres et les autres scrutins avant la dissolution.')
}
async function shares(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation,company=uuid(f.compagnie),c=await activeCompany(db,company)
 if(op==='parts-proposer'){
  const m=await member(db,company,p.id)
  requireThat(m,'parts-associe','Vous ne détenez aucune part.')
  const buyer=await activeCounterparty(db,p.id,uuid(f.destinataire)),count=number(f.parts,1,m.shares),price=number(f.prix,0)
  requireThat(!await one(db,"SELECT 1 FROM comptoir_share_offers WHERE company=$1 AND seller=$2 AND state='offered'",[company,p.id]),'parts-offre','Une cession est déjà proposée.')
  requireThat(!await one(db,"SELECT 1 FROM comptoir_company_votes WHERE company=$1 AND state='open' AND expires_at>clock_timestamp()",[company]),'parts-vote','Attendez la clôture des scrutins.')
  await db.query("INSERT INTO comptoir_share_offers(id,company,seller,buyer,shares,price,company_revision,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '7 days')",[id,company,p.id,buyer.id,count,price,c.revision])
  await notify(db,buyer.account,'Une cession de parts vous est proposée.');return
 }
 const offer=uuid(f.offre),r=await one(db,"SELECT * FROM comptoir_share_offers WHERE id=$1 AND company=$2 AND state='offered' AND expires_at>clock_timestamp() FOR UPDATE",[offer,company])
 requireThat(r,'parts-offre','Cession indisponible.')
 if(op==='parts-refuser'||op==='parts-annuler'){
  requireThat(op==='parts-refuser'?r.buyer===p.id:r.seller===p.id,'parts-acces','Cession privée.')
  await db.query('UPDATE comptoir_share_offers SET state=$2 WHERE id=$1',[offer,op==='parts-refuser'?'refused':'cancelled']);return
 }
 requireThat(op==='parts-accepter'&&r.buyer===p.id&&r.company_revision===c.revision&&f.statuts==='oui','parts-consentement','Acceptez explicitement les statuts et la cession en vigueur.')
 await activeCounterparty(db,p.id,r.seller)
 requireThat(!await one(db,"SELECT 1 FROM comptoir_company_votes WHERE company=$1 AND state='open' AND expires_at>clock_timestamp()",[company]),'parts-vote','Attendez la clôture des scrutins.')
 const seller=await member(db,company,r.seller),buyer=await member(db,company,p.id)
 requireThat(seller&&seller.shares>=r.shares,'parts-solde','Les parts ne sont plus disponibles.')
 const roster=await rows(db,'SELECT person,shares,role FROM comptoir_company_members WHERE company=$1',[company])
 requireThat(roster.length+(buyer?0:1)-(seller.shares===r.shares?1:0)>=2,'parts-minimum','Une compagnie doit conserver au moins deux associés.')
 requireThat(seller.shares!==r.shares||seller.role!=='directeur','parts-mandat','Un directeur sortant doit d’abord transmettre son mandat par vote.')
 if(r.price)await businessMove(db,a,id,'Cession consentie de parts',[{asset:'C',units:r.price,from:personalAccount(p.id),to:personalAccount(r.seller)}],{company,offer,shares:r.shares})
 if(seller.shares===r.shares)await db.query('DELETE FROM comptoir_company_members WHERE company=$1 AND person=$2',[company,r.seller])
 else await db.query('UPDATE comptoir_company_members SET shares=shares-$3 WHERE company=$1 AND person=$2',[company,r.seller,r.shares])
 await db.query("INSERT INTO comptoir_company_members(company,person,shares,capital,role,consent) VALUES($1,$2,$3,0,'associé',true) ON CONFLICT(company,person) DO UPDATE SET shares=comptoir_company_members.shares+excluded.shares",[company,p.id,r.shares])
 await db.query("UPDATE comptoir_share_offers SET state='accepted' WHERE id=$1",[offer])
 await db.query('UPDATE comptoir_companies SET revision=revision+1 WHERE id=$1',[company])
 await db.query("UPDATE comptoir_share_offers SET state='cancelled' WHERE company=$1 AND state='offered'",[company])
 await audit(db,a.id,'compagnie-cession',offer,String(r.shares)+' parts')
}
export async function collectiveAction(db:Db,a:Actor,f:Fields){
 const p=await businessPerson(db,a),op=f.operation
 await expireCollective(db)
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','collectif-confirmation','Confirmez cette opération.')
  if(op.startsWith('parts-'))return shares(db,a,p,f,id)
  await requireIndividualModule(db,'possessions')
  const company=uuid(f.compagnie);await activeCompany(db,company)
  if(op==='collectif-apport'||op==='collectif-proposer'){
   const item=uuid(f.objet),h=await wholeLot(db,p.id,item)
   if(op==='collectif-apport'){
    requireThat(await member(db,company,p.id),'collectif-associe','Seul un associé peut faire un apport sans contrepartie.')
    await reservePossession(db,{ref:id,item,owner:p.id,quantity:h.quantity})
    await establishAsset(db,a,id,company,item,p.id,h.quantity,0,id);return
   }
   const price=number(f.prix)
   requireThat(await one(db,"SELECT 1 FROM comptoir_company_members m JOIN pro_players p ON p.id=m.person WHERE m.company=$1 AND m.role IN ('directeur','achats') AND m.person<>$2",[company,p.id]),'collectif-mandat','Aucun autre mandataire ne peut accepter cet achat.')
   await reservePossession(db,{ref:id,item,owner:p.id,quantity:h.quantity})
   await db.query("INSERT INTO comptoir_company_acquisitions(id,company,seller,item,units,price,expires_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()+interval '7 days')",[id,company,p.id,item,h.quantity,price]);return
  }
  if(op==='collectif-accepter'||op==='collectif-annuler'){
   const offer=uuid(f.offre),r=await one(db,"SELECT * FROM comptoir_company_acquisitions WHERE id=$1 AND company=$2 AND state='offered' AND expires_at>clock_timestamp() FOR UPDATE",[offer,company])
   requireThat(r,'collectif-offre','Offre indisponible.')
   if(op==='collectif-annuler'){
    if(r.seller!==p.id)await mayManage(db,company,p.id,'achats')
    await closeAcquisition(db,{id:r.id,item:r.item,seller:r.seller,units:r.units},'cancelled');return
   }
   await mayManage(db,company,p.id,'achats')
   requireThat(r.seller!==p.id,'collectif-conflit','Vous ne pouvez pas accepter votre propre offre.')
   await activeCounterparty(db,p.id,r.seller)
   requireThat(number(f.prix)===r.price,'collectif-prix','Confirmez le prix du lot.')
   await businessMove(db,a,id,'Achat au nom de la compagnie',[{asset:'C',units:r.price,from:companyWallet(company),to:personalAccount(r.seller)}],{company,offer})
   await establishAsset(db,a,r.id,company,r.item,r.seller,r.units,r.price,id)
   await db.query("UPDATE comptoir_company_acquisitions SET state='accepted' WHERE id=$1",[offer]);return
  }
  const asset=uuid(f.bien),r=await one(db,"SELECT * FROM comptoir_company_assets WHERE id=$1 AND company=$2 AND state IN ('held','listed') FOR UPDATE",[asset,company])
  requireThat(r&&r.revision===number(f.revision,1,2147483647),'collectif-version','Rechargez le lot collectif.')
  if(op==='collectif-vendre'||op==='collectif-retirer'){
   await mayManage(db,company,p.id,'ventes')
   const selling=op==='collectif-vendre'
   requireThat(selling||r.state==='listed','collectif-offre','Le lot n’est pas en vente.')
   const price=selling?number(f.prix):null
   await db.query("UPDATE comptoir_company_assets SET state=$2,price=$3,listed_by=$4,revision=revision+1 WHERE id=$1",[asset,selling?'listed':'held',price,selling?p.id:null])
   await assetEvent(db,a,id,asset,selling?'mise-en-vente':'retrait',price);return
  }
  requireThat(op==='collectif-acheter'&&r.state==='listed'&&r.listed_by!==p.id&&r.custodian!==p.id&&number(f.prix)===r.price,'collectif-offre','Offre indisponible ou achat de votre propre lot interdit.')
  requireThat(!await member(db,company,p.id),'collectif-conflit','Les achats par les associés ne sont pas ouverts dans cette première version.')
  await activeCounterparty(db,p.id,r.listed_by)
  await mayManage(db,company,r.listed_by,'ventes')
  await businessMove(db,a,id,'Vente du patrimoine collectif',[{asset:'C',units:r.price,from:personalAccount(p.id),to:companyWallet(company)}],{company,asset})
  await db.query("UPDATE comptoir_company_assets SET state='sold',buyer=$2,sold_at=clock_timestamp(),revision=revision+1 WHERE id=$1",[asset,p.id])
  await transferCompanyPossession(db,{asset,recipient:p.id,price:r.price})
  await assetEvent(db,a,id,asset,'vente',r.price)
 })
}
export async function collectiveDesk(db:Db,a:Actor){
 requireThat(await businessOpen(db),'collectif-ferme','Le registre collectif est en recette.')
 const p=await businessPerson(db,a)
 const [companies,assets,acquisitions,offers,goods,contacts]=await Promise.all([
  rows(db,"SELECT c.id,c.name,c.statutes,c.revision,m.role,m.shares FROM comptoir_companies c LEFT JOIN comptoir_company_members m ON m.company=c.id AND m.person=$1 WHERE c.state='active' ORDER BY c.name",[p.id]),
  rows(db,`SELECT a.*,c.name company_name,v.name item_name FROM comptoir_company_assets a JOIN comptoir_companies c ON c.id=a.company JOIN possessions i ON i.id=a.item JOIN possession_model_versions v ON (v.model,v.version)=(i.model,i.model_version)
   WHERE EXISTS(SELECT 1 FROM comptoir_company_members m WHERE m.company=a.company AND m.person=$1) OR (a.state='listed' AND c.state='active' AND EXISTS(SELECT 1 FROM pro_players q JOIN comptoir_company_members m ON m.person=q.id WHERE q.id=a.listed_by AND m.company=a.company AND m.role IN ('directeur','ventes') AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$2 AND b.contact=q.account) OR (b.contact=$2 AND b.owner=q.account)))) ORDER BY a.acquired_at DESC`,[p.id,a.id]),
  rows(db,`SELECT a.*,c.name company_name,v.name item_name,p.sheet->>'nom' seller_name FROM comptoir_company_acquisitions a JOIN comptoir_companies c ON c.id=a.company JOIN people p ON p.id=a.seller JOIN possessions i ON i.id=a.item JOIN possession_model_versions v ON (v.model,v.version)=(i.model,i.model_version)
  WHERE a.seller=$1 OR EXISTS(SELECT 1 FROM comptoir_company_members m WHERE m.company=a.company AND m.person=$1) ORDER BY a.created_at DESC`,[p.id]),
  rows(db,"SELECT o.*,c.name company_name,c.statutes,p.sheet->>'nom' seller_name,q.sheet->>'nom' buyer_name FROM comptoir_share_offers o JOIN comptoir_companies c ON c.id=o.company JOIN people p ON p.id=o.seller JOIN people q ON q.id=o.buyer WHERE o.seller=$1 OR o.buyer=$1 ORDER BY o.created_at DESC",[p.id]),
  listPossessions(db,p.id),
  rows<{id:string;name:string}>(db,"SELECT id,name FROM pro_players pr WHERE id<>$1 AND (published OR house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=pr.account) OR (b.contact=$3 AND b.owner=pr.account)) ORDER BY name",[p.id,p.house,a.id])
 ])
 return {p,companies,assets,acquisitions,offers,goods:goods.filter(h=>h.canTransfer&&h.available===h.quantity&&h.legalStatus==='licite'&&h.model&&!forbiddenOrdinaryModel(h.model)&&itemByModel(h.model)?.number!==50),contacts}
}
