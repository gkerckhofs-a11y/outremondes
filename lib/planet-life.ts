import {createHash,randomUUID} from 'node:crypto'
import {auraEnabled,reserveAura,resolveAura} from './aura'
import {limit,matches,passwordHash} from './auth'
import {civilPresence,settleOwnCivilArrival} from './civil-travel'
import {field,one,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {economyTest,latestCycle} from './economy-ledger'
import {uuid} from './professional'

export const planetPath='/jeu/ma-planete'
export const innPath=(inn:string)=>inn?planetPath+'?auberge='+encodeURIComponent(inn):planetPath
const unblocked=(account:string)=>`NOT EXISTS(SELECT FROM social_blocks b
 WHERE (b.owner=$1 AND b.contact=${account}) OR (b.contact=$1 AND b.owner=${account}))`
const localName="coalesce(c.alias,CASE WHEN p.published THEN p.name ELSE 'Voyageur sans fiche publique' END)"

// Read and write under the same campaign lock as civil travel.
async function visit(db:Db,a:Actor){
 if(!await economyTest(db))return null
 await settleOwnCivilArrival(db,a)
 const p=await one(db,'SELECT * FROM pro_players WHERE account=$1',[a.id])
 if(!p)return null
 const {world,enRoute}=await civilPresence(db,p.id)
 if(!world)return {enRoute}
 const current=await latestCycle(db),cycle:number=current?.trading?current.number:0
 const here=await one(db,`SELECT l.updated_at::text arrival,f.name,f.system_name FROM civil_locations l
   JOIN fiefs f ON f.id=l.world WHERE l.person=$1`,[p.id])
 const cover=await one(db,'SELECT alias,active,account FROM local_covers WHERE person=$1 AND cycle=$2',[p.id,cycle])
 const alias:string=cover?.account===a.id?cover.alias:''
 const active=Boolean(alias&&cover?.active)
 const signature:string=active?alias:p.published?p.name:'Voyageur sans fiche publique'
 const spy=p.profession==='ECLAIREUR_COURTIER'&&p.skills.includes('RENSEIGNEMENTS')
 const stamp=createHash('sha256').update(JSON.stringify([p.id,a.id,world,here!.arrival,cycle,signature,spy,alias,active])).digest('hex')
 return {enRoute:false,world,person:p.id as string,name:here!.name as string,system:here!.system_name as string,
   cycle,alias,active,signature,spy,stamp,hospitality:p.skills.includes('HOSPITALITE'),taken:!!cover&&!alias}
}
type Stay=Extract<NonNullable<Awaited<ReturnType<typeof visit>>>,{world:string}>
async function inns(db:Db,a:Actor,v:Stay){
 return rows<{id:string;title:string;description:string;host:boolean;admitted:boolean}>(db,`
   SELECT i.id,i.title,i.description,i.host=$3 host,i.host=$3 OR EXISTS(
     SELECT FROM local_guests g JOIN civil_locations l ON l.person=g.person AND l.updated_at=g.arrival
      WHERE g.inn=i.id AND g.account=$1 AND g.person=$3) admitted
   FROM local_inns i JOIN people h ON h.id=i.host WHERE i.world=$2 AND ${unblocked('h.account')}
   ORDER BY lower(i.title)`,[a.id,v.world,v.person])
}
export async function planetLife(db:Db,a:Actor,inn='',before='',focus=''){
 const v=await visit(db,a)
 if(!v?.world)return {enRoute:v?.enRoute??false,local:null}
 const rooms=await inns(db,a,v),room=rooms.find(r=>r.id===inn)
 const open=!inn||!!room?.admitted
 const present=await rows<{label:string;profile:string|null;self:boolean}>(db,`
   SELECT ${localName} label,CASE WHEN c.alias IS NULL AND p.published THEN p.id END profile,p.id=$4 self
   FROM civil_locations l JOIN pro_players p ON p.id=l.person
   LEFT JOIN local_covers c ON c.person=p.id AND c.account=p.account AND c.cycle=$3 AND c.active
   WHERE l.world=$2 AND NOT EXISTS(SELECT FROM civil_journeys j WHERE j.person=p.id AND j.state='en cours')
   AND ${unblocked('p.account')} ORDER BY label`,[a.id,v.world,v.cycle,v.person])
 const posts=open?await rows<{id:string;signature:string;body:string;written:Date;mine:boolean}>(db,`
   SELECT m.id,m.signature,m.body,m.written,m.person=$4 AND m.account=$1 mine
   FROM local_posts m WHERE NOT m.hidden AND NOT EXISTS(SELECT 1 FROM content_author_blocks b WHERE b.owner=$1 AND b.author=m.account AND b.surface='escales') AND m.world=$2 AND m.inn IS NOT DISTINCT FROM $3::uuid AND ${unblocked('m.account')}
   AND ($5::text='' OR (m.written,m.id)<(SELECT written,id FROM local_posts WHERE id::text=$5
    AND world=$2 AND inn IS NOT DISTINCT FROM $3::uuid))
   AND ($6::text='' OR (m.written,m.id)<=(SELECT written,id FROM local_posts WHERE id::text=$6
    AND world=$2 AND inn IS NOT DISTINCT FROM $3::uuid))
   ORDER BY m.written DESC,m.id DESC LIMIT 31`,[a.id,v.world,inn||null,v.person,before,focus]):[]
 return {enRoute:false,local:{...v,rooms,room,present,open,posts:posts.slice(0,30),more:posts.length>30,aura:await auraEnabled(db)}}
}

export async function planetAction(db:Db,a:Actor,f:Fields){
 const v=await visit(db,a)
 requireThat(v?.world&&v.stamp===f.stamp,'escale','Votre escale ou votre signature a changé. Rechargez Ma planète.')
 const person=v.person,world=v.world,op=f.operation
 if(op==='activer'||op==='retirer'){
   requireThat(v.cycle&&!v.taken,'cycle','La couverture est indisponible pour ce cycle.')
   if(v.alias){
     await db.query('UPDATE local_covers SET active=$3 WHERE person=$1 AND cycle=$2',[person,v.cycle,op==='activer'])
     return planetPath
   }
   const alias=field(f,'alias',48).normalize('NFC').replace(/\s+/gu,' ')
   requireThat(op==='activer'&&/^[\p{L}][\p{L}\p{M} ’'-]{2,47}$/u.test(alias)
    &&alias.toLowerCase()!=='voyageur sans fiche publique'
    &&!await one(db,`SELECT FROM pro_players WHERE lower(name)=lower($1)
      UNION ALL SELECT FROM local_covers WHERE cycle=$2 AND lower(alias)=lower($1)`,[alias,v.cycle]),
    'alias','Choisissez un nom distinct de 3 à 48 caractères, sans chiffres.')
   if(!v.spy){
     const ref='incognito/'+person+'/'+v.cycle
     await reserveAura(db,a,person,1,'incognito',ref)
     await resolveAura(db,a,person,ref,'committed')
   }
   await db.query('INSERT INTO local_covers(person,account,cycle,alias) VALUES($1,$2,$3,$4)',[person,a.id,v.cycle,alias])
   return planetPath
 }
 if(op==='ouvrir'){
   requireThat(v.hospitality,'hospitalité','La compétence Hospitalité est nécessaire.')
   const title=field(f,'nom',70),description=field(f,'description',350),id=randomUUID()
   requireThat(!await one(db,'SELECT FROM local_inns WHERE world=$1 AND lower(title)=lower($2)',[world,title]),
     'enseigne','Cette enseigne existe déjà sur ce monde.')
   await db.query('INSERT INTO local_inns VALUES($1,$2,$3,$4,$5,$6)',[id,world,person,title,description,await passwordHash(f.code||'')])
   return innPath(id)
 }
 const inn=f.auberge?uuid(f.auberge):null
 const room=inn?(await inns(db,a,v)).find(r=>r.id===inn):undefined
 requireThat(!inn||room,'auberge','Cette auberge est inaccessible.')
 if(op==='entrer'&&room){
   await limit('auberge/'+a.id,10,10)
   const record=await one(db,'SELECT password_hash FROM local_inns WHERE id=$1',[inn])
   requireThat(f.code&&f.code.length<=200&&await matches(f.code,record!.password_hash),'code','Mot de passe incorrect.')
   await db.query(`INSERT INTO local_guests SELECT $1,person,$2,updated_at FROM civil_locations WHERE person=$3
     ON CONFLICT(inn,person) DO UPDATE SET account=excluded.account,arrival=excluded.arrival`,[inn,a.id,person])
 }else if(op==='changer'&&room?.host){
   await db.query('UPDATE local_inns SET password_hash=$2 WHERE id=$1',[inn,await passwordHash(f.code||'')])
   await db.query('DELETE FROM local_guests WHERE inn=$1',[inn])
 }else{
   requireThat(!inn||room?.admitted,'porte','Entrez le mot de passe de cette auberge.')
   if(op==='ecrire'){
     await db.query(`INSERT INTO local_posts(id,world,inn,person,account,signature,body)
       VALUES($1,$2,$3,$4,$5,$6,$7)`,[randomUUID(),world,inn,person,a.id,v.signature,field(f,'message',1800)])
   }else if(op==='bloquer'){
     const post=await one(db,'SELECT account FROM local_posts WHERE id=$1 AND world=$2 AND inn IS NOT DISTINCT FROM $3::uuid AND NOT hidden AND account<>$4',[uuid(f.message),world,inn,a.id])
     requireThat(post,'escale','Message indisponible.')
     await db.query("INSERT INTO content_author_blocks(owner,author,surface) VALUES($1,$2,'escales') ON CONFLICT DO NOTHING",[a.id,post.account])
   }else{
     requireThat(op==='effacer','action','Action inconnue.')
     await db.query(`DELETE FROM local_posts WHERE id=$1 AND world=$2 AND inn IS NOT DISTINCT FROM $3::uuid
       AND ((person=$4 AND account=$5) OR $6)`,[uuid(f.message),world,inn,person,a.id,!!room?.host])
   }
 }
 return innPath(inn||'')
}
