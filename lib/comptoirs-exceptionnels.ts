import {audit,field,notify,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {personalAccount} from './economy-ledger'
import {profile} from './professional'
import {publicWorlds} from './atlas'
import {explorationSiteAction} from './exploration-sites'
import {mintComptoirRing} from './possessions'
import {businessOpen,businessPerson,businessOnce,businessMove,businessUuid as uuid,businessNumber as number} from './comptoirs-business'
import {itemByNumber,modelId} from './comptoirs-rules'
const sites:[number,string][]=[[28,'ilyne'],[29,'lumea'],[30,'meros'],[31,'clairval'],[32,'caldris'],[33,'ostel'],[34,'selas'],[35,'caldris'],[36,'ilyne'],[37,'vespera'],[38,'sepale'],[39,'velune'],[40,'ronce'],[41,'dravenn'],[42,'ostel'],[45,'ronce'],[47,'nacrel'],[48,'tessyr'],[49,'ronce']]
const siteId=(n:number)=>'6c060002-0000-4000-8000-'+n.toString(16).padStart(12,'0')
async function drafts(db:Db,a:Actor){
 await permit(db,a,'régie')
 requireThat(Number((await one(db,'SELECT count(*) n FROM comptoir_v60_refs'))?.n??0)===50,'comptoir-sites','Importez d’abord le catalogue.')
 const worlds=new Set((await publicWorlds(db)).map(w=>w.id))
 for(const [n,world] of sites){
  if(!worlds.has(world)||await one(db,'SELECT 1 FROM comptoir_site_drafts WHERE number=$1',[n]))continue
  const c=itemByNumber(n)!,id=siteId(n),rare=c.rarity==='Rare',common=c.rarity==='Commun',qty=rare?'1':common?'3':'2'
  requireThat(!await one(db,'SELECT 1 FROM exploration_sites WHERE id=$1',[id]),'comptoir-sites','Identifiant de site déjà utilisé.')
  await explorationSiteAction(db,a,{operation:'préparer',site:id,monde:world,version:'0',revision:'0',titre:'Prospection · '+c.name,
   description:'Brouillon de collecte V6.0. Vérifier la provenance, l’accès et le récit local avant publication.',visibilite:'public',protege:rare?'oui':'non',capacite:rare?'2':common?'8':'4',
   etape1:'Les relevés signalent la présence possible de '+c.name+'. Comment abordez-vous ce site ?',choix1a:'Consulter les guides locaux',issue1a:'Vous recueillez les indications et vérifiez les usages du lieu.',choix1b:'Consulter les relevés existants',issue1b:'Vous comparez les anciennes notes et les observations récentes.',
   etape2:'Votre prospection a permis de reconnaître un spécimen. Quelle suite donnez-vous à l’observation ?',choix2a:'Prélever le lot autorisé',issue2a:'Le prélèvement prévu est inscrit dans votre inventaire.',modele2a:modelId(n)+'/1',quantite2a:qty,choix2b:'Consigner sans prélever',issue2b:'Vous conservez les observations sans retirer de ressource.'})
  await db.query('INSERT INTO comptoir_site_drafts(number,site,created_by) VALUES($1,$2,$3)',[n,id,a.id])
 }
}
async function availableSlot(db:Db,slot:number){
 const r=await one(db,'SELECT * FROM comptoir_v60_rings WHERE slot=$1 FOR UPDATE',[slot])
 requireThat(r&&!r.item,'anneau-slot','Cet emplacement n’est pas disponible.')
 return r
}
async function qualifyRecipient(db:Db,person:string,mustBeNoble:boolean){
 const p=await profile(db,person)
 requireThat(p&&(!mustBeNoble||await one(db,"SELECT 1 FROM nobility_recognitions WHERE person=$1 AND status='ACTIVE'",[person])),'anneau-personnage','Personnage actif'+(mustBeNoble?' et noble reconnu':'')+' requis.')
 return p
}
async function register(db:Db,slot:number,item:string,title:string,evidence:string,registrar:string,offer:string|null){
 await db.query('UPDATE comptoir_v60_rings SET item=$2 WHERE slot=$1 AND item IS NULL',[slot,item])
 await db.query('INSERT INTO comptoir_ring_events(slot,item,title,evidence,registrar,offer) VALUES($1,$2,$3,$4,$5,$6)',[slot,item,title,evidence,registrar,offer])
}
export async function exceptionalAction(db:Db,a:Actor,f:Fields){
 requireThat(await businessOpen(db),'affaires-ferme','Le registre exceptionnel est en recette.')
 await businessOnce(db,a,f,async id=>{
  requireThat(f.confirmation==='oui','affaires-confirmation','Confirmez cette opération exceptionnelle.')
  if(f.operation==='sites-brouillons')return drafts(db,a)
  if(['anneau-accepter','anneau-refuser'].includes(f.operation)){
   const p=await businessPerson(db,a),offer=uuid(f.offre)
   const r=await one(db,"SELECT * FROM comptoir_ring_offers WHERE id=$1 AND buyer=$2 AND state='offered' AND expires_at>clock_timestamp() FOR UPDATE",[offer,p.id])
   requireThat(r,'anneau-offre','Offre nominative indisponible.')
   if(f.operation==='anneau-refuser'){await db.query("UPDATE comptoir_ring_offers SET state='refused' WHERE id=$1",[offer]);return}
   await qualifyRecipient(db,p.id,true);await availableSlot(db,1)
   await businessMove(db,a,id,'Vente exceptionnelle de l’anneau fondateur',[{asset:'C',units:r.price,from:personalAccount(p.id),to:'imperium:comptoirs'}],{offer,slot:1})
   const item=await mintComptoirRing(db,{id,person:p.id,title:r.title,evidence:r.evidence,slot:1})
   await register(db,1,item,r.title,r.evidence,r.registrar,offer)
   await db.query("UPDATE comptoir_ring_offers SET state='sold' WHERE id=$1",[offer])
   await audit(db,a.id,'anneau-vente',item,'Vente exceptionnelle acceptée');return
  }
  await permit(db,a,'régie')
  if(f.operation==='anneau-annuler'){
   const r=await one(db,"UPDATE comptoir_ring_offers SET state='cancelled' WHERE id=$1 AND state='offered' RETURNING id",[uuid(f.offre)])
   requireThat(r,'anneau-offre','Offre indisponible.');return
  }
  const slot=number(f.slot,1,3)
  await availableSlot(db,slot)
  const title=field(f,'nom',140),evidence=field(f,'preuve',1000)
  requireThat(evidence.length>=10,'anneau-preuve','Consignez l’acte, la preuve ou l’arbitrage reconnu (10 caractères minimum).')
  if(f.operation==='anneau-rapprocher'){
   const item=uuid(f.objet)
   requireThat(await one(db,"SELECT 1 FROM nexus_gear g JOIN possessions p ON p.id=g.possession WHERE g.possession=$1 AND g.kind='bouclier' AND p.status='active' AND p.identified",[item])&&!await one(db,'SELECT 1 FROM comptoir_v60_rings WHERE item=$1',[item]),'anneau-existant','Objet déjà enregistré ou non qualifié.')
   requireThat(!await one(db,"SELECT 1 FROM comptoir_ring_offers WHERE slot=$1 AND state='offered' AND expires_at>clock_timestamp()",[slot]),'anneau-offre','Retirez l’offre en cours avant rapprochement.')
   await register(db,slot,item,title,evidence,a.id,null);await audit(db,a.id,'anneau-rapprochement',item);return
  }
  const p=await qualifyRecipient(db,uuid(f.personnage),slot===1)
  if(f.operation==='anneau-proposer'){
   requireThat(slot===1,'anneau-canal','La vente est réservée au premier emplacement.')
   await db.query("UPDATE comptoir_ring_offers SET state='expired' WHERE slot=1 AND state='offered' AND expires_at<=clock_timestamp()")
   requireThat(!await one(db,"SELECT 1 FROM comptoir_ring_offers WHERE slot=1 AND state='offered'"),'anneau-offre','Une offre est déjà ouverte.')
   const price=number(f.prix)
   await db.query("INSERT INTO comptoir_ring_offers(id,slot,buyer,price,title,evidence,registrar,expires_at) VALUES($1,1,$2,$3,$4,$5,$6,clock_timestamp()+interval '7 days')",[id,p.id,price,title,evidence,a.id])
   await notify(db,p.account,'Une offre exceptionnelle d’anneau vous attend au Comptoir impérial.');return
  }
  requireThat(f.operation==='anneau-reconnaitre'&&slot!==1,'anneau-canal','Seuls les emplacements succession et découverte admettent un constat motivé.')
  const item=await mintComptoirRing(db,{id,person:p.id,title,evidence,slot})
  await register(db,slot,item,title,evidence,a.id,null)
  await notify(db,p.account,'La Régie a reconnu l’acquisition de votre anneau de champ.')
  await audit(db,a.id,'anneau-exceptionnel',item,'Canal '+slot);return
 })
}
export async function exceptionalDesk(db:Db,a:Actor,staff:boolean){
 if(!await businessOpen(db))return null
 if(staff)await permit(db,a,'régie')
 const p=staff?null:await one(db,'SELECT id FROM pro_players WHERE account=$1',[a.id])
 if(!staff&&!p)return null
 const offers=await rows(db,"SELECT o.id,o.price,o.title,o.buyer,o.expires_at,p.sheet->>'nom' buyer_name FROM comptoir_ring_offers o JOIN people p ON p.id=o.buyer WHERE o.state='offered' AND o.expires_at>clock_timestamp() AND ($1 OR o.buyer=$2) ORDER BY o.created_at",[staff,p?.id??null])
 if(!staff)return {offers,people:[],existing:[],rings:[],drafts:0}
 const [people,existing,rings,count]=await Promise.all([
  rows<{id:string;name:string}>(db,'SELECT id,name FROM pro_players ORDER BY name'),
  rows<{id:string;name:string}>(db,"SELECT p.id,m.name||' · '||coalesce(c.sheet->>'nom','Personnage') name FROM nexus_gear g JOIN possessions p ON p.id=g.possession JOIN possession_model_versions m ON (p.model,p.model_version)=(m.model,m.version) JOIN people c ON c.id=p.owner WHERE g.kind='bouclier' AND p.status='active' AND p.identified AND NOT EXISTS(SELECT 1 FROM comptoir_v60_rings r WHERE r.item=p.id)"),
  rows(db,'SELECT r.*,e.title FROM comptoir_v60_rings r LEFT JOIN comptoir_ring_events e ON e.slot=r.slot ORDER BY r.slot'),
  one(db,'SELECT count(*) n FROM comptoir_site_drafts')
 ])
 return {offers,people,existing,rings,drafts:Number(count?.n??0)}
}
