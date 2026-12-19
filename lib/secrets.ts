import {commercialMap,requireLocalPurchase} from './shop-location'
import {createHash,randomUUID} from 'node:crypto'
import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {available,economyTest,personalAccount,post} from './economy-ledger'
import {comptoirEnabled} from './comptoirs-rules'
import {accountLegalStatus} from './legal-access'
import {visitor,profile,mayContact} from './professional'
import {individualModule,requireIndividualModule} from './individual-modules'
import {mintSecretItem} from './possessions'
import {normalizeCoordinates,coordinateString,secretsFlag,ATTEMPT_LIMIT,ATTEMPT_WINDOW,remainingCopies} from './secrets-rules'
import {importSecrets} from './secrets-import'
export const secretId=(v:string|undefined)=>{requireThat(v&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v),'secrets-ref','Référence indisponible.');return v.toLowerCase()}
export const secretNumber=(v:string|undefined,min=1,max=1000000)=>{const x=Number(v);requireThat(v&&/^\d+$/.test(v)&&Number.isSafeInteger(x)&&x>=min&&x<=max,'secrets-montant','Montant ou quantité invalide.');return x}
export async function secretsOpen(db:Db){return secretsFlag()&&comptoirEnabled()&&await economyTest(db)}
async function requireOpen(db:Db){requireThat(await secretsOpen(db),'secrets-ferme','Les Secrets d’Outreciel sont en préparation.')}
async function eligibleSecretPerson(db:Db,a:Actor){
 const p=await visitor(db,a)
 const eligible=await accountLegalStatus(db,a.id)==='admis'&&!await one(db,'SELECT 1 FROM aura_wallets WHERE person=$1 AND closed_at IS NOT NULL',[p.id])&&!await one(db,'SELECT 1 FROM nexus_vitals WHERE person=$1 AND hp=0',[p.id])
 return eligible?p:null
}
export async function secretPerson(db:Db,a:Actor){
 await requireOpen(db)
 const p=await eligibleSecretPerson(db,a)
 requireThat(p,'secrets-acces','Un personnage actif est nécessaire.')
 return p
}
export async function secretContact(db:Db,person:string,other:string){
 const p=await profile(db,other)
 requireThat(p&&p.id!==person&&await mayContact(db,person,p.id)&&await accountLegalStatus(db,p.account)==='admis'&&!await one(db,'SELECT 1 FROM aura_wallets WHERE person=$1 AND closed_at IS NOT NULL',[p.id])&&!await one(db,'SELECT 1 FROM nexus_vitals WHERE person=$1 AND hp=0',[p.id]),'secrets-contact','Personnage indisponible.')
 return p
}
export async function secretOnce(db:Db,a:Actor,f:Fields,run:(id:string)=>Promise<string|void>){
 const id=secretId(f.reference)
 const fp=createHash('sha256').update(JSON.stringify(Object.entries(f).filter(([k])=>k!=='retour').sort(([x],[y])=>x.localeCompare(y)))).digest('hex')
 const old=await one(db,'SELECT actor,fingerprint,message FROM secrets_receipts WHERE id=$1',[id])
 requireThat(!old||old.actor===a.id&&old.fingerprint===fp,'secrets-ref','Référence déjà utilisée.')
 if(old)return String(old.message)
 const message=await run(id)||'Modification enregistrée.'
 await db.query('INSERT INTO secrets_receipts(id,actor,fingerprint,message) VALUES($1,$2,$3,$4)',[id,a.id,fp,message])
 return message
}
const eligibleWorld=`NOT atlas_visible_v51(d.world) AND NOT EXISTS(SELECT 1 FROM collective_discoveries_v51 x WHERE x.world=d.world AND x.published_at IS NOT NULL)`
export async function destinationPreflight(db:Db,id:string,strict=true){
 return !!await one(db,`SELECT 1 FROM secrets_destinations d JOIN fiefs f ON f.id=d.world
   WHERE d.id=$1 AND NOT d.reserve AND ${eligibleWorld}
   AND ($2=false OR NOT EXISTS(SELECT 1 FROM collective_discoveries_v51 x WHERE x.world=d.world))`,[id,strict])
}
export async function localize(db:Db,a:Actor,f:Fields,id:string,p:string){
 const c=normalizeCoordinates({sector:f.secteur||'',bearing:f.relevement||'',resonance:f.resonance||'',orbit:f.orbite||''})
 requireThat(c,'secrets-format','Les trois codes comportent quatre lettres ou chiffres et l’orbite deux chiffres de 01 à 99.')
 // Rate limiting is committed for negative results as well. Never log attempted coordinates.
 const clock=await one(db,'SELECT clock_timestamp() AS instant')
 const now=new Date(clock!.instant),old=await one(db,'SELECT * FROM secrets_attempts WHERE account=$1 FOR UPDATE',[a.id])
 const same=old&&now.getTime()-new Date(old.window_start).getTime()<ATTEMPT_WINDOW
 if(same&&old.count>=ATTEMPT_LIMIT)return 'Le terminal doit se recalibrer. Réessayez dans quelques minutes.'
 await db.query(`INSERT INTO secrets_attempts(account,window_start,count) VALUES($1,$2,$3)
 ON CONFLICT(account) DO UPDATE SET window_start=excluded.window_start,count=excluded.count`,[a.id,same?old.window_start:now,same?old.count+1:1])
 const d=await one(db,`SELECT d.id FROM secrets_destinations d WHERE d.state='active' AND NOT d.reserve AND d.sector=$1 AND d.bearing=$2 AND d.resonance=$3 AND d.orbit=$4 AND ${eligibleWorld}`,[c.sector,c.bearing,c.resonance,c.orbit])
 if(!d)return 'Aucune concordance stellaire.'
 await db.query('INSERT INTO secrets_localizations(id,person,destination) VALUES($1,$2,$3) ON CONFLICT(person,destination) DO NOTHING',[id,p,d.id])
 // This entry does not reveal the destination or another researcher's identity.
 return 'Concordance stellaire confirmée. Consultez vos localisations privées.'
}
async function capacity(db:Db,model:string){
 const o=await one(db,'SELECT cap FROM secrets_objects WHERE model=$1',[model]);requireThat(o,'secrets-stock','Référence inconnue.')
 const used=await one(db,`SELECT coalesce((SELECT sum(l.quantity) FROM secrets_lots l JOIN secrets_arrivals a ON a.id=l.arrival WHERE l.model=$1 AND a.state<>'cancelled'),0)::int allocated,
   (SELECT count(*)::int FROM secrets_issuances WHERE model=$1 AND lot IS NULL) granted`,[model])
 return remainingCopies(o.cap,used!.allocated,used!.granted)
}
async function ensureModelPublished(db:Db,model:string){
 const o=await one(db,'SELECT version,state FROM secrets_objects WHERE model=$1 FOR UPDATE',[model])
 requireThat(o?.state==='validated','secrets-objet','Validez la référence avant sa circulation.')
 requireThat(!await one(db,`SELECT 1 FROM secrets_object_indices oi JOIN secrets_mystery_indices mi ON (mi.clue,mi.version)=(oi.clue,oi.version)
 JOIN secrets_mysteries m ON m.id=mi.mystery JOIN secrets_destinations d ON d.id=m.destination
 WHERE oi.model=$1 AND (m.state<>'validated' OR d.state<>'active' OR NOT (${eligibleWorld}))`,[model]),'secrets-objet','Le mystère associé et sa destination doivent être actifs avant une nouvelle émission.')
 await db.query('UPDATE possession_model_versions SET published_at=statement_timestamp() WHERE model=$1 AND version=$2 AND published_at IS NULL',[model,o.version])
 return o.version as number
}
export async function releaseArrival(db:Db,a:Actor,id:string,scheduled=false){
 const r=await one(db,"SELECT * FROM secrets_arrivals WHERE id=$1 AND state='draft' FOR UPDATE",[id])
 requireThat(r&&(!scheduled||r.scheduled_at&&new Date(r.scheduled_at).getTime()<=Date.now()),'secrets-arrivage','Arrivage indisponible.')
 const lots=await rows(db,'SELECT * FROM secrets_lots WHERE arrival=$1',[id])
 requireThat(lots.length>0,'secrets-arrivage','Aucune marchandise préparée.')
 for(const l of lots){
  await capacity(db,l.model)
  await ensureModelPublished(db,l.model)

 }
 await db.query("UPDATE secrets_arrivals SET state='released',released_at=statement_timestamp() WHERE id=$1",[id])
 await audit(db,a.id,'secrets-arrivage',id,'Libération explicite des marchandises')
}
async function purchase(db:Db,a:Actor,p:string,f:Fields,id:string){
 const lot=secretId(f.lot),price=secretNumber(f.prix)
 requireThat(f.confirmation==='oui','secrets-achat','Confirmez le prix.')
 const {cycle}=await requireIndividualModule(db,'possessions')
 const l=await one(db,`SELECT l.*,o.version,s.name AS shop_name,v.name FROM secrets_lots l
 JOIN secrets_arrivals r ON r.id=l.arrival JOIN secrets_objects o ON o.model=l.model
 JOIN secrets_shops s ON s.id=l.shop JOIN possession_model_versions v ON (v.model,v.version)=(o.model,o.version)
 WHERE l.id=$1 AND r.state='released' AND o.state='validated' AND l.sold<l.quantity AND v.published_at IS NOT NULL FOR UPDATE OF l`,[lot])
 requireThat(l&&l.price===price,'secrets-achat','Offre indisponible ou prix modifié.')
 await requireLocalPurchase(db,p,[l.shop])
 requireThat(!await one(db,'SELECT 1 FROM secrets_issuances WHERE arrival=$1 AND buyer=$2 AND model=$3',[l.arrival,p,l.model]),'secrets-achat','Vous avez déjà acquis cette référence lors de cet arrivage.')
 const wallet=personalAccount(p)
 requireThat(await available(db,wallet,'C')>=price,'secrets-solde','Crédits disponibles insuffisants.')
 await post(db,{id:'secrets/achat/'+id,cycle,kind:'secrets-achat',actor:a.id,label:'Achat dans une échoppe',detail:{lot,buyer:p,price}},[{asset:'C',units:price,from:wallet,to:'imperium:comptoirs'}])
 const item=randomUUID()
 await mintSecretItem(db,{id:item,model:l.model,version:l.version,person:p,reference:id,provenance:l.shop_name})
 await db.query('INSERT INTO secrets_issuances(id,item,model,buyer,actor,lot,arrival,price) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,item,l.model,p,a.id,lot,l.arrival,price])
 await db.query('UPDATE secrets_lots SET sold=sold+1 WHERE id=$1',[lot])
 return 'Votre acquisition a rejoint vos possessions.'
}
const ownership=`p.owner=$1 AND p.status='active' AND p.identified AND NOT EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=p.id AND a.state IN ('held','listed'))`
async function capture(db:Db,p:string,f:Fields,id:string){
 const item=secretId(f.objet),clue=secretId(f.indice),version=secretNumber(f.version,1,10000)
 const c=await one(db,`SELECT v.title,v.body FROM possessions p JOIN secrets_object_indices o ON o.model=p.model
 JOIN secrets_index_versions v ON (v.clue,v.version)=(o.clue,o.version)
 JOIN secrets_issuances issue ON issue.item=p.id
 WHERE ${ownership} AND p.id=$2 AND o.clue=$3 AND o.version=$4`,[p,item,clue,version])
 requireThat(c,'secrets-indice','Cette inscription n’est pas accessible.')
 await db.query('INSERT INTO secrets_notes(id,owner,title,body,clue,clue_version) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner,clue,clue_version) WHERE clue IS NOT NULL DO NOTHING',[id,p,c.title,c.body,clue,version])
 return 'Transcription conservée dans votre carnet.'
}
async function regie(db:Db,a:Actor,f:Fields,id:string){
 await permit(db,a,'régie')
 switch(f.operation){
 case 'importer': await importSecrets(db,a,field(f,'dossier',500000));return 'Dossier importé en brouillon. Rien n’a été mis en circulation.'
 case 'valider-mystere':{
  const m=await one(db,"SELECT * FROM secrets_mysteries WHERE id=$1 AND state='draft'",[secretId(f.mystere)])
  requireThat(m&&await one(db,`SELECT 1 FROM secrets_mystery_indices mi JOIN secrets_index_versions v ON (v.clue,v.version)=(mi.clue,mi.version) WHERE mi.mystery=$1 HAVING count(*)>0 AND bool_and(btrim(v.fallback)<>'')`,[m.id]),'secrets-mystere','Chaque indice doit avoir une piste de secours.')
  requireThat(f.preuves==='oui','secrets-mystere','Confirmez la vérification humaine de la solution.')
  await db.query("UPDATE secrets_mysteries SET state='validated' WHERE id=$1",[m.id])
  await audit(db,a.id,'secrets-valider-mystere',m.id);return
 }
 case 'activer-destination':{
  const d=secretId(f.destination)
  requireThat(f.preuves==='oui'&&await destinationPreflight(db,d)&&await one(db,"SELECT 1 FROM secrets_mysteries WHERE destination=$1 AND state='validated'",[d]),'secrets-destination','Destination non disponible ou mystère non validé.')
  await db.query("UPDATE secrets_destinations SET state='active' WHERE id=$1 AND state IN ('draft','paused')",[d]);await audit(db,a.id,'secrets-activer',d);return
 }
 case 'suspendre-destination':{
  const d=secretId(f.destination);await db.query("UPDATE secrets_destinations SET state='paused' WHERE id=$1 AND state='active'",[d]);await audit(db,a.id,'secrets-suspendre',d);return
 }
 case 'valider-objet':{
  const model=secretId(f.modele)
  requireThat(await one(db,'SELECT 1 FROM secrets_object_indices WHERE model=$1',[model]),'secrets-objet','Inspection manquante.')
  await db.query("UPDATE secrets_objects SET state='validated' WHERE model=$1 AND state='draft'",[model]);await audit(db,a.id,'secrets-valider-objet',model);return
 }
 case 'programmer-arrivage':{
  const date=field(f,'date',40),when=new Date(date)
  requireThat(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(date)&&Number.isFinite(when.getTime())&&when.getTime()>Date.now(),'secrets-date','Indiquez une date future ISO avec décalage horaire (ex. 2027-01-15T18:00+01:00).')
  const ref=secretId(f.arrivage)
  requireThat(await one(db,"UPDATE secrets_arrivals SET scheduled_at=$2,scheduled_by=$3 WHERE id=$1 AND state='draft' RETURNING id",[ref,when,a.id]),'secrets-arrivage','Arrivage indisponible.')
  await audit(db,a.id,'secrets-programmer',ref);return
 }
 case 'liberer-arrivage': await releaseArrival(db,a,secretId(f.arrivage));return
 case 'fermer-arrivage':{
  const ref=secretId(f.arrivage);await db.query("UPDATE secrets_arrivals SET state=CASE WHEN state='draft' THEN 'cancelled' ELSE 'closed' END WHERE id=$1 AND state IN ('draft','released')",[ref]);await audit(db,a.id,'secrets-fermer-arrivage',ref);return
 }
 case 'ajuster-plafond':{
  const model=secretId(f.modele),cap=secretNumber(f.quantite,1,1000),reason=field(f,'motif',1000)
  const o=await one(db,'SELECT cap FROM secrets_objects WHERE model=$1',[model]);requireThat(o&&cap>=o.cap-await capacity(db,model),'secrets-stock','Le plafond ne peut pas être inférieur aux copies déjà engagées.')
  await db.query('UPDATE secrets_objects SET cap=$2 WHERE model=$1',[model,cap]);await audit(db,a.id,'secrets-plafond',model,reason);return
 }
 case 'attribuer-reserve':{
  const model=secretId(f.modele),person=secretId(f.personnage),reason=field(f,'motif',1000)
  requireThat(await capacity(db,model)>0&&await profile(db,person),'secrets-stock','Réserve ou destinataire indisponible.')
  const version=await ensureModelPublished(db,model),item=randomUUID()
  await mintSecretItem(db,{id:item,model,version,person,reference:id,provenance:'Attribution de Régie'})
  await db.query('INSERT INTO secrets_issuances(id,item,model,buyer,actor,price,reason) VALUES($1,$2,$3,$4,$5,0,$6)',[id,item,model,person,a.id,reason])
  await audit(db,a.id,'secrets-reserve',item);return
 }
 default:requireThat(false,'secrets-action','Action inconnue.')
 }
}
export async function secretsAction(db:Db,a:Actor,f:Fields){
 await requireOpen(db)
 return secretOnce(db,a,f,async id=>{
  if(['importer','valider-mystere','activer-destination','suspendre-destination','valider-objet','liberer-arrivage','programmer-arrivage','fermer-arrivage','ajuster-plafond','attribuer-reserve'].includes(f.operation))return regie(db,a,f,id)
  if(['expedition-preparer','indice-attribuer','gazette-moderer'].includes(f.operation))return (await import('./secrets-social')).researchAction(db,a,f,id)
  const p=await secretPerson(db,a)
  switch(f.operation){
  case 'localiser':return localize(db,a,f,id,p.id)
  case 'acheter':return purchase(db,a,p.id,f,id)
  case 'transcrire':return capture(db,p.id,f,id)
  case 'noter':await db.query('INSERT INTO secrets_notes(id,owner,title,body) VALUES($1,$2,$3,$4)',[id,p.id,field(f,'titre',140),field(f,'texte',12000)]);return
  default:return (await import('./secrets-social')).researchAction(db,a,f,id)
  }
 })
}
// Seules les données commerciales sont utilisées dans les boutiques.
async function shopListings(db:Db,person:string){
 const [shops,offers]=await Promise.all([
  rows<{id:string;name:string;proprietor:string;location:string;specialty:string;biography:string;motto:string}>(db,`SELECT s.id,s.name,s.proprietor,CASE WHEN a.shop IS NULL THEN s.location
    ELSE coalesce(nullif(e.name,''),f.name)||' · '||f.system_name END AS location,s.specialty,s.biography,s.motto
    FROM secrets_shops s LEFT JOIN comptoir_addresses a ON a.shop=s.id::text LEFT JOIN fiefs f ON f.id=a.world
    LEFT JOIN world_editions e ON e.fief=a.world AND e.status='publié' ORDER BY s.name`),
  rows<{id:string;shop:string;model:string;price:number;name:string;description:string;illustration:string|null;acquired:boolean}>(db,`SELECT l.id,l.shop,l.model,l.price,v.name,v.description,v.illustration,
   EXISTS(SELECT 1 FROM secrets_issuances i WHERE i.arrival=l.arrival AND i.buyer=$1 AND i.model=l.model) acquired
   FROM secrets_lots l JOIN secrets_arrivals r ON r.id=l.arrival JOIN secrets_objects o ON o.model=l.model JOIN possession_model_versions v ON (v.model,v.version)=(o.model,o.version)
   WHERE r.state='released' AND o.state='validated' AND l.sold<l.quantity AND v.published_at IS NOT NULL ORDER BY v.name,l.id`,[person]),
 ])
 const geo=await commercialMap(db,person)
 return {shops,offers:offers.filter(o=>geo.canEnter(o.shop))}
}
export async function secretStorefront(db:Db,a:Actor){
 if(!await secretsOpen(db))return null
 const p=await eligibleSecretPerson(db,a)
 return p?shopListings(db,p.id):null
}
export async function secretsDesk(db:Db,a:Actor){
 const p=await secretPerson(db,a)
 const [{shops,offers},items,notes,locations,credits,trading]=await Promise.all([
  shopListings(db,p.id),
  rows(db,`SELECT p.id item,v.name,v.illustration,o.clue,o.version,c.title,c.body FROM possessions p JOIN secrets_issuances i ON i.item=p.id
   JOIN possession_model_versions v ON (v.model,v.version)=(p.model,p.model_version)
   JOIN secrets_object_indices o ON o.model=p.model JOIN secrets_index_versions c ON (c.clue,c.version)=(o.clue,o.version)
   WHERE ${ownership} ORDER BY v.name,p.id,c.title`,[p.id]),
  rows(db,'SELECT n.id,n.title,n.body,n.created_at,c.art,c.image FROM secrets_notes n LEFT JOIN story_finds f ON f.note=n.id LEFT JOIN story_clues c ON c.id=f.clue WHERE n.owner=$1 ORDER BY n.created_at DESC,n.id',[p.id]),
  rows(db,`SELECT l.id,d.sector,d.bearing,d.resonance,d.orbit,l.created_at,
    CASE WHEN ${eligibleWorld} AND d.state='active' THEN 'localisé' ELSE 'archivé' END status
    FROM secrets_localizations l JOIN secrets_destinations d ON d.id=l.destination WHERE l.person=$1 ORDER BY l.created_at DESC`,[p.id]),
  available(db,personalAccount(p.id),'C'),individualModule(db,'possessions')
 ])
 return {person:p.id,shops,offers,items,notes,locations,credits,trading:!!trading}
}
export async function secretsOfficeDesk(db:Db,a:Actor){
 await requireOpen(db);await permit(db,a,'régie')
 const [destinations,mysteries,objects,arrivals,dispersion,locations,people,clues,shops]=await Promise.all([
  rows(db,`SELECT d.*,f.name,f.system_name,${eligibleWorld} AS eligible FROM secrets_destinations d JOIN fiefs f ON f.id=d.world ORDER BY d.ref`),
  rows(db,'SELECT m.*,d.ref destination_ref FROM secrets_mysteries m JOIN secrets_destinations d ON d.id=m.destination ORDER BY m.ref'),
  rows(db,`SELECT o.*,v.name,coalesce((SELECT sum(l.quantity) FROM secrets_lots l JOIN secrets_arrivals a ON a.id=l.arrival WHERE l.model=o.model AND a.state<>'cancelled'),0)::int allocated,
  (SELECT count(*)::int FROM secrets_issuances WHERE model=o.model AND lot IS NULL) granted FROM secrets_objects o JOIN possession_model_versions v ON (v.model,v.version)=(o.model,o.version) ORDER BY o.ref`),
  rows(db,`SELECT a.*,coalesce((SELECT sum(l.quantity) FROM secrets_lots l WHERE l.arrival=a.id),0)::int quantity,
   coalesce((SELECT sum(l.sold) FROM secrets_lots l WHERE l.arrival=a.id),0)::int sold FROM secrets_arrivals a ORDER BY a.ref`),
  rows(db,`SELECT o.ref,v.name,i.item,p.status,coalesce(h.sheet->>'nom','Personnage') holder,c.name company FROM secrets_issuances i JOIN secrets_objects o ON o.model=i.model JOIN possessions p ON p.id=i.item JOIN people h ON h.id=p.owner JOIN possession_model_versions v ON (v.model,v.version)=(p.model,p.model_version) LEFT JOIN comptoir_company_assets asset ON asset.item=p.id AND asset.state IN ('held','listed') LEFT JOIN comptoir_companies c ON c.id=asset.company ORDER BY o.ref,i.created_at`),
  rows(db,'SELECT d.ref,p.sheet->>\'nom\' person,l.created_at FROM secrets_localizations l JOIN secrets_destinations d ON d.id=l.destination JOIN people p ON p.id=l.person ORDER BY l.created_at DESC'),
  rows<{id:string;name:string}>(db,'SELECT id,name FROM pro_players ORDER BY name'),
  rows(db,'SELECT i.id,i.ref,v.version,v.title,v.body,v.analysis,v.fallback FROM secrets_indices i JOIN secrets_index_versions v ON v.clue=i.id ORDER BY i.ref,v.version'),
  rows(db,'SELECT * FROM secrets_shops ORDER BY name')
 ])
 return {destinations,mysteries,objects,arrivals,dispersion,locations,people,clues,shops}
}

// Called only by the existing maintenance command in a serialised transaction.
// Scheduling requires explicit Régie authorization. A blocked arrival stays a draft.
export async function releaseScheduledSecrets(db:Db){
 if(!await secretsOpen(db))return 0
 const due=await rows<{id:string;scheduled_by:string}>(db,`SELECT r.id,r.scheduled_by FROM secrets_arrivals r JOIN accounts a ON a.id=r.scheduled_by
 WHERE r.state='draft' AND r.scheduled_at<=statement_timestamp() AND a.verified AND NOT a.suspended
 AND EXISTS(SELECT 1 FROM mandates m WHERE m.account=a.id AND m.role='régie' AND m.scope='') ORDER BY r.scheduled_at,r.id`)
 let count=0
 for(const r of due){
  await db.query('SAVEPOINT secrets_arrival')
  try{await releaseArrival(db,{id:r.scheduled_by,elevated:true},r.id,true);await db.query('RELEASE SAVEPOINT secrets_arrival');count++}
  catch{await db.query('ROLLBACK TO SAVEPOINT secrets_arrival');await db.query('RELEASE SAVEPOINT secrets_arrival')}
 }
 return count
}
