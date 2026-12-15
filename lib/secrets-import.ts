import {randomUUID} from 'node:crypto'
import {secretObjectArt} from './secrets-art'
import {audit,one,permit,requireThat,rows,type Actor,type Db} from './db'
import {families,difficulties,normalizeCoordinates} from './secrets-rules'
type RecordValue=Record<string,unknown>
const object=(x:unknown):RecordValue=>{requireThat(x!==null&&typeof x==='object'&&!Array.isArray(x),'secrets-import','Objet JSON attendu.');return x as RecordValue}
const array=(x:unknown,max:number):unknown[]=>{requireThat(Array.isArray(x)&&x.length<=max,'secrets-import','Liste invalide ou trop longue.');return x}
const str=(x:unknown,max=4000,optional=false):string=>{requireThat(typeof x==='string'&&x.length<=max&&(optional||!!x.trim()),'secrets-import','Texte absent ou trop long.');return x.trim()}
const ref=(x:unknown)=>{const s=str(x,80);requireThat(/^[A-Za-z0-9_-]+$/.test(s),'secrets-import','Référence interne invalide.');return s}
const n=(x:unknown,min:number,max:number)=>{requireThat(typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max,'secrets-import','Nombre invalide.');return x}
const bool=(x:unknown)=>{requireThat(typeof x==='boolean','secrets-import','Booléen attendu.');return x}
const lookup=async(db:Db,table:string,key:string)=>{
 // table is selected exclusively by the caller, never by imported JSON.
 const row=await one(db,'SELECT * FROM '+table+' WHERE ref=$1',[key])
 requireThat(row,'secrets-import','Une référence du dossier n’existe pas : '+key);return row
}
export async function importSecrets(db:Db,a:Actor,raw:string){
 await permit(db,a,'régie')
 requireThat(raw.length<=500000,'secrets-import','Import limité à 500 000 caractères.')
 let data:unknown
 try{data=JSON.parse(raw)}catch{requireThat(false,'secrets-import','Le document JSON est invalide.')}
 const root=object(data)
 requireThat(root.schema==='outreciel-secrets-v61','secrets-import','Format de dossier non reconnu.')
 // Imports are deliberately append-only; existing public content and clues cannot be silently rewritten.
 for(const value of array(root.destinations??[],150)){
  const d=object(value),key=ref(d.ref),world=str(d.world,120),reserve=bool(d.reserve)
  const c=normalizeCoordinates({sector:str(d.sector,4),bearing:str(d.bearing,4),resonance:str(d.resonance,4),orbit:str(d.orbit,2)})
  requireThat(c,'secrets-import','Coordonnées invalides : '+key)
  const f=await one(db,'SELECT f.id,coalesce(p.origin,f.system_name) system_name FROM fiefs f LEFT JOIN marches_places p ON p.world=f.id WHERE f.id=$1',[world])
  requireThat(f,'secrets-import','Destination canonique absente : '+key)
  requireThat(!await one(db,`SELECT 1 FROM secrets_destinations d JOIN fiefs w ON w.id=d.world LEFT JOIN marches_places p ON p.world=w.id
    WHERE d.world=$1 OR d.ref=$2 OR d.resonance=$5 OR (coalesce(p.origin,w.system_name)=$3 AND (d.sector<>$4 OR d.bearing<>$6 OR d.orbit=$7))
    OR (coalesce(p.origin,w.system_name)<>$3 AND d.sector=$4 AND d.bearing=$6)`,[world,key,f.system_name,c.sector,c.resonance,c.bearing,c.orbit]),'secrets-import','Adresse, monde ou référence en conflit : '+key)
  await db.query('INSERT INTO secrets_destinations(id,ref,world,sector,bearing,resonance,orbit,reserve) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),key,world,c.sector,c.bearing,c.resonance,c.orbit,reserve])
 }
 for(const value of array(root.shops??[],50)){
  const s=object(value)
  await db.query('INSERT INTO secrets_shops(id,ref,name,proprietor,location,specialty,biography,motto) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),ref(s.ref),str(s.name,140),str(s.proprietor,140),str(s.location,120),str(s.specialty,500),str(s.biography,1500),str(s.motto,300)])
 }
 for(const value of array(root.indices??[],1500)){
  const i=object(value),key=ref(i.ref),version=n(i.version??1,1,10000)
  let c=await one(db,'SELECT * FROM secrets_indices WHERE ref=$1',[key])
  if(!c){
   requireThat(version===1,'secrets-import','Un nouvel indice commence à la version 1.')
   c=(await one(db,'INSERT INTO secrets_indices(id,ref) VALUES($1,$2) RETURNING id',[randomUUID(),key]))!
  }else{
   const current=await one(db,'SELECT max(version) AS version FROM secrets_index_versions WHERE clue=$1',[c.id])
   requireThat(version===Number(current?.version)+1,'secrets-import','Version d’indice non consécutive : '+key)
  }
  await db.query('INSERT INTO secrets_index_versions(clue,version,title,body,analysis,fallback) VALUES($1,$2,$3,$4,$5,$6)',[c.id,version,str(i.title,140),str(i.body,12000),str(i.analysis??'',4000,true),str(i.fallback??'',4000,true)])
 }
 async function linkClues(values:unknown,run:(clue:string,version:number)=>Promise<void>){
  const list=array(values,50);requireThat(list.length>0,'secrets-import','Au moins un document est requis.')
  const seen=new Set<string>()
  for(const entry of list){
   const x=object(entry),key=ref(x.ref),version=n(x.version??1,1,10000),clue=await lookup(db,'secrets_indices',key)
   requireThat(!seen.has(key+'/'+version)&&await one(db,'SELECT 1 FROM secrets_index_versions WHERE clue=$1 AND version=$2',[clue.id,version]),'secrets-import','Document absent ou répété.')
   seen.add(key+'/'+version);await run(clue.id,version)
  }
 }
 for(const value of array(root.mysteries??[],150)){
  const m=object(value),key=ref(m.ref),d=await lookup(db,'secrets_destinations',ref(m.destination)),family=str(m.family,60),difficulty=str(m.difficulty,60),id=randomUUID()
  requireThat(families.some(x=>x===family)&&difficulties.some(x=>x===difficulty)&&!d.reserve,'secrets-import','Famille, difficulté ou destination invalide.')
  await db.query('INSERT INTO secrets_mysteries(id,ref,destination,title,family,difficulty,solution,links,adventure) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,key,d.id,str(m.title,140),family,difficulty,str(m.solution,16000),str(m.links,6000),str(m.adventure,12000)])
  await linkClues(m.indices,async(clue,version)=>{await db.query('INSERT INTO secrets_mystery_indices VALUES($1,$2,$3)',[id,clue,version])})
 }
 for(const value of array(root.objects??[],1000)){
  const o=object(value),key=ref(o.ref),id=randomUUID(),name=str(o.name,140),description=str(o.description,2500)
  requireThat(!await one(db,'SELECT 1 FROM possession_model_versions WHERE lower(name)=lower($1)',[name]),'secrets-import','Modèle homonyme à rapprocher : '+key)
  await db.query('INSERT INTO possession_models(id,created_by) VALUES($1,$2)',[id,a.id])
  await db.query("INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,legal_status,transferable,effects,illustration) VALUES($1,1,$2,'inconnu',$3,'Curiosité',false,'licite',true,'',$4)",[id,name,description,secretObjectArt(name)])
  await db.query('INSERT INTO secrets_objects(model,ref,version,cap) VALUES($1,$2,1,$3)',[id,key,n(o.cap,1,1000)])
  await linkClues(o.indices,async(clue,version)=>{await db.query('INSERT INTO secrets_object_indices VALUES($1,$2,$3)',[id,clue,version])})
 }
 for(const value of array(root.arrivals??[],150)){
  const a=object(value),id=randomUUID(),key=ref(a.ref)
  const scheduled=a.scheduledAt==null?null:new Date(str(a.scheduledAt,40))
  requireThat(!scheduled||Number.isFinite(scheduled.getTime()),'secrets-import','Date d’arrivage invalide.')
  await db.query('INSERT INTO secrets_arrivals(id,ref,title,notice,scheduled_at) VALUES($1,$2,$3,$4,$5)',[id,key,str(a.title,140),str(a.notice??'',2000,true),scheduled])
  for(const value of array(a.lots,1000)){
   const l=object(value),s=await lookup(db,'secrets_shops',ref(l.shop)),o=await lookup(db,'secrets_objects',ref(l.object))
   const quantity=n(l.quantity,1,1000),price=n(l.price,1,1000000)
   const usage=await one(db,`SELECT coalesce((SELECT sum(l.quantity) FROM secrets_lots l JOIN secrets_arrivals a ON a.id=l.arrival WHERE l.model=$1 AND a.state<>'cancelled'),0)::int+
    (SELECT count(*)::int FROM secrets_issuances WHERE model=$1 AND lot IS NULL) used`,[o.model])
   requireThat(Number(usage?.used)+quantity<=o.cap,'secrets-stock','Plafond de copies dépassé : '+o.ref)
   await db.query('INSERT INTO secrets_lots(id,arrival,shop,model,price,quantity) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),id,s.id,o.model,price,quantity])
  }
 }
 await audit(db,a.id,'secrets-import','v61','Import privé de nouveaux brouillons')
}
