import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {companyFinanceAction} from '../lib/comptoirs-financement'
import {disputeAction,disputeDesk} from '../lib/comptoirs-arbitrages'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import pg from 'pg'
import {one,pool,transaction,type Fields} from '../lib/db'
import {migrate} from '../lib/setup'
import {available,checkBooks,personalAccount,post} from '../lib/economy-ledger'
import {configureIndividualModule,snapshotIndividualModules} from '../lib/individual-modules'
import {businessAction} from '../lib/comptoirs-business'
import {collectiveAction} from '../lib/comptoirs-collective'
import {creationsAction} from '../lib/comptoirs-creations'
import {companyWallet} from '../lib/comptoirs-business-rules'
import {possessionForOwner,reservePossession,releasePossession} from '../lib/possessions'
import {snapshot,restore} from '../lib/backup'
import {makeFixtureActor,type FixtureActor} from './campagne-terrestre'
import {startCluster,closeTestPool} from './cluster'

test('Comptoirs V6 : propriété collective, signature, trésorerie, cession et liquidation en base isolée',async()=>{
 const instance=await startCluster()
 Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:instance.url,OUTRECIEL_COMPTOIRS_V60:'1',OUTRECIEL_COMPTOIRS_AFFAIRES:'1',OUTRECIEL_V51_LEGAL:'0',OUTRECIEL_NEXUS_V1:'0'})
 const db=pool()
 try{
  await migrate()
  const founder=await makeFixtureActor('varkhan','Négociant de recette',['NEGOCE']),associate=await makeFixtureActor('varkhan','Associée de recette'),supplier=await makeFixtureActor('varkhan','Artisan de recette',['ATELIER']),customer=await makeFixtureActor('varkhan','Client de recette'),newMember=await makeFixtureActor('varkhan','Nouvel associé'),staff=await makeFixtureActor('varkhan','Régie de recette')
  staff.elevated=true
  await transaction(async c=>{
   await c.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
   await c.query("UPDATE people SET profession='NEGOCIANT',published=true WHERE id=$1",[founder.person])
   await c.query("UPDATE people SET profession='INGENIEUR_ARTISAN',published=true WHERE id=$1",[supplier.person])
   await c.query('UPDATE people SET published=true WHERE id=ANY($1::uuid[])',[[associate.person,customer.person,newMember.person]])
   await c.query("INSERT INTO eco_cycles(number,state,starts,ends) VALUES(1,'ouvert',now()-interval '1 hour',now()+interval '14 days')")
   await configureIndividualModule(c,staff,{module:'possessions',actif:'oui'})
   await snapshotIndividualModules(c,1)
   for(const p of [founder,associate,customer,newMember])await post(c,{id:'recette-comptoir/'+p.person,cycle:1,kind:'dotation',label:'Dotation de recette',detail:{person:p.person}},[{asset:'C',units:100,from:'source:recette',to:personalAccount(p.person)}])
  })
  const run=(who:FixtureActor,fn:typeof businessAction,f:Fields,reference=randomUUID())=>transaction(c=>fn(c,who,{...f,reference,confirmation:'oui'}))
  const company=randomUUID(),money=(p:FixtureActor)=>available(db,personalAccount(p.person),'C'),treasury=()=>available(db,companyWallet(company),'C')
  await run(founder,businessAction,{operation:'compagnie-creer',nom:'Routes de recette',statuts:'Les cessions sont librement consenties.',associe:associate.person,parts:'4000',apport:'30',apportAssocie:'20'},company)
  await assert.rejects(run(founder,businessAction,{operation:'compagnie-activer',compagnie:company}),/Tous les associés/)
  assert.equal(await money(founder),100)
  await run(associate,businessAction,{operation:'compagnie-consentir',compagnie:company,revision:'1',choix:'oui'})
  await run(founder,businessAction,{operation:'compagnie-activer',compagnie:company})
  assert.equal(await treasury(),50);assert.equal(await money(founder),70);assert.equal(await money(associate),80)
  const model=randomUUID(),item=randomUUID()
  await transaction(async c=>{
   await c.query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)',[model,staff.id])
   await c.query("INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,legal_status,transferable,published_at) VALUES($1,1,'Coffret de recette','prestige','Objet fictif','courante',false,'licite',true,statement_timestamp())",[model])
   await c.query("INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance,creator) VALUES($1,$2,1,false,$3,1,true,'Neuf','Atelier de recette',$3)",[item,model,founder.person])
  })
  const mark=randomUUID()
  await run(founder,creationsAction,{operation:'signature-proposer',objet:item,revision:'1',nom:'Le Serment',dedicace:'Pour la Concorde',commanditaire:customer.person},mark)
  await assert.rejects(run(newMember,creationsAction,{operation:'signature-accepter',offre:mark}),/commanditaire/)
  await run(customer,creationsAction,{operation:'signature-accepter',offre:mark})
  assert.equal((await possessionForOwner(db,founder.person,item))?.signature?.commissioner,'Client de recette')
  const asset=randomUUID(),give={operation:'collectif-apport',compagnie:company,objet:item}
  await run(founder,collectiveAction,give,asset)
  await run(founder,collectiveAction,give,asset)
  assert.equal(await possessionForOwner(db,founder.person,item),null)
  await assert.rejects(transaction(c=>releasePossession(c,{ref:asset,item,owner:founder.person,quantity:1})),/collectif/)
  await assert.rejects(db.query("UPDATE possessions SET status='destroyed' WHERE id=$1",[item]),/compagnie/)
  await assert.rejects(transaction(c=>reservePossession(c,{ref:randomUUID(),item,owner:founder.person,quantity:1})),/quantité/)
  // An active lot and its reserve must survive the ordinary backup/restore path.
  const copy=await snapshot(db),restored=await startCluster(),target=new pg.Pool({connectionString:restored.url})
  try{
   await target.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
   for(const migration of copy.migrations){await target.query(await readFile('migrations/'+migration,'utf8'));await target.query('INSERT INTO migrations(name) VALUES($1)',[migration])}
   await target.query("INSERT INTO campaign(kind) VALUES('test')")
   await restore(target,copy)
   assert.equal((await one(target,"SELECT state FROM comptoir_company_assets WHERE id=$1",[asset]))?.state,'held')
   assert.equal(await possessionForOwner(target,founder.person,item),null)
   assert.equal(await available(target,companyWallet(company),'C'),50)
  }finally{await closeTestPool(target);await restored.stop()}
  await assert.rejects(run(associate,collectiveAction,{operation:'collectif-vendre',compagnie:company,bien:asset,revision:'1',prix:'18'}),/mandat/)
  await run(founder,collectiveAction,{operation:'collectif-vendre',compagnie:company,bien:asset,revision:'1',prix:'18'})
  const sale=randomUUID(),purchase={operation:'collectif-acheter',compagnie:company,bien:asset,revision:'2',prix:'18'}
  await assert.rejects(run(customer,collectiveAction,{...purchase,prix:'17'}),/indisponible/)
  await run(customer,collectiveAction,purchase,sale)
  await run(customer,collectiveAction,purchase,sale)
  assert.equal(await money(customer),82);assert.equal(await treasury(),68)
  assert.equal((await possessionForOwner(db,customer.person,item))?.signature?.title,'Le Serment')
  assert.equal((await one(db,"SELECT state FROM possession_reservations WHERE ref=$1 AND item=$2",[asset,item]))?.state,'transferred')
  const purchased=randomUUID()
  await db.query("INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance) VALUES($1,$2,1,false,$3,1,true,'Neuf','Lot de recette')",[purchased,model,supplier.person])
  const offer=randomUUID()
  await run(supplier,collectiveAction,{operation:'collectif-proposer',compagnie:company,objet:purchased,prix:'12'},offer)
  await run(founder,collectiveAction,{operation:'collectif-accepter',compagnie:company,offre:offer,prix:'12'})
  assert.equal(await money(supplier),12);assert.equal(await treasury(),56)
  assert.equal(await possessionForOwner(db,supplier.person,purchased),null)
  // The collective asset does not depend on the personal custodian remaining active.
  await db.query("UPDATE people SET state='historique' WHERE id=$1",[supplier.person])
  await run(founder,collectiveAction,{operation:'collectif-vendre',compagnie:company,bien:offer,revision:'1',prix:'20'})
  await run(customer,collectiveAction,{operation:'collectif-acheter',compagnie:company,bien:offer,revision:'2',prix:'20'})
  assert.equal(await treasury(),76);assert.equal(await money(customer),62)
  assert.equal((await possessionForOwner(db,customer.person,purchased))?.id,purchased)
  const contract=randomUUID()
  const lot=randomUUID()
  await db.query("INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance) VALUES($1,$2,1,false,$3,1,true,'Neuf','Lot de livraison')",[lot,model,customer.person])
  const terms={operation:'approvisionnement-proposer',compagnie:company,fournisseur:customer.person,modele:model,quantite:'1',prix:'5',cycles:'2',debut:'1',partiel:'non',conditions:'Deux livraisons convenues.'}
  await assert.rejects(run(associate,companyFinanceAction,terms),/Direction ou achats/)
  await run(founder,companyFinanceAction,terms,contract)
  assert.equal(await treasury(),66)
  await run(customer,companyFinanceAction,{operation:'approvisionnement-accepter',compagnie:company,contrat:contract})
  const delivery=randomUUID()
  await run(customer,companyFinanceAction,{operation:'approvisionnement-livrer',compagnie:company,contrat:contract,objet:lot},delivery)
  assert.equal(await money(customer),67)
  assert.equal(await possessionForOwner(db,customer.person,lot),null)
  await assert.rejects(run(newMember,disputeAction,{operation:'litige-ouvrir',type:'contrat-collectif',dossier:contract,motif:'Une demande sans qualité.'}),/partie/)
  const dispute=randomUUID()
  await run(customer,disputeAction,{operation:'litige-ouvrir',type:'contrat-collectif',dossier:contract,motif:'Accord sur une clôture anticipée.'},dispute)
  assert.equal((await disputeDesk(db,newMember,false)).cases.length,0)
  assert.equal((await disputeDesk(db,customer,false)).cases.length,1)
  await run(staff,disputeAction,{operation:'litige-statuer',litige:dispute,decision:'cloture',preuves:'oui',motif:'Les parties ont signé la clôture du contrat.'})
  assert.equal(await treasury(),71)
  assert.equal((await one(db,'SELECT state FROM comptoir_company_supply WHERE id=$1',[contract]))?.state,'cancelled')
  await run(founder,collectiveAction,{operation:'collectif-vendre',compagnie:company,bien:delivery,revision:'1',prix:'5'})
  await run(newMember,collectiveAction,{operation:'collectif-acheter',compagnie:company,bien:delivery,revision:'2',prix:'5'})
  assert.equal(await treasury(),76)
  const loan=randomUUID()
  await run(founder,companyFinanceAction,{operation:'financement-proposer',compagnie:company,personnage:customer.person,emprunt:'oui',capital:'8',remboursement:'8',echeance:'2'},loan)
  await run(customer,companyFinanceAction,{operation:'financement-accepter',compagnie:company,pret:loan})
  assert.equal(await treasury(),84)
  await assert.rejects(run(founder,businessAction,{operation:'compagnie-proposition',compagnie:company,type:'distribution',montant:'1'}),/emprunts/)
  await assert.rejects(run(founder,businessAction,{operation:'compagnie-proposition',compagnie:company,type:'dissolution'}),/contrats et prêts/)
  await run(founder,companyFinanceAction,{operation:'financement-rembourser',compagnie:company,pret:loan,montant:'3'})
  await run(founder,companyFinanceAction,{operation:'financement-rembourser',compagnie:company,pret:loan,montant:'5'})
  assert.equal(await treasury(),76)
  assert.equal((await one(db,'SELECT state FROM comptoir_company_loans WHERE id=$1',[loan]))?.state,'paid')
  // Rebalance the two personal wallets through an ordinary voluntary transfer, for the remaining original assertions.
  await transaction(c=>post(c,{id:'recette-equilibre/'+company,cycle:1,kind:'recette',label:'Transfert volontaire de recette',detail:{}},[{asset:'C',units:5,from:personalAccount(customer.person),to:personalAccount(newMember.person)}]))
  assert.equal(await money(customer),62)
  assert.equal(await money(newMember),100)
  const cession=randomUUID()
  await run(founder,collectiveAction,{operation:'parts-proposer',compagnie:company,destinataire:newMember.person,parts:'1000',prix:'10'},cession)
  await assert.rejects(run(newMember,collectiveAction,{operation:'parts-accepter',compagnie:company,offre:cession,statuts:'non'}),/statuts/)
  await run(newMember,collectiveAction,{operation:'parts-accepter',compagnie:company,offre:cession,statuts:'oui'})
  assert.equal(await money(founder),80);assert.equal(await money(newMember),90)
  const roster=await one(db,'SELECT sum(shares)::int total FROM comptoir_company_members WHERE company=$1',[company])
  assert.equal(roster?.total,10000)
  const vote=randomUUID()
  await run(founder,businessAction,{operation:'compagnie-proposition',compagnie:company,type:'dissolution'},vote)
  await run(founder,businessAction,{operation:'compagnie-vote',compagnie:company,vote,choix:'oui'})
  assert.equal((await one(db,'SELECT state FROM comptoir_company_votes WHERE id=$1',[vote]))?.state,'open')
  await run(associate,businessAction,{operation:'compagnie-vote',compagnie:company,vote,choix:'oui'})
  assert.equal((await one(db,'SELECT state FROM comptoir_companies WHERE id=$1',[company]))?.state,'dissolved')
  assert.equal(await treasury(),0)
  assert.equal(await money(founder)+await money(associate)+await money(newMember)+await money(customer)+await money(supplier),400)
  await checkBooks(db,1)
 }finally{await closeTestPool(db);await instance.stop()}
})
