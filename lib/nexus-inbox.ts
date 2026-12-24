import {one,rows,requireThat,pool,type Actor,type Db,type Fields} from './db'
import {activePlayer,member,memberSql,independentSql} from './politics'
import {economyTest} from './economy-ledger'
import {bodies} from './institution-life'
import {eventUrl} from './encounter-formats'

// Resolve the audience on every read. A follow is a preference, never a permission.
const sources=`WITH me AS (
 SELECT m.*,s.confirmed_at FROM (${memberSql}) m JOIN seats s ON s.account=m.account
 WHERE m.account=$1 AND NOT EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=m.person)
 AND NOT EXISTS(SELECT FROM corsair_incidents c WHERE c.person=m.person AND c.state='captif')
), independent AS (
 SELECT m.*,p.active_at confirmed_at FROM (${independentSql}) m JOIN people p ON p.id=m.person WHERE m.account=$1
 AND NOT EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=m.person)
 AND NOT EXISTS(SELECT FROM corsair_incidents c WHERE c.person=m.person AND c.state='captif')
), eligible AS (SELECT * FROM me UNION ALL SELECT * FROM independent), rooms AS (
 SELECT l.world,l.updated_at,m.person FROM me m JOIN civil_locations l ON l.person=m.person
 WHERE $2 AND EXISTS(SELECT FROM pro_players p WHERE p.id=m.person)
 AND NOT EXISTS(SELECT FROM civil_journeys j WHERE j.person=m.person AND j.state='en cours')
), topics(topic,label,automatic,begin_at) AS (
 SELECT 'forum/'||f.id,f.name,false,m.confirmed_at FROM me m CROSS JOIN
 (VALUES ('agora','Agora'),('hrp','Échanges entre membres')) f(id,name)
 UNION ALL SELECT 'forum/sans-maison','Salon des Sans Maison',house IS NULL,confirmed_at FROM eligible
 UNION ALL SELECT 'conseil/'||house,'Conseil de Maison',true,confirmed_at FROM me
 UNION ALL SELECT 'maison/'||house,'Registre de la Maison',true,confirmed_at FROM me
 UNION ALL SELECT 'debat/'||t.id,t.title,
 (t.kind<>'loi' OR t.author=$1 OR EXISTS(SELECT FROM political_messages z WHERE z.document=t.id AND z.author=$1 AND NOT z.hidden)),m.confirmed_at
 FROM me m JOIN political_texts t ON (t.kind='loi' AND (t.state<>'contrôle' OR t.author=$1))
 OR (m.house IN (t.first_house,t.second_house) AND (t.kind<>'serment' OR t.sponsor_house=m.house OR t.dispatched_at IS NOT NULL))
 UNION ALL SELECT 'rencontre/'||e.event,r.title,true,m.confirmed_at FROM eligible m
 JOIN social_receptions r ON r.host=$1 OR EXISTS(SELECT FROM social_guests g WHERE g.reception=r.id AND g.guest=$1 AND g.reply='accepté')
 JOIN gn_events e ON e.event=r.id WHERE $2 AND NOT r.cancelled AND e.state='publié' AND e.ends_at>now()
 AND (NOT EXISTS(SELECT FROM rp_event_editions_v51 v WHERE v.event=e.event) OR EXISTS(SELECT FROM rp_adult_attestations_v51 WHERE account=$1))
 UNION ALL SELECT 'place/'||l.world,'Auberge publique · '||f.name,true,l.updated_at FROM rooms l JOIN fiefs f ON f.id=l.world
 UNION ALL SELECT 'auberge/'||i.id,i.title,true,l.updated_at FROM rooms l JOIN local_inns i ON i.world=l.world
 JOIN people h ON h.id=i.host WHERE (i.host=l.person OR EXISTS(SELECT FROM local_guests g
 WHERE g.inn=i.id AND g.person=l.person AND g.account=$1 AND g.arrival=l.updated_at))
 AND NOT EXISTS(SELECT FROM social_blocks b WHERE (b.owner=$1 AND b.contact=h.account) OR (b.contact=$1 AND b.owner=h.account))
 UNION ALL SELECT 'imperium/annonces','Dépêches impériales',true,confirmed_at FROM me
 UNION ALL SELECT 'recherche/'||r.id,'Recherche · '||model.title,true,m.confirmed_at FROM me m
 JOIN pro_research r ON m.person IN (r.researcher,r.patron) JOIN pro_science_models model ON model.id=r.model WHERE $2
 UNION ALL SELECT 'institution/'||i.institution,i.institution,
 (i.person=m.person OR EXISTS(SELECT FROM institution_members z WHERE z.person=m.person AND z.institution=i.institution)
 OR EXISTS(SELECT FROM pro_affiliations z WHERE z.person=m.person AND z.guild=i.institution AND z.state='active')) IS TRUE,m.confirmed_at
 FROM me m CROSS JOIN institution_admins i
), channels AS (
 SELECT t.*,coalesce(f.mode,CASE WHEN t.automatic THEN 'suivre' ELSE 'retirer' END) mode,
 greatest(t.begin_at,coalesce(f.since,(SELECT applied_at FROM migrations WHERE name='184-nexus-inbox.sql'))) since
 FROM topics t CROSS JOIN eligible m LEFT JOIN nexus_follows f ON f.account=$1 AND f.person=m.person AND f.topic=t.topic
)`
const events=`, entries(topic,id,stamp,headline) AS (
 SELECT CASE WHEN p.document IS NOT NULL THEN 'debat/'||p.document WHEN p.forum IN ('agora','hrp','sans-maison') THEN 'forum/'||p.forum
 ELSE 'conseil/'||p.forum END,p.id::text,p.created_at,p.title FROM political_messages p
 WHERE p.recipient IS NULL AND NOT p.hidden AND p.author<>$1 AND EXISTS(SELECT FROM people WHERE account=p.author)
 AND NOT EXISTS(SELECT FROM social_blocks b WHERE (b.owner=$1 AND b.contact=p.author) OR (b.contact=$1 AND b.owner=p.author))
 UNION ALL SELECT 'rencontre/'||event,id::text,posted_at,kind FROM gn_messages WHERE author<>$1 AND NOT hidden
 UNION ALL SELECT coalesce('auberge/'||inn,'place/'||world),id::text,written,signature FROM local_posts p WHERE account<>$1 AND NOT p.hidden AND NOT EXISTS(SELECT 1 FROM content_author_blocks b WHERE b.owner=$1 AND b.author=p.account AND b.surface='escales')
 AND NOT EXISTS(SELECT FROM social_blocks b WHERE (b.owner=$1 AND b.contact=p.account) OR (b.contact=$1 AND b.owner=p.account))
 UNION ALL SELECT 'maison/'||b.house,b.id::text,b.created_at,b.kind FROM house_board b JOIN me ON me.house=b.house
 WHERE b.author<>me.person AND b.kind<>'mission' AND NOT b.hidden AND NOT EXISTS(SELECT 1 FROM social_blocks x JOIN people p ON p.account=x.contact WHERE x.owner=$1 AND p.id=b.author)
 UNION ALL SELECT 'imperium/annonces',id::text,publish_at,title FROM imperial_dispatches WHERE NOT withdrawn AND publish_at<=now() AND author<>$1
 UNION ALL SELECT 'recherche/'||e.target,e.seq::text,e.created_at,
 CASE e.reason WHEN 'proposer-recherche' THEN 'Nouvelle proposition' WHEN 'financer-recherche' THEN 'Financement accordé'
 WHEN 'reprendre-recherche' THEN 'Travail repris' WHEN 'annuler-recherche' THEN 'Projet annulé' ELSE e.reason END
 FROM events e WHERE e.action='nexus.recherche' AND e.actor IS DISTINCT FROM $1
 UNION ALL SELECT 'institution/'||institution,id::text,created_at,title FROM institution_records WHERE withdrawn_at IS NULL
), stream AS (
 SELECT c.topic,c.label,c.mode,e.id,e.stamp,e.headline,c.topic||'/'||e.id item
 FROM channels c JOIN entries e USING(topic) WHERE c.mode<>'retirer' AND e.stamp>=c.since
)`
export const noticeFilter=`n.body NOT IN ('Une missive vous attend dans les Correspondances.',
 'Une missive confidentielle vous attend.','Une missive avec une pièce jointe d’échange vous attend dans les Correspondances.',
 'Une missive officielle de la Chancellerie vous attend.','Une nouvelle demande vous attend dans les Comptoirs professionnels.')`
