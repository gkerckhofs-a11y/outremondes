import {pool,rows} from '../lib/db'
import {Btn,Form,Panel} from './shared'
export async function Roll({cycle,person,house}:{cycle:number;person?:string;house?:string|null}){
 const db=pool()
 const bills=house?await rows(db,`SELECT l.request,l.dose,r.cure,d.paid,p.name,f.name world FROM relief_deliveries l
 JOIN relief_calls r ON r.id=l.request JOIN fiefs f ON f.id=r.world JOIN college_doses d ON d.id=l.dose
 JOIN pro_players p ON p.id=l.courier AND p.house=l.sponsor
 WHERE l.sponsor=$1 AND r.cycle=$2 AND l.refunded_at IS NULL AND d.paid>0 ORDER BY l.delivered_at`,[house,cycle]):[]
 const medals=await rows(db,`SELECT m.cycle,p.name FROM relief_medals m JOIN pro_players p ON p.id=m.person
 WHERE ($1::uuid IS NULL AND m.cycle=$2) OR m.person=$1 ORDER BY m.cycle DESC`,[person??null,cycle])
 const candidates=person?[]:await rows(db,`SELECT DISTINCT p.name,p.id,l.request,f.name world,
 CASE WHEN p.id=l.courier THEN 'Transport' ELSE 'Réception médicale' END service
 FROM relief_deliveries l JOIN relief_calls r ON r.id=l.request JOIN fiefs f ON f.id=r.world
 JOIN pro_players p ON p.id IN (l.courier,l.doctor)
 WHERE r.cycle=$1 AND p.account IS NOT NULL AND NOT EXISTS(SELECT FROM relief_medals m WHERE m.person=p.id AND m.cycle=r.cycle)`,[cycle])
 return <>
 {bills.length>0&&<Panel title="Intendance · reçus du cycle">
 {bills.map(b=><Form key={b.dose} action="santé" back="/jeu/sante" values={{cycle,operation:'secours-maison-rembourser',id:b.request,dose:b.dose,prix:b.paid}}>
 <p>{b.name} · {b.world} · {b.cure}</p><Btn>Rembourser {b.paid} C sur la trésorerie de la Maison</Btn></Form>)}
 </Panel>}
 {(!person||medals.length>0)&&<Panel title="Médaille du Secours impérial">
 <img src="/art/secours/medaille.webp" alt="Médaille du Secours impérial" width={180} style={{borderRadius:12,maxWidth:'100%'}}/>
 <p>Pour avoir porté secours aux mondes de l’Imperium. Distinction honorifique sans gain d’Aura.</p>
 {medals.map((m,i)=><p key={i}>{m.name} · Cycle {m.cycle}</p>)}
 {candidates.map(c=><Form key={c.request+c.id+c.service} action="santé" back="/regie/ateliers" values={{cycle,id:c.request,operation:'secours-maison-decorer',personne:c.id}}>
 <p>{c.world} · {c.service}</p><Btn>Décorer {c.name}</Btn></Form>)}
 </Panel>}
 </>
}
