import {nearby} from './shop-location'
import {civilPresence} from './civil-travel'
import {createHash} from 'node:crypto'
import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,economyTest,personalAccount,post,latestCycle,type Move} from './economy-ledger'
import {visitor,profile,mayContact} from './professional'
import {accountLegalStatus} from './legal-access'
import {publicWorlds} from './atlas'
import {assertLiquidatable,expireCollective} from './comptoirs-collective'
import {requireIndividualModule} from './individual-modules'
import {storefrontsEnabled,businessEnabled,companyWallet,distribute,strictMajority,shareTotal} from './comptoirs-business-rules'

export const businessUuid=(v:string|undefined)=>{requireThat(v&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v),'affaires-reference','Référence invalide.');return v.toLowerCase()}
export const businessNumber=(v:string|undefined,min=1,max=1000000)=>{const n=Number(v);requireThat(v&&/^\d+$/.test(v)&&Number.isSafeInteger(n)&&n>=min&&n<=max,'affaires-montant','Montant ou quantité invalide.');return n}
export async function businessOpen(db:Db){return businessEnabled()&&await economyTest(db)}
export async function businessPerson(db:Db,a:Actor){
 requireThat(await businessOpen(db),'affaires-ferme','Les affaires commerciales sont en recette.')
 return eligibleMerchant(db,a)
}
async function eligibleMerchant(db:Db,a:Actor){
 const p=await visitor(db,a)
 requireThat(await accountLegalStatus(db,a.id)==='admis','affaires-compte','Compte non admissible.')
 requireThat(!await one(db,"SELECT 1 FROM aura_wallets WHERE person=$1 AND closed_at IS NOT NULL",[p.id])&&!await one(db,"SELECT 1 FROM nexus_vitals WHERE person=$1 AND hp=0",[p.id]),'affaires-personnage','Personnage indisponible.')
 return p
}
export async function activeCounterparty(db:Db,p:string,q:string){
 const other=await profile(db,q)
 requireThat(other&&p!==q&&await mayContact(db,p,q)&&await accountLegalStatus(db,other.account)==='admis'&&!await one(db,"SELECT 1 FROM nexus_vitals WHERE person=$1 AND hp=0",[q]),'affaires-contact','Ce personnage ne peut pas participer.')
 return other
}
export async function businessMove(db:Db,a:Actor,id:string,label:string,moves:Move[],detail:Record<string,unknown>={}){
 const outgoing=new Map<string,number>()
 for(const m of moves){requireThat(m.asset==='C'&&Number.isSafeInteger(m.units)&&m.units>=0&&m.units<=1000000,'affaires-montant','Mouvement de crédits invalide.');outgoing.set(m.from,(outgoing.get(m.from)||0)+m.units)}
 for(const [owner,units] of outgoing)requireThat(await available(db,owner,'C')>=units,'affaires-solde','Crédits disponibles insuffisants.')
 await post(db,{id:'comptoir-affaires/'+id,cycle:null,kind:'comptoir-affaires',label,actor:a.id,detail},moves)
}
export async function businessOnce(db:Db,a:Actor,f:Fields,run:(id:string)=>Promise<void>){
 const id=businessUuid(f.reference),fingerprint=createHash('sha256').update(JSON.stringify(Object.entries(f).filter(([k])=>k!=='retour').sort(([x],[y])=>x.localeCompare(y)))).digest('hex')
 const prior=await one(db,'SELECT actor,fingerprint FROM comptoir_business_receipts WHERE id=$1',[id])
 requireThat(!prior||prior.actor===a.id&&prior.fingerprint===fingerprint,'affaires-reference','Référence déjà utilisée.')
 if(prior)return
 await run(id)
 await db.query('INSERT INTO comptoir_business_receipts(id,actor,fingerprint) VALUES($1,$2,$3)',[id,a.id,fingerprint])
}
const member=(db:Db,company:string,p:string)=>one(db,'SELECT * FROM comptoir_company_members WHERE company=$1 AND person=$2',[company,p])
const members=(db:Db,company:string)=>rows<{person:string;shares:number;capital:number;role:string;consent:boolean;name:string}>(db,"SELECT m.*,coalesce(p.sheet->>'nom','Personnage') name FROM comptoir_company_members m JOIN people p ON p.id=m.person WHERE company=$1 ORDER BY m.person",[company])
export async function businessAction(db:Db,a:Actor,f:Fields){
 const op=f.operation
 const shopOnly=['enseigne-creer','enseigne-modifier','enseigne-offre','enseigne-retirer'].includes(op)
 if(shopOnly) requireThat(storefrontsEnabled()&&await economyTest(db),'affaires-ferme','Les enseignes sont fermées.')
 const p=shopOnly?await eligibleMerchant(db,a):await businessPerson(db,a)
 if(!shopOnly){
  await expireCollective(db)
  await (await import('./comptoirs-financement')).expireCompanyFinance(db)
 }
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','affaires-confirmation','Confirmez cette opération commerciale.')
  if(op==='enseigne-creer'||op==='enseigne-modifier'){
   requireThat(p.profession==='NEGOCIANT','affaires-metier','Seul un négociant peut gérer une enseigne.')
   const name=field(f,'nom',100),description=field(f,'description',1800,false),motto=field(f,'devise',150,false),world=f.monde?.trim()||null
   const specialty=field(f,'specialite',100,false)
   const old=await one(db,'SELECT * FROM comptoir_shops WHERE owner=$1 FOR UPDATE',[p.id])
   if(!old?.world){
    requireThat(world&&world===(await civilPresence(db,p.id)).world&&(await publicWorlds(db,world)).some(w=>w.id===world),'affaires-monde','Vous devez vous trouver sur un monde publié pour y installer votre enseigne.')
   }else requireThat(world===old.world,'affaires-monde','L’adresse de votre enseigne est fixe.')
   if(op==='enseigne-creer'){
    requireThat(!old,'affaires-enseigne','Vous disposez déjà d’une enseigne.')
    await businessMove(db,a,id,'Création d’une enseigne',[{asset:'C',units:5,from:personalAccount(p.id),to:'imperium:comptoirs'}],{shop:id})
    await db.query('INSERT INTO comptoir_shops(id,owner,name,description,motto,world,specialty) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,p.id,name,description,motto,world,specialty])
   }else{
    requireThat(old&&old.revision===businessNumber(f.revision,1,2147483647),'affaires-version','Rechargez l’enseigne.')
    await db.query('UPDATE comptoir_shops SET name=$2,description=$3,motto=$4,world=$5,specialty=$6,revision=revision+1 WHERE id=$1',[old.id,name,description,motto,world,specialty])
   }
   await audit(db,a.id,'comptoir-'+op,p.id);return
  }
  if(op==='enseigne-offre'||op==='enseigne-retirer'){
   requireThat(op==='enseigne-retirer'||p.profession==='NEGOCIANT','affaires-metier','Seul un négociant peut ajouter des offres.')
   const shop=await one(db,'SELECT id FROM comptoir_shops WHERE owner=$1 AND active',[p.id]),offer=businessUuid(f.offre)
   requireThat(shop,'affaires-enseigne','Créez d’abord votre enseigne.')
   if(op==='enseigne-retirer'){
    await db.query('DELETE FROM comptoir_shop_offers WHERE offer=$1 AND shop=$2',[offer,shop.id]);return
   }
   requireThat(await one(db,"SELECT 1 FROM possession_trades WHERE id=$1 AND sender=$2 AND state='ouverte' AND visibility='publique' AND mode='vente' AND expires_at>statement_timestamp()",[offer,p.id]),'affaires-offre','Seule votre offre publique ouverte peut être présentée.')
   await db.query('INSERT INTO comptoir_shop_offers(offer,shop) VALUES($1,$2) ON CONFLICT(offer) DO NOTHING',[offer,shop.id]);return
  }
  if(op==='compagnie-creer'){
   requireThat(p.profession==='NEGOCIANT','affaires-metier','La fondation est réservée à un négociant.')
   const other=await activeCounterparty(db,p.id,businessUuid(f.associe))
   const shares=businessNumber(f.parts,1,9999),capital=businessNumber(f.apport,0),otherCapital=businessNumber(f.apportAssocie,0)
   const statutes=field(f,'statuts',4000);requireThat(statutes.length>=10,'affaires-statuts','Statuts trop courts.')
   await db.query('INSERT INTO comptoir_companies(id,founder,name,statutes) VALUES($1,$2,$3,$4)',[id,p.id,field(f,'nom',100),statutes])
   await db.query("INSERT INTO comptoir_company_members(company,person,shares,capital,role,consent) VALUES($1,$2,$3,$4,'directeur',true),($1,$5,$6,$7,'associé',false)",[id,p.id,shareTotal-shares,capital,other.id,shares,otherCapital])
   await notify(db,other.account,'Une proposition de compagnie commerciale vous attend dans Mes affaires.');return
  }
  const company=businessUuid(f.compagnie)
  const c=await one(db,'SELECT * FROM comptoir_companies WHERE id=$1 FOR UPDATE',[company]),me=await member(db,company,p.id)
  requireThat(c&&me,'affaires-compagnie','Vous n’êtes pas associé à cette compagnie.')
  if(op==='compagnie-inviter'){
   requireThat(c.state==='draft'&&c.founder===p.id&&!await one(db,'SELECT 1 FROM comptoir_company_members WHERE company=$1 AND person<>$2 AND consent',[company,p.id]),'affaires-compagnie','Les parts sont figées dès le premier consentement extérieur.')
   const other=await activeCounterparty(db,p.id,businessUuid(f.associe)),shares=businessNumber(f.parts,1,me.shares-1),capital=businessNumber(f.apport,0)
   requireThat(!await member(db,company,other.id),'affaires-associe','Ce personnage est déjà invité.')
   await db.query('UPDATE comptoir_company_members SET shares=shares-$3 WHERE company=$1 AND person=$2',[company,p.id,shares])
   await db.query('INSERT INTO comptoir_company_members(company,person,shares,capital) VALUES($1,$2,$3,$4)',[company,other.id,shares,capital])
   await db.query('UPDATE comptoir_companies SET revision=revision+1 WHERE id=$1',[company])
   await notify(db,other.account,'Une proposition de compagnie commerciale vous attend.');return
  }
  if(op==='compagnie-consentir'){
   requireThat(c.state==='draft'&&c.revision===businessNumber(f.revision,1,2147483647)&&f.choix==='oui','affaires-compagnie','Cette proposition n’est plus ouverte.')
   await db.query('UPDATE comptoir_company_members SET consent=true WHERE company=$1 AND person=$2',[company,p.id]);return
  }
  if(op==='compagnie-annuler'){
   requireThat(c.state==='draft','affaires-compagnie','Une compagnie active ne peut pas être annulée de cette manière.')
   await db.query("UPDATE comptoir_companies SET state='cancelled' WHERE id=$1",[company]);return
  }
  if(op==='compagnie-activer'){
   requireThat(c.state==='draft'&&c.founder===p.id,'affaires-compagnie','Seul le fondateur peut ouvrir la compagnie.')
   const roster=await members(db,company)
   requireThat(roster.length>=2&&roster.every(x=>x.consent)&&roster.reduce((s,x)=>s+x.shares,0)===shareTotal,'affaires-compagnie','Tous les associés doivent consentir aux statuts et aux apports.')
   for(const x of roster){if(x.person!==p.id)await activeCounterparty(db,p.id,x.person)}
   await businessMove(db,a,id,'Constitution du capital collectif',roster.filter(x=>x.capital>0).map(x=>({asset:'C',units:x.capital,from:personalAccount(x.person),to:companyWallet(company)})),{company})
   await db.query("UPDATE comptoir_companies SET state='active' WHERE id=$1",[company]);return
  }
  requireThat(c.state==='active','affaires-compagnie','La compagnie n’est pas active.')
  if(op==='compagnie-verser'){
   const amount=businessNumber(f.montant)
   await businessMove(db,a,id,'Apport volontaire sans modification des parts',[{asset:'C',units:amount,from:personalAccount(p.id),to:companyWallet(company)}],{company,person:p.id});return
  }
  if(op==='compagnie-proposition'){
   const kind=f.type
   requireThat(['distribution','mandat','dissolution'].includes(kind),'affaires-vote','Type de décision inconnu.')
   const amount=kind==='distribution'?businessNumber(f.montant):0,nominee=kind==='mandat'?businessUuid(f.associe):null,role=kind==='mandat'?f.role:null
   requireThat(kind==='distribution'||kind==='dissolution'||nominee&&await member(db,company,nominee)&&['directeur','trésorier','achats','ventes','associé'].includes(role||''),'affaires-mandat','Mandat ou associé invalide.')
   if(kind==='dissolution')await assertLiquidatable(db,company)
   if(kind==='distribution')await (await import('./comptoirs-financement')).assertNoCompanyDebt(db,company)
    if(kind==='distribution')requireThat(await available(db,companyWallet(company),'C')>=amount,'affaires-solde','Trésorerie insuffisante.')
   await db.query("INSERT INTO comptoir_company_votes(id,company,proposer,kind,amount,nominee,role,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '7 days')",[id,company,p.id,kind,amount,nominee,role]);return
  }
  if(op==='compagnie-vote'){
   const vote=businessUuid(f.vote),proposal=await one(db,"SELECT * FROM comptoir_company_votes WHERE id=$1 AND company=$2 AND state='open' AND expires_at>clock_timestamp() FOR UPDATE",[vote,company])
   requireThat(proposal&&['oui','non'].includes(f.choix),'affaires-vote','Le scrutin est clos ou indisponible.')
   const prior=await one(db,'SELECT choice FROM comptoir_company_ballots WHERE proposal=$1 AND voter=$2',[vote,p.id])
   requireThat(!prior,'affaires-vote','Votre vote a déjà été enregistré.')
   await db.query('INSERT INTO comptoir_company_ballots(proposal,voter,shares,choice) VALUES($1,$2,$3,$4)',[vote,p.id,me.shares,f.choix==='oui'])
   const tally=await one(db,'SELECT coalesce(sum(shares) FILTER(WHERE choice),0) yes,coalesce(sum(shares) FILTER(WHERE NOT choice),0) no FROM comptoir_company_ballots WHERE proposal=$1',[vote])
   if(strictMajority(Number(tally?.yes))){
    if(proposal.kind==='distribution'){
      await (await import('./comptoirs-financement')).assertNoCompanyDebt(db,company)
     const roster=await members(db,company)
     for(const x of roster)requireThat(await profile(db,x.person),'affaires-succession','Un associé n’est plus actif : la succession doit être traitée avant distribution.')
     const allocation=distribute(proposal.amount,roster)
     // Insufficient treasury rolls back this vote and distribution, never creates negative credits.
     await businessMove(db,a,id,'Distribution votée par les associés',allocation.filter(x=>x.units>0).map(x=>({asset:'C',units:x.units,from:companyWallet(company),to:personalAccount(x.person)})),{company,vote})
    }else if(proposal.kind==='dissolution'){
     await assertLiquidatable(db,company,vote)
     const roster=await members(db,company)
     for(const x of roster)requireThat(await profile(db,x.person),'affaires-succession','Traitez la succession avant liquidation.')
     const balance=await available(db,companyWallet(company),'C')
     requireThat(balance>=0&&balance<=1000000,'collectif-liquidation','Distribuez les fonds par tranches avant dissolution.')
     if(balance){const allocation=distribute(balance,roster);await businessMove(db,a,id,'Liquidation votée de la compagnie',allocation.filter(x=>x.units>0).map(x=>({asset:'C',units:x.units,from:companyWallet(company),to:personalAccount(x.person)})),{company,vote})}
     await db.query("UPDATE comptoir_companies SET state='dissolved',revision=revision+1 WHERE id=$1",[company])
    }else{
     if(proposal.role==='directeur')await db.query("UPDATE comptoir_company_members SET role='associé' WHERE company=$1 AND role='directeur'",[company])
     requireThat(proposal.role==='directeur'||!await one(db,"SELECT 1 FROM comptoir_company_members WHERE company=$1 AND person=$2 AND role='directeur'",[company,proposal.nominee]),'affaires-mandat','Nommez un nouveau directeur avant de retirer ce mandat.')
     await db.query('UPDATE comptoir_company_members SET role=$3 WHERE company=$1 AND person=$2',[company,proposal.nominee,proposal.role])
    }
    await db.query("UPDATE comptoir_company_votes SET state='adopted' WHERE id=$1",[vote])
   }else if(Number(tally?.no)>=shareTotal/2)await db.query("UPDATE comptoir_company_votes SET state='rejected' WHERE id=$1",[vote])
   return
  }
  requireThat(false,'affaires-action','Action commerciale inconnue.')
 })
}
export async function publicShopfronts(db:Db,a:Actor){
 return rows(db,"SELECT s.id,s.name,s.description,s.motto,s.world world_id,s.specialty,pr.id AS owner,pr.account,pr.name owner_name FROM comptoir_shops s JOIN pro_players pr ON pr.id=s.owner WHERE s.active AND pr.published AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$1 AND b.contact=pr.account) OR (b.contact=$1 AND b.owner=pr.account)) ORDER BY s.name",[a.id])
}
export async function storefrontDesk(db:Db,a:Actor){
 requireThat(storefrontsEnabled()&&await economyTest(db),'affaires-ferme','Les enseignes sont fermées.')
 const p=await visitor(db,a)
 requireThat(await accountLegalStatus(db,a.id)==='admis','affaires-compte','Compte non admissible.')
 const [shop,shops,offers,worlds,credits]=await Promise.all([
  one(db,'SELECT * FROM comptoir_shops WHERE owner=$1',[p.id]),
  publicShopfronts(db,a),
  rows(db,"SELECT t.id,t.item_name,t.units,t.credits,l.shop FROM possession_trades t LEFT JOIN comptoir_shop_offers l ON l.offer=t.id WHERE t.sender=$1 AND t.visibility='publique' AND t.state='ouverte' AND t.mode='vente' AND t.expires_at>statement_timestamp()",[p.id]),
  publicWorlds(db),
  available(db,personalAccount(p.id),'C')
 ])
 const position=await civilPresence(db,p.id)
 const accessible=new Set(shops.filter(s=>nearby(s.world_id,position.world)).map(s=>s.id))
 const displayOffers=await rows(db,"SELECT l.shop,t.id,t.item_name,t.units,t.credits FROM comptoir_shop_offers l JOIN comptoir_shops s ON s.id=l.shop JOIN possession_trades t ON t.id=l.offer JOIN pro_players pr ON pr.id=s.owner JOIN possessions i ON i.id=t.item JOIN possession_model_versions m ON (m.model,m.version)=(i.model,i.model_version) WHERE s.active AND pr.published AND t.sender=s.owner AND t.visibility='publique' AND t.mode='vente' AND t.state='ouverte' AND t.expires_at>statement_timestamp() AND i.owner=s.owner AND i.status='active' AND i.identified AND m.legal_status='licite' AND m.transferable AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$1 AND b.contact=pr.account) OR (b.contact=$1 AND b.owner=pr.account)) ORDER BY t.item_name",[a.id])
 return {p,shop,shops,offers,worlds,credits,position,displayOffers:displayOffers.filter(o=>accessible.has(o.shop))}
}
export async function businessDesk(db:Db,a:Actor){
 requireThat(await businessOpen(db),'affaires-ferme','Les affaires commerciales sont fermées.')
 const desk=await storefrontDesk(db,a),{p}=desk
 const [companies,contacts]=await Promise.all([
  rows(db,'SELECT c.*,m.shares,m.role,m.consent,m.capital FROM comptoir_companies c JOIN comptoir_company_members m ON m.company=c.id WHERE m.person=$1 ORDER BY c.created_at DESC',[p.id]),
  rows<{id:string;name:string}>(db,"SELECT id,name FROM pro_players pr WHERE id<>$1 AND (published OR house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=pr.account) OR (b.contact=$3 AND b.owner=pr.account)) ORDER BY name",[p.id,p.house,a.id]),
 ])
 const collective=await Promise.all(companies.map(async c=>({...c,id:String(c.id),founder:String(c.founder),name:String(c.name),statutes:String(c.statutes),state:String(c.state),revision:Number(c.revision),shares:Number(c.shares),role:String(c.role),consent:Boolean(c.consent),capital:Number(c.capital),roster:await members(db,c.id),balance:await available(db,companyWallet(c.id),'C'),votes:await rows(db,"SELECT v.*,coalesce(sum(b.shares) FILTER(WHERE b.choice),0) yes,coalesce(sum(b.shares) FILTER(WHERE NOT b.choice),0) no,bool_or(b.voter=$2) voted,v.expires_at>clock_timestamp() live FROM comptoir_company_votes v LEFT JOIN comptoir_company_ballots b ON b.proposal=v.id WHERE v.company=$1 GROUP BY v.id ORDER BY v.created_at DESC LIMIT 50",[c.id,p.id])})))
 return {...desk,companies:collective,contacts}
}
export async function businessOverview(db:Db,a:Actor){
 await permit(db,a,'régie')
 return one(db,"SELECT (SELECT count(*) FROM comptoir_shops WHERE active) shops,(SELECT count(*) FROM comptoir_companies WHERE state='active') companies,(SELECT count(*) FROM possession_trades WHERE state='acceptée' AND mode IN ('vente','demande')) trades,(SELECT coalesce(sum(credits::bigint),0) FROM possession_trades WHERE state='acceptée' AND mode IN ('vente','demande')) volume")
}
