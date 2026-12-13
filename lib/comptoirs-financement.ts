import {audit,field,notify,one,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,economyTest,latestCycle,personalAccount,post} from './economy-ledger'
import {requireIndividualModule} from './individual-modules'
import {profile} from './professional'
import {listTradeablePossessionModels,listPossessions,reservePossession} from './possessions'
import {businessPerson,businessOnce,businessMove,businessUuid as uuid,businessNumber as number,activeCounterparty} from './comptoirs-business'
import {activeCompany,wholeLot,establishAsset} from './comptoirs-collective'
import {companyWallet} from './comptoirs-business-rules'
import {forbiddenOrdinaryModel,itemByModel} from './comptoirs-rules'
const escrow=(id:string)=>'séquestre:comptoirs/contrat-collectif/'+id
export type Supply={id:string;company:string;proposer:string;supplier:string;model:string;units:number;unit_price:number;cycles:number;start_cycle:number;partial:boolean;delivered:number;state:string;company_cancel:boolean;supplier_cancel:boolean}
type Loan={id:string;company:string;proposer:string;counterparty:string;company_borrows:boolean;principal:number;repayment:number;paid:number;waived:number;due_cycle:number;state:string}
const pending=(c:Supply)=>(c.units*c.cycles-c.delivered)*c.unit_price
const member=(db:Db,company:string,p:string)=>one(db,'SELECT role FROM comptoir_company_members WHERE company=$1 AND person=$2',[company,p])
async function manager(db:Db,company:string,p:string,roles:string[]){const m=await member(db,company,p);return Boolean(m&&roles.includes(m.role))}
const buying=['directeur','achats'],finance=['directeur','trésorier']
async function external(db:Db,company:string,p:string){
 requireThat(!await member(db,company,p),'collectif-conflit','Les contrats et prêts avec un associé de la compagnie ne sont pas ouverts.')
}
async function representative(db:Db,company:string,roles:string[]){
 return one<{id:string;account:string}>(db,`SELECT p.id,p.account FROM comptoir_company_members m JOIN pro_players p ON p.id=m.person
 WHERE m.company=$1 AND m.role=ANY($2::text[]) AND NOT EXISTS(SELECT 1 FROM nexus_vitals v WHERE v.person=p.id AND v.hp=0)
 ORDER BY CASE WHEN m.role='directeur' THEN 0 ELSE 1 END,p.id LIMIT 1`,[company,roles])
}
export async function closeCompanySupply(db:Db,c:Supply,state:'expired'|'cancelled',actor?:Actor){
 const left=pending(c)
 requireThat(await available(db,escrow(c.id),'C')===left,'collectif-sequestre','Réserve incohérente : vérifier le registre.')
 if(left)await post(db,{id:'comptoir-collectif/retour/'+c.id,cycle:null,kind:'comptoir-affaires',label:'Restitution du contrat collectif',actor:actor?.id,detail:{contract:c.id,company:c.company,state}},[{asset:'C',units:left,from:escrow(c.id),to:companyWallet(c.company)}])
 await db.query('UPDATE comptoir_company_supply SET state=$2 WHERE id=$1',[c.id,state])
 await audit(db,actor?.id??null,'contrat-collectif-'+state,c.id)
}
export async function expireCompanyFinance(db:Db){
 if(!await economyTest(db)||!(await one(db,"SELECT to_regclass('comptoir_company_supply') AS relation"))?.relation)return 0
 const c=await latestCycle(db);if(!c)return 0
 const ended=c.state==='publié'||new Date(c.ends).getTime()<=Date.now()
 let count=0
 for(const x of await rows<Supply>(db,"SELECT * FROM comptoir_company_supply WHERE state IN ('offered','active') ORDER BY id FOR UPDATE")){
  const elapsed=Math.max(0,Math.min(x.cycles,c.number-x.start_cycle+(ended?1:0)))
  if(x.delivered<elapsed*x.units||!await profile(db,x.supplier)){await closeCompanySupply(db,x,'expired');count++}
 }
 await db.query("UPDATE comptoir_company_loans SET state='cancelled' WHERE state='offered' AND (due_cycle<=$1 OR NOT EXISTS(SELECT 1 FROM pro_players WHERE id=counterparty))",[c.number])
 await db.query("UPDATE comptoir_company_loans SET state='defaulted' WHERE state='active' AND due_cycle<=$1",[c.number-(ended?0:1)])
 return count
}
export async function assertNoCompanyEngagements(db:Db,company:string){
 if(!(await one(db,"SELECT to_regclass('comptoir_company_supply') AS relation"))?.relation)return
 requireThat(!await one(db,"SELECT 1 FROM comptoir_company_supply WHERE company=$1 AND state IN ('offered','active')",[company])&&!await one(db,"SELECT 1 FROM comptoir_company_loans WHERE company=$1 AND state IN ('offered','active','defaulted')",[company]),'collectif-engagement','Clôturez les contrats et prêts collectifs avant dissolution.')
}
export async function assertNoCompanyDebt(db:Db,company:string){
 if(!(await one(db,"SELECT to_regclass('comptoir_company_loans') AS relation"))?.relation)return
 requireThat(!await one(db,"SELECT 1 FROM comptoir_company_loans WHERE company=$1 AND company_borrows AND state IN ('active','defaulted')",[company]),'collectif-dette','Remboursez les emprunts collectifs avant une distribution aux associés.')
}
async function supply(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation,company=uuid(f.compagnie)
 await activeCompany(db,company)
 const buyer=await manager(db,company,p.id,buying)
 if(op==='approvisionnement-proposer'){
  requireThat(buyer,'collectif-mandat','Direction ou achats requis.')
  const supplier=await activeCounterparty(db,p.id,uuid(f.fournisseur));await external(db,company,supplier.id)
  const {cycle}=await requireIndividualModule(db,'possessions')
  const model=uuid(f.modele),units=number(f.quantite,1,1000),price=number(f.prix),cycles=number(f.cycles,1,12),start=number(f.debut,cycle,cycle+1),total=units*price*cycles
  requireThat(total<=1000000&&['oui','non'].includes(f.partiel)&&!forbiddenOrdinaryModel(model)&&itemByModel(model)?.number!==50&&(await listTradeablePossessionModels(db)).some(x=>x.id===model),'collectif-contrat','Marchandise ou montant indisponible.')
  await businessMove(db,a,id,'Réservation de commande collective',[{asset:'C',units:total,from:companyWallet(company),to:escrow(id)}],{company,contract:id})
  await db.query('INSERT INTO comptoir_company_supply(id,company,proposer,supplier,model,units,unit_price,cycles,start_cycle,partial,terms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,company,p.id,supplier.id,model,units,price,cycles,start,f.partiel==='oui',field(f,'conditions',1000,false)])
  await notify(db,supplier.account,'Une commande de compagnie vous est proposée.');return
 }
 const contract=uuid(f.contrat),c=await one<Supply>(db,"SELECT * FROM comptoir_company_supply WHERE id=$1 AND company=$2 AND state IN ('offered','active') FOR UPDATE",[contract,company])
 requireThat(c&&(buyer||c.supplier===p.id),'collectif-contrat','Contrat indisponible.')
 if(op==='approvisionnement-annuler'){
  if(c.state==='offered'){await closeCompanySupply(db,c,'cancelled',a);return}
  const column=buyer?'company_cancel':'supplier_cancel'
  await db.query('UPDATE comptoir_company_supply SET '+column+'=true WHERE id=$1',[c.id])
  if(buyer?c.supplier_cancel:c.company_cancel)await closeCompanySupply(db,c,'cancelled',a)
  return
 }
 requireThat(c.supplier===p.id,'collectif-fournisseur','Seul le fournisseur peut accepter ou livrer.')
 await external(db,company,p.id)
 const agent=await representative(db,company,buying)
 requireThat(agent,'collectif-mandat','Aucun mandataire d’achat actif.')
 await activeCounterparty(db,p.id,agent.id)
 if(op==='approvisionnement-accepter'){
  const current=await latestCycle(db)
  requireThat(c.state==='offered'&&current&&current.number<=c.start_cycle,'collectif-contrat','Commande indisponible.')
  await db.query("UPDATE comptoir_company_supply SET state='active' WHERE id=$1",[c.id]);return
 }
 requireThat(op==='approvisionnement-livrer'&&c.state==='active','collectif-livraison','Livraison indisponible.')
 const {cycle}=await requireIndividualModule(db,'possessions'),index=cycle-c.start_cycle
 requireThat(index>=0&&index<c.cycles,'collectif-cycle','Aucune livraison attendue ce cycle.')
 const previous=Number((await one(db,'SELECT coalesce(sum(units),0) n FROM comptoir_company_deliveries WHERE contract=$1 AND cycle=$2',[c.id,cycle]))?.n??0)
 requireThat(c.delivered===index*c.units+previous,'collectif-cycle','Livraisons précédentes incomplètes.')
 const item=uuid(f.objet),h=await wholeLot(db,p.id,item)
 requireThat(h.model===c.model&&h.quantity<=c.units-previous&&(c.partial||h.quantity===c.units),'collectif-lot','Choisissez un lot entier correspondant à la livraison attendue.')
 const price=h.quantity*c.unit_price
 await reservePossession(db,{ref:id,item,owner:p.id,quantity:h.quantity})
 await businessMove(db,a,id,'Livraison à la compagnie',[{asset:'C',units:price,from:escrow(c.id),to:personalAccount(p.id)}],{company,contract:c.id,cycle,units:h.quantity})
 await establishAsset(db,a,id,company,item,p.id,h.quantity,price,id)
 await db.query('INSERT INTO comptoir_company_deliveries(id,contract,cycle,units,credits) VALUES($1,$2,$3,$4,$5)',[id,c.id,cycle,h.quantity,price])
 await db.query("UPDATE comptoir_company_supply SET delivered=delivered+$2,state=CASE WHEN delivered+$2=units*cycles THEN 'done' ELSE state END WHERE id=$1",[c.id,h.quantity])
}
const wallets=(r:Loan)=>({lender:r.company_borrows?personalAccount(r.counterparty):companyWallet(r.company),borrower:r.company_borrows?companyWallet(r.company):personalAccount(r.counterparty)})
async function loan(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation,company=uuid(f.compagnie)
 await activeCompany(db,company)
 const agent=await manager(db,company,p.id,finance)
 if(op==='financement-proposer'){
  requireThat(agent&&['oui','non'].includes(f.emprunt),'collectif-mandat','Direction ou trésorerie requise.')
  const other=await activeCounterparty(db,p.id,uuid(f.personnage));await external(db,company,other.id)
  const principal=number(f.capital),repayment=number(f.remboursement,principal),cycle=await latestCycle(db)
  requireThat(cycle?.trading,'collectif-cycle','Un cycle économique ouvert est requis.')
  const due=number(f.echeance,cycle.number+1,cycle.number+12)
  await db.query('INSERT INTO comptoir_company_loans(id,company,proposer,counterparty,company_borrows,principal,repayment,due_cycle,terms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,company,p.id,other.id,f.emprunt==='oui',principal,repayment,due,field(f,'conditions',1000,false)])
  await notify(db,other.account,'Une proposition de prêt avec une compagnie vous attend.');return
 }
 const ref=uuid(f.pret),r=await one<Loan>(db,'SELECT * FROM comptoir_company_loans WHERE id=$1 AND company=$2 FOR UPDATE',[ref,company])
 requireThat(r&&(agent||r.counterparty===p.id),'collectif-pret','Prêt privé.')
 if(op==='financement-annuler'||op==='financement-refuser'){
  requireThat(r.state==='offered'&&(op==='financement-annuler'?agent:r.counterparty===p.id),'collectif-pret','Proposition indisponible.')
  await db.query('UPDATE comptoir_company_loans SET state=$2 WHERE id=$1',[ref,op==='financement-annuler'?'cancelled':'refused']);return
 }
 await external(db,company,r.counterparty)
 const rep=await representative(db,company,finance)
 requireThat(rep,'collectif-mandat','Aucun mandataire financier actif.')
 const counterparty=await profile(db,r.counterparty);requireThat(counterparty,'collectif-pret','Personnage indisponible : saisir la Régie.')
 await activeCounterparty(db,rep.id,counterparty.id)
 const w=wallets(r)
 if(op==='financement-accepter'){
  const cycle=await latestCycle(db)
  requireThat(r.state==='offered'&&r.counterparty===p.id&&cycle?.trading&&cycle.number<r.due_cycle,'collectif-pret','Offre indisponible.')
  // Recheck the proposing mandate before a commitment of collective funds.
  requireThat(await manager(db,company,r.proposer,finance)&&await profile(db,r.proposer),'collectif-mandat','Le mandataire proposant n’est plus habilité.')
  await activeCounterparty(db,p.id,r.proposer)
  await businessMove(db,a,id,'Versement du prêt collectif',[{asset:'C',units:r.principal,from:w.lender,to:w.borrower}],{company,loan:ref})
  await db.query("UPDATE comptoir_company_loans SET state='active' WHERE id=$1",[ref]);return
 }
 requireThat(op==='financement-rembourser'&&['active','defaulted'].includes(r.state)&&(r.company_borrows?agent:r.counterparty===p.id),'collectif-pret','Remboursement indisponible.')
 const amount=number(f.montant,1,r.repayment-r.paid-r.waived)
 await businessMove(db,a,id,'Remboursement du prêt collectif',[{asset:'C',units:amount,from:w.borrower,to:w.lender}],{company,loan:ref})
 await db.query('INSERT INTO comptoir_company_loan_payments(id,loan,amount,actor) VALUES($1,$2,$3,$4)',[id,ref,amount,a.id])
 await db.query("UPDATE comptoir_company_loans SET paid=paid+$2,state=CASE WHEN paid+$2=repayment THEN 'paid' ELSE state END WHERE id=$1",[ref,amount])
}
export async function companyFinanceAction(db:Db,a:Actor,f:Fields){
 const p=await businessPerson(db,a)
 await expireCompanyFinance(db)
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','collectif-confirmation','Confirmez cette opération.')
  if(f.operation.startsWith('approvisionnement-'))return supply(db,a,p,f,id)
  if(f.operation.startsWith('financement-'))return loan(db,a,p,f,id)
  requireThat(false,'collectif-action','Action inconnue.')
 })
}
export async function companyFinanceDesk(db:Db,a:Actor){
 const p=await businessPerson(db,a)
 const [companies,contacts,models,items,cycle,supplies,loans]=await Promise.all([
  rows(db,"SELECT c.id,c.name,m.role FROM comptoir_companies c JOIN comptoir_company_members m ON m.company=c.id WHERE m.person=$1 AND c.state='active' ORDER BY c.name",[p.id]),
  rows<{id:string;name:string}>(db,"SELECT id,name FROM pro_players q WHERE id<>$1 AND (published OR house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=q.account) OR (b.contact=$3 AND b.owner=q.account)) ORDER BY name",[p.id,p.house,a.id]),
  listTradeablePossessionModels(db),listPossessions(db,p.id),latestCycle(db),
  rows(db,`SELECT x.*,c.name company_name,p.sheet->>'nom' supplier_name,m.name model_name,coalesce((SELECT sum(d.units) FROM comptoir_company_deliveries d WHERE d.contract=x.id AND d.cycle=(SELECT max(number) FROM eco_cycles)),0)::int current_units
   FROM comptoir_company_supply x JOIN comptoir_companies c ON c.id=x.company JOIN people p ON p.id=x.supplier
   JOIN LATERAL(SELECT name FROM possession_model_versions WHERE model=x.model AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1)m ON true
   WHERE x.supplier=$1 OR EXISTS(SELECT 1 FROM comptoir_company_members q WHERE q.company=x.company AND q.person=$1) ORDER BY x.created_at DESC`,[p.id]),
  rows(db,`SELECT x.*,c.name company_name,p.sheet->>'nom' counterparty_name FROM comptoir_company_loans x JOIN comptoir_companies c ON c.id=x.company JOIN people p ON p.id=x.counterparty
   WHERE x.counterparty=$1 OR EXISTS(SELECT 1 FROM comptoir_company_members q WHERE q.company=x.company AND q.person=$1) ORDER BY x.created_at DESC`,[p.id])
 ])
 return {p,companies,contacts,models,items,cycle,supplies,loans}
}