const letters=`SELECT 'lettre/'||m.id item,m.id,m.title,m.created_at stamp,
 coalesce(w.signature,p.sheet->>'nom','Correspondant') sender FROM political_messages m
 JOIN people p ON p.account=m.author LEFT JOIN war_dispatches w ON w.message=m.id
 WHERE m.recipient=$1 AND NOT m.hidden`
export const unreadLetters=(db:Db,id:string)=>rows(db,`SELECT l.* FROM (${letters}) l
 WHERE NOT EXISTS(SELECT FROM nexus_reads WHERE account=$1 AND item=l.item) ORDER BY stamp DESC,l.id DESC`,[id])
export const hub='/jeu/notifications'
export const topicLabel=(key:string,name:string)=>key.startsWith('institution/')?bodies[name]||name:name
export function target(key:string,id:string){
 const [kind,ref]=key.split('/')
 switch(kind){
 case 'imperium':return '/actualite#annonce-'+id
 case 'recherche':return '/jeu/professions?vue=sciences#recherche-'+ref
 case 'forum':return '/jeu/politique?vue='+ref+'#message-'+id
 case 'conseil':return '/jeu/politique?vue=conseil#message-'+id
 case 'debat':return '/jeu/politique?dossier='+ref+'#message-'+id
 case 'rencontre':return eventUrl(ref)+'#message-'+id
 case 'maison':return '/jeu/ma-maison#registre-'+id
 case 'institution':return '/institutions/'+ref+'#acte-'+id
 default:return '/jeu/ma-planete?'+(kind==='auberge'?'auberge='+ref+'&':'')+'message='+id+'#message-'+id
 }
}
export async function channels(db:Db,id:string){
 return rows(db,sources+' SELECT * FROM channels ORDER BY label',[id,await economyTest(db)])
}
export async function news(db:Db,id:string,history=false){
 const pilot=await economyTest(db)
 const mail=await rows(db,`SELECT l.*,r.item IS NULL unread FROM (${letters}) l
 LEFT JOIN nexus_reads r ON r.account=$1 AND r.item=l.item ORDER BY stamp DESC,l.id DESC`,[id])
 const threads=await rows(db,sources+events+` SELECT s.*,r.item IS NULL unread FROM stream s
 LEFT JOIN nexus_reads r ON r.account=$1 AND r.item=s.item
 WHERE $3 OR (s.mode='suivre' AND r.item IS NULL) ORDER BY stamp DESC,s.id DESC`,[id,pilot,history])
 return {mail,threads}
}
export async function badge(db:Db,id:string){
 return one(db,sources+events+` SELECT count(*)::int n FROM (
 SELECT 1 FROM notifications n WHERE n.account=$1 AND NOT n.seen AND ${noticeFilter}
 UNION ALL SELECT 1 FROM (${letters}) l WHERE NOT EXISTS(SELECT FROM nexus_reads WHERE account=$1 AND item=l.item)
 UNION ALL SELECT 1 FROM stream s WHERE mode='suivre' AND NOT EXISTS(SELECT FROM nexus_reads WHERE account=$1 AND item=s.item)
 ) unread`,[id,await economyTest(db)])
}
export async function inboxAction(db:Db,a:Actor,f:Fields){
 const id=a.id
 if(f.choix==='courriel'){
   if(f.digest==='oui')requireThat(await activePlayer(db,id),'digest','Activez votre personnage pour recevoir le résumé.')
   await db.query(`INSERT INTO nexus_digest(account,enabled,next_at) VALUES($1,$2,now()+interval '24 hours')
    ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled,next_at=excluded.next_at,since=now()`,[id,f.digest==='oui'])
   return
 }
 if(['suivre','silence','retirer'].includes(f.choix)){
   const me=await activePlayer(db,id),c=(await channels(db,id)).find(x=>x.topic===f.topic)
   requireThat(me&&c,'suivi','Cette discussion est inaccessible.')
   await db.query(`INSERT INTO nexus_follows(account,person,topic,mode,since) VALUES($1,$2,$3,$4,
     CASE WHEN $5 THEN now() ELSE $6::timestamptz END)
     ON CONFLICT(account,person,topic) DO UPDATE SET mode=excluded.mode,since=excluded.since`,
     [id,me.person,f.topic,f.choix,c.mode==='retirer',c.since])
   return
 }
 requireThat(['tout','lire','fil'].includes(f.choix),'lecture','Action inconnue.')
 const all=f.choix==='tout'
 if(all)await db.query('UPDATE notifications SET seen=true WHERE account=$1 AND NOT seen',[id])
 const result=await db.query(sources+events+` INSERT INTO nexus_reads(account,item)
 SELECT $1,item FROM (SELECT item,null::text topic FROM (${letters}) l UNION ALL SELECT item,topic FROM stream) x
 WHERE $3 OR item=$4 OR topic=$5 ON CONFLICT DO NOTHING`,[id,await economyTest(db),all,f.choix==='lire'?f.item:null,f.choix==='fil'?f.topic:null])
 return result.rowCount
}

