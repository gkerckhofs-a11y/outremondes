import {cache} from 'react'
import {one,rows,pool,type Actor,type Db} from './db'
import {activePlayer} from './politics'
import {dailyAgenda,type DailyItem} from './daily-agenda'
import {unreadLetters} from './nexus-inbox'
import {economyTest,latestCycle} from './economy-ledger'
import {assignedTasks,orderReminders} from './nexus-alerts'
import {guilds,hasMandate,skillName,profile} from './professional'
import {houseActDesk} from './house-acts'
import {diplomaticActsPath,houseActsPath} from './palace-routes'
import {activeRoster,bodies,registerPath} from './institution-life'
import {nexusHealthEnabled} from './nexus-rules'
import {auraEnabled} from './aura'
import {captive} from './ransoms'

import {type ActionSection,type PendingAction} from './nexus-action-summary'
const sectionFor=(item:DailyItem):ActionSection=>item.href.startsWith('/recrutement')||item.href.includes('vue=conseil')||item.href.startsWith('/jeu/ma-maison')||item.key.startsWith('s-')?'house':
 item.href.startsWith('/jeu/politique')||item.href.startsWith('/jeu/rencontres')?'court':'person'

// Read the authoritative state, not the notification log. No writes, no second
// task table, no read acknowledgement that could close a pending decision.
export async function pendingActions(db:Db,a:Actor):Promise<PendingAction[]>{
 const account=await one(db,"SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc'",[a.id])
 if(!account)return []
 const person=await activePlayer(db,a.id)
 const items:PendingAction[]=[]
 const add=(section:ActionSection,item:DailyItem)=>items.push({...item,section})
 if(person){
   for(const m of await unreadLetters(db,a.id))
     add('mail',{key:'missive-'+m.id,label:'Lire une missive · '+m.title,href:'/jeu/correspondances?onglet=recues#missive-'+m.id})
 }
 const dead=await one(db,'SELECT 1 FROM aura_death_recognitions d JOIN people p ON p.id=d.person WHERE p.account=$1',[a.id])
 if(dead||await captive(db,a)||person&&await one(db,"SELECT 1 FROM corsair_incidents WHERE person=$1 AND state='captif' AND until_at>now()",[person.person]))return items
 const pilot=await economyTest(db)
 if(person&&pilot&&nexusHealthEnabled()&&await auraEnabled(db)&&await one(db,'SELECT 1 FROM nexus_vitals WHERE person=$1 AND hp=0',[person.person]))return items
 // Recipient of a House offer or a request for clarification is the only one
 // who can reply. A sent application is not also a pending action for its author.
 for(const x of await rows(db,`SELECT x.id,x.state,x.expires,h.name FROM applications x JOIN houses h ON h.id=x.house
   WHERE x.account=$1 AND (x.state='précision' OR x.state='proposée' AND x.expires>now() AND h.open
     AND NOT EXISTS(SELECT FROM seats s WHERE s.account=x.account))`,[a.id]))
   add('house',{key:'candidature-'+x.id,label:(x.state==='proposée'?'Répondre à une proposition':'Préciser ma candidature')+' · '+x.name,href:'/accueil#candidature-'+x.id,...(x.state==='proposée'?{when:x.expires}:{})})
 // An unactivated account can still have an explicit recruiting mandate or
 // a foundation project. Only those existing permissions are consulted.
 const day=await dailyAgenda(db,a.id,person?.house??'',pilot)
 for(const x of day.actions){
   if(!person&&!x.href.startsWith('/recrutement'))continue
   if(!person?.house&&x.href.startsWith('/jeu/politique')&&!x.format)continue
   add(sectionFor(x),x)
 }
 if(person?.house){
   for(const x of await assignedTasks(db,a))add('house',x)
   for(const group of ['intendance','diplomatie'] as const){
     const desk=await houseActDesk(db,a,group,false)
     const href=group==='intendance'?houseActsPath:diplomaticActsPath
     for(const d of desk?.records??[]){
       if(!d.open)continue
       if(d.own&&d.state==='à corriger'&&desk?.kinds.includes(d.kind))
         add('house',{key:'acte-'+d.id,label:'Corriger · '+d.label,href:href+'#acte-'+d.id})
       else if(d.state==='transmis'&&desk?.manage)
         add('house',{key:'acte-'+d.id,label:'Examiner · '+d.label,href:href+'#acte-'+d.id})
     }
   }
   for(const r of await rows(db,`SELECT r.id,r.institution FROM institution_requests r JOIN institution_admins i USING(institution)
     JOIN (${activeRoster}) p ON p.person=r.person WHERE i.person=$1 AND r.person<>$1 AND r.outcome IS NULL`,[person.person]))
     if(Object.hasOwn(bodies,r.institution)&&!Object.hasOwn(guilds,r.institution))
       add('court',{key:'institution-'+r.id,label:'Examiner une candidature · '+bodies[r.institution],href:registerPath(r.institution)+'#demande-'+r.id})
   const candidates=await rows(db,`SELECT a.person,a.guild,i.person=$1 AS admin FROM pro_affiliations a
     JOIN (${activeRoster}) p ON p.person=a.person LEFT JOIN institution_admins i ON i.institution=a.guild
     WHERE a.state='demandée' AND a.person<>$1 AND
       (i.person=$1 OR $2 AND EXISTS(SELECT FROM pro_mandates m WHERE m.person=$1 AND m.scope=a.guild AND m.role='admettre' AND m.active AND m.until_at>now()))`,[person.person,pilot])
   for(const r of candidates)if(Object.hasOwn(guilds,r.guild)&&(r.admin||await hasMandate(db,person.person,'admettre',r.guild)))
     add(r.admin?'court':'person',{key:'guilde-'+r.guild+'-'+r.person,label:'Examiner une candidature · '+guilds[r.guild],href:(r.admin?registerPath(r.guild):'/jeu/professions?vue=guildes')+'#guilde-'+r.guild+'-'+r.person})
   if(pilot){
     const p=await profile(db,person.person)
     if(p){
       for(const own of await rows(db,"SELECT guild,reviewer FROM pro_affiliations WHERE person=$1 AND state='admise'",[p.id]))
         if(own.reviewer&&await hasMandate(db,own.reviewer,'admettre',own.guild))
           add('person',{key:'affiliation-'+own.guild,label:'Confirmer mon affiliation · '+guilds[own.guild],href:'/jeu/professions?vue=guildes#guilde-'+own.guild})
       for(const l of await rows(db,`SELECT id,skill,state,teacher,student FROM pro_lessons
         WHERE (teacher=$1 AND state IN ('demandée','acceptée')) OR (student=$1 AND state='attestée')`,[p.id])){
         if(await hasMandate(db,l.teacher,'enseigner',l.skill)&&await profile(db,l.student))
           add('person',{key:'cours-'+l.id,label:(l.state==='demandée'?'Examiner la demande':l.state==='acceptée'?'Attester la formation':'Confirmer la formation')+' · '+skillName(l.skill),href:'/jeu/professions?vue=parcours#formation-'+l.id})
       }
     }
   }
 }
 if(person&&pilot){
   const cycle=await latestCycle(db)
   if(cycle?.trading)for(const task of await orderReminders(db,a,cycle.number,!person.house))add('person',{...task,when:cycle.ends})
 }
 return [...new Map(items.map(item=>[item.key,item])).values()].sort((a,b)=>
   (a.when?.getTime()??Infinity)-(b.when?.getTime()??Infinity)||a.key.localeCompare(b.key))
}

// React cache is request-scoped: all surfaces share a single resolved list.
export const actionQueue=cache((account:string,elevated:boolean)=>pendingActions(pool(),{id:account,elevated}))
