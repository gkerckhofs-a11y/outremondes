import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,authority,houseAccount,personalAccount} from './economy-ledger'
import {profile} from './professional'
import {businessOpen,businessPerson,businessOnce,businessMove,businessUuid as uuid,businessNumber as number} from './comptoirs-business'
import {closeContract,type Contract} from './comptoirs-contracts'
import {closeCompanySupply,type Supply} from './comptoirs-financement'
import {companyWallet} from './comptoirs-business-rules'
const tables={contrat:'comptoir_supply_contracts','contrat-collectif':'comptoir_company_supply',pret:'comptoir_loans','pret-collectif':'comptoir_company_loans',concession:'comptoir_concessions'} as const
type Category=keyof typeof tables
function category(s:string):Category{
 requireThat(Object.hasOwn(tables,s),'litige-type','Type de dossier invalide.')
 return s as Category
}
async function target(db:Db,type:Category,id:string){return one(db,'SELECT * FROM '+tables[type]+' WHERE id=$1 FOR UPDATE',[id])}
async function party(db:Db,t:Category,r:Record<string,any>,p:string){
 if(t==='contrat')return [r.buyer,r.supplier,r.invited].includes(p)
 if(t==='pret')return [r.lender,r.borrower].includes(p)
 if(t==='concession')return [r.grantor,r.explorer].includes(p)
 return (t==='contrat-collectif'?r.supplier:r.counterparty)===p||!!await one(db,'SELECT 1 FROM comptoir_company_members WHERE company=$1 AND person=$2',[r.company,p])
}
async function inform(db:Db,t:Category,r:Record<string,any>,message:string){
 const ids:string[]=t==='contrat'?[r.buyer,r.supplier,r.invited]:t==='pret'?[r.lender,r.borrower]:t==='concession'?[r.grantor,r.explorer]:[t==='contrat-collectif'?r.supplier:r.counterparty,...(await rows<{person:string}>(db,'SELECT person FROM comptoir_company_members WHERE company=$1',[r.company])).map(x=>x.person)]
 for(const person of new Set(ids.filter(Boolean))){const p=await profile(db,person);if(p)await notify(db,p.account,message)}
}
export async function disputeAction(db:Db,a:Actor,f:Fields){
 requireThat(await businessOpen(db),'litige-ferme','Le registre des litiges est en recette.')
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','litige-confirmation','Confirmez cette opération.')
  if(['litige-ouvrir','litige-regie'].includes(f.operation)){
   const t=category(f.type),ref=uuid(f.dossier),r=await target(db,t,ref)
   requireThat(r,'litige-dossier','Dossier indisponible.')
   let claimant:string|null=null
   if(f.operation==='litige-regie')await permit(db,a,'régie')
   else{const p=await businessPerson(db,a);requireThat(await party(db,t,r,p.id),'litige-acces','Vous n’êtes pas partie à ce dossier.');claimant=p.id}
   const description=field(f,'motif',2000)
   requireThat(description.length>=10&&!await one(db,"SELECT 1 FROM comptoir_disputes WHERE category=$1 AND target=$2 AND state='open'",[t,ref]),'litige-ouvert','Décrivez le litige ou consultez le dossier déjà ouvert.')
   await db.query('INSERT INTO comptoir_disputes(id,category,target,claimant,opened_by,description) VALUES($1,$2,$3,$4,$5,$6)',[id,t,ref,claimant,a.id,description])
   // The complaint is confidential to the parties and Régie. No automatic freezing or debit.
   await audit(db,a.id,'comptoir-litige-ouvert',id)
   await inform(db,t,r,'Un dossier commercial a été transmis à la Régie. Consultez le registre des litiges.');return
  }
  await permit(db,a,'régie')
  requireThat(f.operation==='litige-statuer','litige-action','Action inconnue.')
  const d=await one(db,"SELECT * FROM comptoir_disputes WHERE id=$1 AND state='open' FOR UPDATE",[uuid(f.litige)])
  requireThat(d,'litige-dossier','Litige déjà clos ou indisponible.')
  const t=category(d.category),r=await target(db,t,d.target)
  requireThat(r,'litige-dossier','Dossier source indisponible.')
  const reason=field(f,'motif',2000),remedy=f.decision
  requireThat(reason.length>=10&&f.preuves==='oui','litige-preuves','Attestez la vérification des actes, droits et observations des parties, avec une décision motivée.')
  let result:Record<string,unknown>={previous:r.state}
  if(remedy==='constat'){result={...result,unchanged:true}}
  else if(remedy==='cloture'&&(t==='contrat'||t==='contrat-collectif')){
   requireThat(['offered','active'].includes(r.state),'litige-etat','Ce contrat n’est plus ouvert.')
   if(t==='contrat')await closeContract(db,r as Contract,'cancelled',a)
   else await closeCompanySupply(db,r as Supply,'cancelled',a)
   result={...result,returned:(r.units*r.cycles-r.delivered)*r.unit_price,delivered:r.delivered}
  }else if(remedy==='remise'&&(t==='pret'||t==='pret-collectif')){
   requireThat(['active','defaulted'].includes(r.state)&&f.accord==='oui','litige-dette','La remise du solde exige un acte de remise reconnu ou une décision arbitrale valable.')
   const balance=r.repayment-r.paid
   requireThat(balance>0&&number(f.montant,1)===balance,'litige-montant','Confirmez exactement le solde restant dû.')
   // Write-off, not a fictional payment. Prior repayments remain immutable.
   await db.query("UPDATE "+tables[t]+" SET waived=$2,state='settled' WHERE id=$1",[r.id,balance])
   result={...result,waived:balance,paid:r.paid}
  }else if(t==='concession'&&(remedy==='cloture'||remedy==='remboursement')){
   requireThat(r.state==='active'&&f.accord==='oui','litige-concession','Une décision reconnue de fin anticipée est requise.')
   requireThat(!await one(db,"SELECT 1 FROM individual_expeditions WHERE site=$1 AND person=$2 AND state='active'",[r.site,r.explorer]),'litige-expedition','Terminez ou abandonnez d’abord l’expédition en cours.')
   const refund=remedy==='remboursement'?number(f.montant,1,r.fee):0
   if(refund)await businessMove(db,a,id,'Restitution arbitrée du droit de concession',[{asset:'C',units:refund,from:houseAccount(r.house),to:personalAccount(r.explorer)}],{concession:r.id,dispute:d.id})
   await db.query("UPDATE comptoir_concessions SET state='cancelled' WHERE id=$1",[r.id])
   result={...result,refund}
  }else if(t==='concession'&&remedy==='mandataire'){
   requireThat(r.state==='active'&&new Date(r.valid_until).getTime()>Date.now()&&f.accord==='oui','litige-concession','Une concession active et une décision reconnue sont nécessaires.')
   const newGrantor=await profile(db,uuid(f.personnage))
   requireThat(newGrantor&&newGrantor.id!==r.explorer&&newGrantor.house===r.house&&(await authority(db,{id:newGrantor.account,elevated:false},r.house)).manage,'litige-mandat','Le nouveau mandataire doit être actif et habilité dans la même Maison.')
   requireThat(await one(db,'SELECT 1 FROM exploration_sites s JOIN fiefs w ON w.id=s.fief WHERE s.id=$1 AND w.holder=$2 AND w.controller=$2',[r.site,r.house]),'litige-domaine','Le domaine a changé : clôturez ou renégociez la concession.')
   await db.query('UPDATE comptoir_concessions SET grantor=$2 WHERE id=$1',[r.id,newGrantor.id])
   result={...result,oldGrantor:r.grantor,newGrantor:newGrantor.id}
  }else requireThat(false,'litige-remede','Cette décision ne correspond pas au dossier.')
  await db.query('INSERT INTO comptoir_dispute_decisions(dispute,registrar,reference,remedy,reason,result) VALUES($1,$2,$3,$4,$5,$6)',[d.id,a.id,id,remedy,reason,result])
  await db.query("UPDATE comptoir_disputes SET state='resolved' WHERE id=$1",[d.id])
  await audit(db,a.id,'comptoir-litige-decision',d.id)
  await inform(db,t,r,'La Régie a statué sur un litige commercial. Consultez la décision.')
 })
}
const access=(staff:boolean)=>staff?'TRUE':`((d.category='contrat' AND EXISTS(SELECT 1 FROM comptoir_supply_contracts x WHERE x.id=d.target AND $1 IN (x.buyer,x.supplier,x.invited))) OR
 (d.category='pret' AND EXISTS(SELECT 1 FROM comptoir_loans x WHERE x.id=d.target AND $1 IN(x.lender,x.borrower))) OR
 (d.category='concession' AND EXISTS(SELECT 1 FROM comptoir_concessions x WHERE x.id=d.target AND $1 IN(x.grantor,x.explorer))) OR
 (d.category='contrat-collectif' AND EXISTS(SELECT 1 FROM comptoir_company_supply x WHERE x.id=d.target AND (x.supplier=$1 OR EXISTS(SELECT 1 FROM comptoir_company_members m WHERE m.company=x.company AND m.person=$1)))) OR
 (d.category='pret-collectif' AND EXISTS(SELECT 1 FROM comptoir_company_loans x WHERE x.id=d.target AND (x.counterparty=$1 OR EXISTS(SELECT 1 FROM comptoir_company_members m WHERE m.company=x.company AND m.person=$1)))) OR d.claimant=$1)`
export async function disputeDesk(db:Db,a:Actor,staff:boolean){
 if(staff)await permit(db,a,'régie')
 const p=staff?null:await businessPerson(db,a)
 const [cases,people]=await Promise.all([
  rows(db,`SELECT d.*,z.remedy,z.reason,z.result FROM comptoir_disputes d LEFT JOIN comptoir_dispute_decisions z ON z.dispute=d.id
   WHERE ${access(staff)} ORDER BY (d.state='open') DESC,d.created_at DESC LIMIT 200`,staff?[]:[p!.id]),
  staff?rows<{id:string;name:string}>(db,'SELECT id,name FROM pro_players ORDER BY name'):Promise.resolve([])
 ])
 const details=await Promise.all(cases.map(async d=>{const t=category(d.category),r=await one(db,'SELECT * FROM '+tables[t]+' WHERE id=$1',[d.target]);return {id:String(d.id),category:t,target:String(d.target),state:String(d.state),description:String(d.description),remedy:d.remedy as string|null,reason:d.reason as string|null,result:d.result,record:r}}))
 return {cases:details,people}
}
