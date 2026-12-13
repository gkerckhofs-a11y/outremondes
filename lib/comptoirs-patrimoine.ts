import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,authority,houseAccount,latestCycle,personalAccount,post} from './economy-ledger'
import {profile} from './professional'
import {publicWorlds} from './atlas'
import {listExplorationSites} from './exploration-sites'
import {listPossessions,transferEstatePossession} from './possessions'
import {businessPerson,businessOnce,businessMove,businessUuid as uuid,businessNumber as number,activeCounterparty,businessOpen} from './comptoirs-business'
import {expireCommerce} from './comptoirs-contracts'
import {expireCollective} from './comptoirs-collective'
export type Legacy={id:string;kind:'credits'|'objet'|'parts';beneficiary:string;target:string|null;units:number}
const latestWill=(db:Db,person:string)=>one<{person:string;revision:number;legacies:Legacy[];note:string;signed_at:Date}>(db,'SELECT * FROM comptoir_testaments WHERE person=$1 ORDER BY revision DESC LIMIT 1',[person])
async function grantable(db:Db,a:Actor,p:{house:string},site:string){
 requireThat((await authority(db,a,p.house)).manage,'concession-mandat','Un mandat d’intendance est nécessaire.')
 const s=await one(db,`SELECT s.id,s.fief,v.title FROM exploration_sites s JOIN fiefs w ON w.id=s.fief
 JOIN LATERAL(SELECT * FROM exploration_site_versions WHERE site=s.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1)v ON true
 WHERE s.id=$1 AND s.retired_at IS NULL AND w.holder=$2 AND w.controller=$2 AND v.protected AND v.visibility='public'`,[site,p.house])
 requireThat(s&&(await publicWorlds(db,s.fief)).length,'concession-site','Ce site protégé public ne relève pas de votre domaine reconnu.')
 return s
}
async function concession(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 if(f.operation==='concession-proposer'){
  const site=uuid(f.site),explorer=await activeCounterparty(db,p.id,uuid(f.explorateur)),fee=number(f.prix,0),days=number(f.jours,1,90),percent=number(f.part||'0',0,99)
  requireThat(['oui','non'].includes(f.exclusif||'non'),'concession-conditions','Choisissez le régime d’exclusivité.')
  const exclusive=f.exclusif==='oui'
  requireThat(explorer.profession==='EXPLORATEUR','concession-metier','Choisissez un explorateur actif.')
  await grantable(db,a,p,site)
  // End the old expired grant before creating a new offer. Existing independent permits remain untouched.
  await db.query("UPDATE comptoir_concessions SET state='cancelled' WHERE site=$1 AND explorer=$2 AND ((state='offered' AND expires_at<=clock_timestamp()) OR (state='active' AND valid_until<=clock_timestamp()))",[site,explorer.id])
  requireThat(!await one(db,"SELECT 1 FROM comptoir_concessions WHERE site=$1 AND explorer=$2 AND state IN ('offered','active')",[site,explorer.id]),'concession-existe','Un droit est déjà proposé ou actif.')
  await db.query("INSERT INTO comptoir_concessions(id,site,house,grantor,explorer,fee,days,terms,exclusive,harvest_percent,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,clock_timestamp()+interval '7 days')",[id,site,p.house,p.id,explorer.id,fee,days,field(f,'conditions',1000,false),exclusive,percent])
  await notify(db,explorer.account,'Une concession de prospection vous est proposée.');return
 }
 const ref=uuid(f.concession),c=await one(db,"SELECT * FROM comptoir_concessions WHERE id=$1 AND state='offered' AND expires_at>clock_timestamp() FOR UPDATE",[ref])
 requireThat(c,'concession-etat','Proposition indisponible.')
 if(f.operation==='concession-annuler'||f.operation==='concession-refuser'){
  requireThat(f.operation==='concession-annuler'?c.grantor===p.id:c.explorer===p.id,'concession-acces','Cette proposition est privée.')
  await db.query('UPDATE comptoir_concessions SET state=$2 WHERE id=$1',[ref,f.operation==='concession-annuler'?'cancelled':'refused']);return
 }
 requireThat(f.operation==='concession-accepter'&&c.explorer===p.id&&p.profession==='EXPLORATEUR','concession-acces','Cette proposition ne vous appartient pas.')
 const grantor=await activeCounterparty(db,p.id,c.grantor)
 requireThat(grantor.house===c.house,'concession-mandat','Le concédant n’exerce plus ce mandat.')
 await grantable(db,{id:grantor.account,elevated:false},grantor,c.site)
 requireThat(!await one(db,"SELECT 1 FROM individual_expeditions WHERE site=$1 AND state='active' AND (person=$2 OR $3)",[c.site,p.id,c.exclusive]),'concession-expedition','Terminez les expéditions déjà en cours avant de changer les droits de récolte.')
 requireThat(!await one(db,"SELECT 1 FROM comptoir_concessions WHERE site=$1 AND house=$2 AND explorer<>$3 AND state='active' AND valid_until>statement_timestamp() AND (exclusive OR $4)",[c.site,c.house,p.id,c.exclusive]),'concession-exclusivite','Un autre droit actif est incompatible avec cette exclusivité.')
 if(c.exclusive)requireThat(!await one(db,"SELECT 1 FROM exploration_site_access WHERE site=$1 AND issuer_house=$2 AND person<>$3 AND kind='permit' AND revoked_at IS NULL",[c.site,c.house,p.id]),'concession-permis','Les autorisations existantes doivent être résolues avant une concession exclusive.')
 if(c.fee)await businessMove(db,a,id,'Droit de prospection temporaire',[{asset:'C',units:c.fee,from:personalAccount(p.id),to:houseAccount(c.house)}],{concession:ref})
 await db.query("UPDATE comptoir_concessions SET state='active',accepted_at=clock_timestamp(),valid_until=clock_timestamp()+days*interval '1 day' WHERE id=$1",[ref])
}
async function loan(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const op=f.operation
 if(op==='pret-proposer'){
  const borrower=await activeCounterparty(db,p.id,uuid(f.emprunteur)),principal=number(f.capital),repayment=number(f.remboursement,principal),cycle=await latestCycle(db)
  requireThat(cycle,'pret-cycle','Aucun cycle économique.')
  const due=number(f.echeance,cycle.number+1,cycle.number+12)
  await db.query('INSERT INTO comptoir_loans(id,lender,borrower,principal,repayment,due_cycle,terms) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,p.id,borrower.id,principal,repayment,due,field(f,'conditions',1000,false)])
  await notify(db,borrower.account,'Une proposition de prêt commercial vous attend.');return
 }
 const ref=uuid(f.pret),r=await one(db,'SELECT * FROM comptoir_loans WHERE id=$1 FOR UPDATE',[ref])
 requireThat(r&&[r.lender,r.borrower].includes(p.id),'pret-acces','Prêt privé.')
 if(op==='pret-annuler'||op==='pret-refuser'){
  requireThat(r.state==='offered'&&(op==='pret-annuler'?r.lender===p.id:r.borrower===p.id),'pret-etat','Proposition indisponible.')
  await db.query('UPDATE comptoir_loans SET state=$2 WHERE id=$1',[ref,op==='pret-annuler'?'cancelled':'refused']);return
 }
 if(op==='pret-accepter'){
  requireThat(r.state==='offered'&&r.borrower===p.id,'pret-etat','Proposition indisponible.')
  await activeCounterparty(db,p.id,r.lender)
  const cycle=await latestCycle(db);requireThat(cycle&&cycle.number<r.due_cycle,'pret-cycle','Cette échéance est déjà atteinte.')
  await businessMove(db,a,id,'Versement du prêt commercial',[{asset:'C',units:r.principal,from:personalAccount(r.lender),to:personalAccount(r.borrower)}],{loan:ref})
  await db.query("UPDATE comptoir_loans SET state='active' WHERE id=$1",[ref]);return
 }
 requireThat(op==='pret-rembourser'&&['active','defaulted'].includes(r.state)&&r.borrower===p.id,'pret-etat','Remboursement indisponible.')
 // A deceased lender's succession is supervised separately, not silently redirected.
 await activeCounterparty(db,p.id,r.lender)
 const paid=number(f.montant,1,r.repayment-r.paid)
 await businessMove(db,a,id,'Remboursement du prêt',[{asset:'C',units:paid,from:personalAccount(r.borrower),to:personalAccount(r.lender)}],{loan:ref})
 await db.query('INSERT INTO comptoir_loan_payments(id,loan,amount,actor) VALUES($1,$2,$3,$4)',[id,ref,paid,a.id])
 await db.query("UPDATE comptoir_loans SET paid=paid+$2,state=CASE WHEN paid+$2=repayment THEN 'paid' ELSE state END WHERE id=$1",[ref,paid])
}
export async function markOverdueLoans(db:Db){
 if(!(await one(db,"SELECT to_regclass('comptoir_loans') AS relation"))?.relation)return 0
 const c=await latestCycle(db)
 if(!c)return 0
 const ended=c.state==='publié'||new Date(c.ends).getTime()<=Date.now()
 const r=await db.query("UPDATE comptoir_loans SET state='defaulted' WHERE state='active' AND due_cycle<=$1",[c.number-(ended?0:1)])
 // No automatic debit: the borrower explicitly repays; default is recorded and never creates negative balance.
 return r.rowCount??0
}
async function will(db:Db,a:Actor,p:Awaited<ReturnType<typeof businessPerson>>,f:Fields,id:string){
 const prior=await latestWill(db,p.id),revision=number(f.revision,0,2147483646)
 requireThat(revision===(prior?.revision??0),'testament-version','Rechargez la dernière version de votre testament.')
 let legacies=[...(prior?.legacies??[])],note=prior?.note??''
 if(f.operation==='testament-note')note=field(f,'note',4000,false)
 else if(f.operation==='testament-retirer'){
  const line=uuid(f.legs);requireThat(legacies.some(x=>x.id===line),'testament-legs','Legs introuvable.')
  legacies=legacies.filter(x=>x.id!==line)
 }else if(f.operation==='testament-ajouter'){
  requireThat(legacies.length<40&&['credits','objet','parts'].includes(f.type),'testament-legs','Type de legs indisponible.')
  const beneficiary=await activeCounterparty(db,p.id,uuid(f.beneficiaire))
  const kind=f.type as Legacy['kind'],target=kind==='credits'?null:uuid(f.bien),units=kind==='objet'?1:number(f.quantite,1,kind==='parts'?10000:1000000)
  if(kind==='objet'){
   requireThat(await one(db,"SELECT 1 FROM possessions p WHERE id=$1 AND owner=$2 AND status='active' AND NOT EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=p.id AND a.state IN ('held','listed'))",[target,p.id])&&!legacies.some(x=>x.kind==='objet'&&x.target===target),'testament-bien','Choisissez un bien détenu et non déjà légué.')
  }else if(kind==='parts'){
   const share=await one(db,"SELECT m.shares FROM comptoir_company_members m JOIN comptoir_companies c ON c.id=m.company WHERE m.person=$1 AND m.company=$2 AND c.state='active'",[p.id,target])
   requireThat(share&&legacies.filter(x=>x.kind==='parts'&&x.target===target).reduce((s,x)=>s+x.units,0)+units<=share.shares,'testament-parts','Parts insuffisantes.')
  }
  legacies.push({id,kind,beneficiary:beneficiary.id,target,units})
 }else requireThat(false,'testament-action','Action inconnue.')
 await db.query('INSERT INTO comptoir_testaments(person,revision,legacies,note) VALUES($1,$2,$3::jsonb,$4)',[p.id,revision+1,JSON.stringify(legacies),note])
 // Never include private text, recipient or assets in the generic audit event.
 await audit(db,a.id,'testament-version',p.id,String(revision+1))
}
async function estateWill(db:Db,person:string){
 return one<{person:string;revision:number;legacies:Legacy[];note:string;review:string}>(db,'SELECT t.*,e.review FROM comptoir_estates e JOIN comptoir_testaments t ON (e.person,e.revision)=(t.person,t.revision) WHERE e.person=$1',[person])
}
async function estate(db:Db,a:Actor,f:Fields,id:string){
 const person=uuid(f.defunt)
 if(f.operation==='succession-ouvrir'){
  await permit(db,a,'régie')
  requireThat(await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[person]),'succession-deces','Le décès doit être reconnu.')
  const w=await latestWill(db,person),reason=field(f,'motif',1000)
  requireThat(w&&reason.length>=10&&w.revision===number(f.revision,1,2147483647),'succession-testament','Testament ou contrôle invalide.')
  requireThat(!await one(db,'SELECT 1 FROM comptoir_estates WHERE person=$1',[person]),'succession-etat','Succession déjà ouverte.')
  await db.query('INSERT INTO comptoir_estates(person,revision,opened_by,review) VALUES($1,$2,$3,$4)',[person,w.revision,a.id,reason])
  for(const beneficiary of new Set(w.legacies.map(x=>x.beneficiary))){
   const other=await profile(db,beneficiary)
   if(other)await notify(db,other.account,'Un legs vous est proposé dans votre registre successoral.')
  }
  return
 }
 const w=await estateWill(db,person),line=uuid(f.legs),legacy=w?.legacies.find(x=>x.id===line)
 requireThat(w&&legacy,'succession-legs','Legs indisponible.')
 if(f.operation==='succession-consentir'){
  const p=await businessPerson(db,a)
  requireThat(legacy.beneficiary===p.id&&['oui','non'].includes(f.choix),'succession-acces','Ce legs ne vous appartient pas.')
  requireThat(!await one(db,'SELECT 1 FROM comptoir_estate_settlements WHERE person=$1 AND line=$2',[person,line]),'succession-etat','Legs déjà réglé.')
  await db.query("INSERT INTO comptoir_estate_acceptances(person,line,beneficiary,choice) VALUES($1,$2,$3,$4) ON CONFLICT(person,line) DO UPDATE SET choice=excluded.choice,decided_at=statement_timestamp()",[person,line,p.id,f.choix==='oui']);return
 }
 await permit(db,a,'régie')
 requireThat(f.operation==='succession-executer','succession-action','Action inconnue.')
 const reason=field(f,'motif',1000)
 requireThat(reason.length>=10&&await one(db,'SELECT 1 FROM comptoir_estate_acceptances WHERE person=$1 AND line=$2 AND beneficiary=$3 AND choice',[person,line,legacy.beneficiary]),'succession-accord','Accord du bénéficiaire et motif requis.')
 requireThat(!await one(db,'SELECT 1 FROM comptoir_estate_settlements WHERE person=$1 AND line=$2',[person,line])&&await profile(db,legacy.beneficiary),'succession-etat','Legs déjà réglé ou bénéficiaire indisponible.')
 await expireCommerce(db)
 await expireCollective(db)
 await (await import('./comptoirs-financement')).expireCompanyFinance(db)
 requireThat(!await one(db,"SELECT 1 FROM comptoir_company_loans WHERE counterparty=$1 AND state IN ('active','defaulted')",[person]),'succession-engagement','Un prêt collectif doit être réglé avant le partage.')
 requireThat(!await one(db,"SELECT 1 FROM comptoir_loans WHERE (lender=$1 OR borrower=$1) AND state IN ('active','defaulted')",[person])&&!await one(db,"SELECT 1 FROM possession_trades WHERE (sender=$1 OR recipient=$1) AND state='ouverte'",[person]),'succession-engagement','Des engagements financiers ou offres restent à régler. La Régie doit les résoudre avant le partage.')
 requireThat(!await one(db,"SELECT 1 FROM possession_reservations r JOIN possessions i ON i.id=r.item WHERE i.owner=$1 AND r.state='active' AND NOT EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=i.id AND a.id=r.ref AND a.state IN ('held','listed'))",[person]),'succession-reserve','Des possessions sont encore réservées.')
 let result:Record<string,unknown>={kind:legacy.kind,units:legacy.units,target:legacy.target}
 if(legacy.kind==='credits'){
  await businessMove(db,a,id,'Exécution d’un legs en crédits',[{asset:'C',units:legacy.units,from:personalAccount(person),to:personalAccount(legacy.beneficiary)}],{estate:person,line})
 }else if(legacy.kind==='objet'){
  requireThat(legacy.target,'succession-bien','Référence absente.')
  const received=await transferEstatePossession(db,a,{ref:id,item:legacy.target,owner:person,recipient:legacy.beneficiary,reason})
  result={...result,received}
 }else{
  const c=await one(db,"SELECT * FROM comptoir_companies WHERE id=$1 AND state='active' FOR UPDATE",[legacy.target])
  const m=await one(db,'SELECT * FROM comptoir_company_members WHERE company=$1 AND person=$2',[legacy.target,person])
  requireThat(c&&m&&m.shares>=legacy.units&&!await one(db,"SELECT 1 FROM comptoir_company_votes WHERE company=$1 AND state='open' AND expires_at>clock_timestamp()",[legacy.target]),'succession-parts','Parts indisponibles ou scrutin en cours.')
  // The registrar verifies the statutes and the beneficiary explicitly consents. No office is inherited.
  if(m.shares===legacy.units)await db.query('DELETE FROM comptoir_company_members WHERE company=$1 AND person=$2',[legacy.target,person])
  else await db.query('UPDATE comptoir_company_members SET shares=shares-$3 WHERE company=$1 AND person=$2',[legacy.target,person,legacy.units])
  await db.query("INSERT INTO comptoir_company_members(company,person,shares,capital,role,consent) VALUES($1,$2,$3,0,'associé',true) ON CONFLICT(company,person) DO UPDATE SET shares=comptoir_company_members.shares+excluded.shares",[legacy.target,legacy.beneficiary,legacy.units])
  await db.query('UPDATE comptoir_companies SET revision=revision+1 WHERE id=$1',[legacy.target])
  await db.query("UPDATE comptoir_share_offers SET state='cancelled' WHERE company=$1 AND state='offered'",[legacy.target])
 }
 await db.query('INSERT INTO comptoir_estate_settlements(person,line,beneficiary,actor,reference,result,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',[person,line,legacy.beneficiary,a.id,id,result,reason])
 await audit(db,a.id,'succession-legs-execute',person,line)
 const beneficiary=await profile(db,legacy.beneficiary);if(beneficiary)await notify(db,beneficiary.account,'Un legs a été exécuté par la Régie.')
}
export async function patrimoineAction(db:Db,a:Actor,f:Fields){
 requireThat(await businessOpen(db),'affaires-ferme','Le registre civil est en recette.')
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','affaires-confirmation','Confirmez cette opération.')
  if(f.operation.startsWith('succession-'))return estate(db,a,f,id)
  const p=await businessPerson(db,a)
  if(f.operation.startsWith('concession-'))return concession(db,a,p,f,id)
  if(f.operation.startsWith('pret-')){await markOverdueLoans(db);return loan(db,a,p,f,id)}
  if(f.operation.startsWith('testament-'))return will(db,a,p,f,id)
  requireThat(false,'affaires-action','Action inconnue.')
 })
}
export async function patrimoineDesk(db:Db,a:Actor){
 const p=await businessPerson(db,a),w=await latestWill(db,p.id)
 const [sites,concessions,loans,items,shares,contacts,cycle,bequests]=await Promise.all([
  listExplorationSites(db,a),
  rows(db,"SELECT c.*,v.title,p.sheet->>'nom' explorer_name FROM comptoir_concessions c JOIN people p ON p.id=c.explorer JOIN LATERAL(SELECT title FROM exploration_site_versions WHERE site=c.site AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1)v ON true WHERE c.grantor=$1 OR c.explorer=$1 ORDER BY c.expires_at DESC",[p.id]),
  rows(db,"SELECT l.*,p.sheet->>'nom' lender_name,q.sheet->>'nom' borrower_name FROM comptoir_loans l JOIN people p ON p.id=l.lender JOIN people q ON q.id=l.borrower WHERE l.lender=$1 OR l.borrower=$1 ORDER BY l.created_at DESC",[p.id]),
  listPossessions(db,p.id),
  rows(db,"SELECT m.company id,c.name,m.shares FROM comptoir_company_members m JOIN comptoir_companies c ON c.id=m.company WHERE m.person=$1 AND c.state='active'",[p.id]),
  rows<{id:string;name:string;profession:string}>(db,"SELECT id,name,profession FROM pro_players pr WHERE id<>$1 AND (published OR house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=pr.account) OR (b.contact=$3 AND b.owner=pr.account)) ORDER BY name",[p.id,p.house,a.id]),
  latestCycle(db),
  rows(db,`SELECT e.person AS deceased,p.sheet->>'nom' deceased_name,l AS legacy,ac.choice,s.reference settled
  FROM comptoir_estates e JOIN comptoir_testaments t ON (e.person,e.revision)=(t.person,t.revision) JOIN people p ON p.id=e.person
  CROSS JOIN LATERAL jsonb_array_elements(t.legacies) l
  LEFT JOIN comptoir_estate_acceptances ac ON ac.person=e.person AND ac.line=(l->>'id')::uuid
  LEFT JOIN comptoir_estate_settlements s ON s.person=e.person AND s.line=(l->>'id')::uuid
  WHERE l->>'beneficiary'=$1`,[p.id])
 ])
 const manage=(await authority(db,a,p.house)).manage
 const eligibleSites=manage?await rows<{id:string;title:string}>(db,`SELECT s.id,v.title FROM exploration_sites s JOIN fiefs f ON f.id=s.fief
 JOIN LATERAL(SELECT * FROM exploration_site_versions WHERE site=s.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1)v ON true
 WHERE s.retired_at IS NULL AND f.holder=$1 AND f.controller=$1 AND v.protected AND v.visibility='public'`,[p.house]):[]
 return {p,w,sites:eligibleSites.filter(s=>sites.some(v=>v.id===s.id)),concessions,loans,items,shares,contacts,cycle,bequests}
}
export async function estateDesk(db:Db,a:Actor){
 await permit(db,a,'régie');requireThat(await businessOpen(db),'affaires-ferme','Le registre civil est fermé.')
 // Only deceased characters with a recognized death; never return a living character's will.
 const estates=await rows(db,`SELECT d.person,p.sheet->>'nom' name,w.revision,w.legacies,w.note,e.opened_at,e.review FROM aura_death_recognitions d JOIN people p ON p.id=d.person
 JOIN LATERAL(SELECT * FROM comptoir_testaments WHERE person=d.person ORDER BY revision DESC LIMIT 1)w ON true
 LEFT JOIN comptoir_estates e ON e.person=d.person ORDER BY d.recognized_at DESC`)
 return Promise.all(estates.map(async e=>({...e,person:String(e.person),name:String(e.name),revision:Number(e.revision),legacies:e.legacies as Legacy[],note:String(e.note),opened_at:e.opened_at as Date|null,acceptances:await rows(db,'SELECT * FROM comptoir_estate_acceptances WHERE person=$1',[e.person]),settlements:await rows(db,'SELECT * FROM comptoir_estate_settlements WHERE person=$1',[e.person])})))
}