// A digest contains counts only. No subject, identity, private event or message leaves the site.
let sweep=0
export async function dailyDigest(){
 if(Date.now()<sweep)return
 sweep=Date.now()+300000
 const {sendMail,origin}=await import('./auth')
 for(let i=0;i<20;i++){
  const claimed=await one(pool(),`WITH due AS (SELECT d.account,d.since FROM nexus_digest d JOIN accounts a ON a.id=d.account
   WHERE d.enabled AND a.verified AND NOT a.suspended AND a.kind='player' AND d.next_at<=now()
   ORDER BY d.next_at LIMIT 1 FOR UPDATE OF d SKIP LOCKED)
   UPDATE nexus_digest d SET next_at=now()+interval '24 hours',since=now()
   FROM due WHERE d.account=due.account RETURNING d.account,due.since::text old,d.since::text stamp`)
  if(!claimed)break
  try{
   const summary=await one(pool(),sources+events+` SELECT a.email,
    (SELECT count(*) FROM (SELECT item,stamp FROM (${letters}) l UNION ALL SELECT item,stamp FROM stream WHERE mode='suivre') z
     WHERE stamp>$3 AND stamp<=$4 AND NOT EXISTS(SELECT FROM nexus_reads WHERE account=$1 AND item=z.item))::int messages,
    (SELECT count(*) FROM notifications n WHERE account=$1 AND NOT seen AND created_at>$3 AND created_at<=$4 AND ${noticeFilter})::int alerts
    FROM accounts a JOIN nexus_digest d ON d.account=a.id WHERE a.id=$1 AND d.enabled AND d.since=$4 AND a.verified AND NOT a.suspended AND EXISTS(SELECT FROM me)`,
    [claimed.account,await economyTest(pool()),claimed.old,claimed.stamp])
   if(!summary||(!summary.messages&&!summary.alerts))continue
   const base=origin().endsWith('.hosted.app')?'https://outreciel.be':origin()
   await sendMail(summary.email,'Outreciel — Votre récapitulatif quotidien',
    'Nouveautés non lues dans votre Nexus\nMessages et publications · '+summary.messages+'\nNotifications · '+summary.alerts+
    '\n\nConsulter ou désactiver ce récapitulatif\n'+base+hub)
  }catch{
   await pool().query("UPDATE nexus_digest SET since=$2,next_at=now()+interval '1 hour' WHERE account=$1 AND since=$3",[claimed.account,claimed.old,claimed.stamp])
  }
 }
}
