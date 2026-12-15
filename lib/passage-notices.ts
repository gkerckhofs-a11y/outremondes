import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { canPreparePassage, representative, representatives } from './representation'
import { civilPresence, passagePlanning } from './civil-travel'
import { canAttest, pendingPassages } from './marches'
import { economyTest, latestCycle } from './economy-ledger'
import { orbitalCycle } from './war-orbit'
import { uuid } from './professional'

export const passageOfficePath='/jeu/voyages?vue=passeurs'
type Notice={
 id:string;author:string;author_account:string;house:string;author_name:string;recipient:string|null;
 recipient_account:string|null;recipient_house:string|null;recipient_name:string|null;cycle:number;origin:string;destination:string;
 route:string[];note:string;created_at:Date;withdrawn_at:Date|null;author_current:boolean
}
export async function passageNoticeAction(db:Db,a:Actor,f:Fields){
 const actor=await representative(db,a.id)
 requireThat(actor&&await economyTest(db),'passeurs-accès','Le bureau des traversées est réservé à la campagne d’essai et aux personnages actifs.')
 const id=uuid(f.id).toLowerCase()
 if(f.operation==='retirer'){
  const old=await one(db,'SELECT id,withdrawn_at FROM passage_notices_v64 WHERE id=$1 AND author=$2 AND author_account=$3 AND house=$4 FOR UPDATE',[id,actor.person,a.id,actor.house])
  requireThat(old,'passeurs-avis','Cet avis est indisponible.')
  if(old.withdrawn_at)return
  await db.query('UPDATE passage_notices_v64 SET withdrawn_at=statement_timestamp() WHERE id=$1',[id])
  await audit(db,a.id,'passeurs.avis.retirer',id)
  return
 }
 requireThat(f.operation==='publier'&&f.confirmer==='oui'&&canPreparePassage(actor),'passeurs-compétence','Un Navigateur-passeur possédant Navigation doit confirmer cet avis.')
 const plan=await passagePlanning(db)
 requireThat(plan&&String(plan.cycle)===f.cycle,'passeurs-cycle','Les voyages ne sont plus ouverts pour ce cycle.')
 const origin=field(f,'origine',160),destination=field(f,'destination',160),key=field(f,'itineraire',250)
 const route=plan.routes(origin,destination).find(r=>r.key===key)
 requireThat(route,'passeurs-itinéraire','Choisissez une traversée homologuée et accessible dans le réseau actuel.')
 requireThat(['public','invitation'].includes(f.diffusion),'passeurs-diffusion','Choisissez un mode de diffusion.')
 let recipient:null|Awaited<ReturnType<typeof representative>>=null
 if(f.diffusion==='invitation'){
  const person=uuid(f.destinataire)
  recipient=(await representatives(db,{person,contactFor:a.id}))[0]
  requireThat(recipient,'passeurs-destinataire','Ce destinataire est indisponible.')
 }else requireThat(!f.destinataire,'passeurs-diffusion','Retirez le destinataire pour un avis public, ou choisissez Invitation.')
 const note=field(f,'note',1000,false)
 const inserted=await one(db,`INSERT INTO passage_notices_v64(id,author,author_account,house,author_name,recipient,recipient_account,recipient_house,recipient_name,cycle,origin,destination,route,note)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT(id) DO NOTHING RETURNING id`,
  [id,actor.person,a.id,actor.house,actor.name,recipient?.person??null,recipient?.account??null,recipient?.house??null,recipient?.name??null,
   plan.cycle,origin,destination,route.systems.map(s=>s.id),note])
 requireThat(inserted,'passeurs-avis','Cet avis existe déjà. Consultez le registre.')
 await audit(db,a.id,'passeurs.avis.publier',id)
 if(recipient)await notify(db,recipient.account,'Une invitation de traversée vous attend au bureau des Passeurs.')
}
export async function passageNoticeDesk(db:Db,a:Actor,origin?:string,destination?:string){
 const actor=await representative(db,a.id)
 if(!actor)return null
 // Homologation is independent of the civil travel playtest/module. All actions
 // remain governed by the existing Marches registry and its permission check.
 const attest=await canAttest(db,a)
 const pilot=await economyTest(db),mayPublish=pilot&&canPreparePassage(actor)
 const plan=pilot?await passagePlanning(db):null
 const pending=attest?await pendingPassages(db,a):[]
 const cycle=attest&&pilot?await latestCycle(db):undefined
 const orbitalPermits=Boolean(cycle&&await orbitalCycle(db,cycle.number))
 const recipients=mayPublish&&plan?(await representatives(db,{contactFor:a.id})).map(p=>({id:p.person,name:p.name})):[]
 const candidates=pilot?await rows<Notice>(db,`SELECT n.*,
  EXISTS(SELECT 1 FROM people p JOIN accounts a ON a.id=p.account
    JOIN seats s ON s.account=p.account AND s.house=p.house JOIN houses h ON h.id=p.house
    WHERE p.id=n.author AND p.account=n.author_account AND p.house=n.house
    AND p.state='actif' AND p.profession='NAVIGATEUR_PASSEUR' AND 'NAVIGATION'=ANY(p.skills)
    AND a.verified AND NOT a.suspended AND a.kind<>'npc' AND s.state='actif'
    AND h.state IN ('reconnu','historique')
    AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)) author_current
  FROM passage_notices_v64 n
  WHERE (n.author=$1 AND n.author_account=$2 AND n.house=$3)
    OR (n.cycle=$4 AND n.withdrawn_at IS NULL
      AND (n.recipient IS NULL OR n.recipient=$1 AND n.recipient_account=$2 AND n.recipient_house=$3)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
        (b.owner=$2 AND b.contact=n.author_account) OR (b.contact=$2 AND b.owner=n.author_account)))
  ORDER BY n.created_at DESC,n.id`,[actor.person,a.id,actor.house,plan?.cycle??null]):[]
 const position=pilot?await civilPresence(db,actor.person):null
 const worlds=plan?.worlds??[]
 const notices=candidates.flatMap(n=>{
  const own=n.author===actor.person&&n.author_account===a.id&&n.house===actor.house
  const route=plan&&n.cycle===plan.cycle?plan.routes(n.origin,n.destination).find(r=>r.key===n.route.join(',')):undefined
  const live=Boolean(route&&n.author_current&&!n.withdrawn_at)
  if(!own&&!live)return []
  const from=worlds.find(w=>w.id===n.origin),to=worlds.find(w=>w.id===n.destination)
  // Only current, public world names and routes are displayed. Historical own
  // notices retain the note but cannot leak a newly hidden world to others.
  return [{id:n.id,author:n.author_name,origin:from?.name??'Monde non desservi',destination:to?.name??'Monde non desservi',
    route:live?route:undefined,note:n.note,createdAt:n.created_at,cycle:n.cycle,own,invitation:!!n.recipient,recipientName:own?n.recipient_name:null,
    live,withdrawn:!!n.withdrawn_at,canTravel:live&&position?.world===n.origin,
    travelHref:live&&position?.world===n.origin?'/jeu/voyages?destination='+encodeURIComponent(n.destination):null}]
 })
 return {pilot,mayPublish,attest,pending,orbitalPermits,cycle:plan?.cycle??null,worlds,
  routes:origin&&destination&&plan?plan.routes(origin,destination):[],notices,recipients}
}
