import { audit,notify,one,requireThat,rows,type Actor,type Db } from './db'
import { auraBalance,auraEnabled,ownAura,reserveAura } from './aura'
import { personalAccount,post,type Move } from './economy-ledger'
import { fencingPolicy } from './escrime-catalogue'

export type DuelFunding={id:string;proposer:string;invited:string;stake:number;patron:string|null;prize:number;patron_accepted_at:Date|null;state:string}
type Hold={person:string;amount:number;reference:string;code:string}
const actorFor=(id:string):Actor=>({id,elevated:false})
export const fencingStakesOpen=async(db:Db)=>fencingPolicy.auraStakesEnabled&&await auraEnabled(db)
export function fencingAmount(raw:string|undefined){
 const s=raw??''
 requireThat(s===''||/^[0-3]$/.test(s),'mise','La mise ou la dotation doit être comprise entre 0 et 3 points d’Aura.')
 return Number(s||0)
}
const ref=(id:string,role:string)=>'escrime/'+id+'/'+role
function duelHolds(d:DuelFunding):Hold[]{
 const h:Hold[]=[]
 if(d.stake){h.push({person:d.proposer,amount:d.stake,reference:ref(d.id,'proposant'),code:'duel-escrime'},{person:d.invited,amount:d.stake,reference:ref(d.id,'invite'),code:'duel-escrime'})}
 if(d.patron&&d.prize)h.push({person:d.patron,amount:d.prize,reference:ref(d.id,'mecene'),code:'dotation-escrime'})
 return h
}
export async function assertFundingOpen(db:Db,d:Pick<DuelFunding,'stake'|'prize'>){
 if(d.stake||d.prize)requireThat(await fencingStakesOpen(db),'aura_inactive','Les mises et dotations d’Aura ne sont pas ouvertes.')
}
export async function checkFencingStake(db:Db,a:Actor,person:string,amount:number){
 if(!amount)return
 const balance=await auraBalance(db,a,person)
 requireThat(balance&&balance.available>=amount,'aura_insuffisante','Aura disponible insuffisante pour cet engagement.')
}
async function account(db:Db,person:string){
 const r=await one<{account:string}>(db,'SELECT account FROM people WHERE id=$1',[person])
 requireThat(r?.account,'aura_personnage','Personnage indisponible.')
 return actorFor(r.account)
}
// The proposition records the proposer's express consent to an exact amount.
// The invitation acceptance supplies the second consent, then BOTH holds
// are written in the same serialized campaign transaction.
export async function reserveDuelStakes(db:Db,d:DuelFunding,actor:Actor){
 await assertFundingOpen(db,d)
 if(!d.stake)return
 await ownAura(db,actor,d.invited)
 for(const h of duelHolds(d).filter(h=>h.code==='duel-escrime')){
  const a=await account(db,h.person)
  requireThat(await reserveAura(db,a,h.person,h.amount,h.code,h.reference)==='reserved','aura_réservation','Cette mise n’est plus réservable.')
 }
}
export async function reserveDuelPatron(db:Db,d:DuelFunding,actor:Actor){
 await assertFundingOpen(db,d)
 requireThat(d.patron&&d.prize>0,'mécène','Aucune dotation prévue.')
 const h=duelHolds(d).find(h=>h.code==='dotation-escrime')!
 requireThat(await reserveAura(db,actor,h.person,h.amount,h.code,h.reference)==='reserved','aura_réservation','Cette dotation n’est plus réservable.')
}
export async function verifyDuelFunding(db:Db,d:DuelFunding){
 await assertFundingOpen(db,d)
 requireThat(!d.patron||d.patron_accepted_at,'mécène','Le mécène doit accepter et réserver sa dotation.')
 for(const h of duelHolds(d)){
  await ownAura(db,await account(db,h.person),h.person)
  const r=await one(db,`SELECT 1 FROM aura_reservations
   WHERE reference=$1 AND person=$2 AND amount=$3 AND action_code=$4 AND state='reserved' FOR UPDATE`,[h.reference,h.person,h.amount,h.code])
  requireThat(r,'aura_réservation','La mise ou dotation convenue n’est plus réservée. Annulez le duel si nécessaire.')
 }
}
// Refund means release, not create new points. Release is allowed even if
// Aura is later closed, a participant suspended, or no sponsor has consented.
export async function releaseDuelFunding(db:Db,d:DuelFunding){
 for(const h of duelHolds(d))await db.query(`UPDATE aura_reservations SET state='released',resolved_at=now()
  WHERE reference=$1 AND person=$2 AND amount=$3 AND action_code=$4 AND state='reserved'`,[h.reference,h.person,h.amount,h.code])
}
export async function settleDuelFunding(db:Db,d:DuelFunding,a:Actor,winner:string|null){
 requireThat(winner===null||winner===d.proposer||winner===d.invited,'duel','Vainqueur inconnu.')
 if(!winner){await releaseDuelFunding(db,d);return}
 await verifyDuelFunding(db,d)
 if(!d.stake&&!d.prize)return
 await ownAura(db,await account(db,winner),winner)
 const moves:Move[]=[]
 if(d.stake)moves.push({asset:'I',units:d.stake,from:personalAccount(winner===d.proposer?d.invited:d.proposer),to:personalAccount(winner)})
 if(d.patron&&d.prize)moves.push({asset:'I',units:d.prize,from:personalAccount(d.patron),to:personalAccount(winner)})
 await db.query('INSERT INTO aura_wallets(person) VALUES($1) ON CONFLICT DO NOTHING',[winner])
 // All writes, including releasing holds, are atomic with the duel result.
 // Winner retains their own stake and receives the loser's stake and prize.
 await releaseDuelFunding(db,d)
 await post(db,{id:'aura/duel/'+d.id,cycle:null,kind:'aura-duel',label:'Ballet des Lames · résultat du duel',actor:a.id,
  detail:{duel:d.id,winner,stake:d.stake,patron:d.patron,prize:d.prize,rules:'V5.5'}},moves)
 await audit(db,a.id,'escrime-aura-résultat',d.id)
}
export async function cancelDuelFunding(db:Db,d:DuelFunding,reason:string){
 await releaseDuelFunding(db,d)
 await db.query("UPDATE fencing_duels_v55 SET state='retiré',ended_at=now(),cancellation_note=$2 WHERE id=$1",[d.id,reason])
 const contacts=await rows<{account:string}>(db,'SELECT DISTINCT account FROM people WHERE id=ANY($1::uuid[]) AND account IS NOT NULL',[[d.proposer,d.invited,...(d.patron?[d.patron]:[])]])
 for(const c of contacts)await notify(db,c.account,'Un défi du Ballet des Lames a été annulé ; les réservations d’Aura ont été libérées.')
}
export async function cancelFencingDuelsAtDeath(db:Db,person:string){
 // A dying character's own released Aura then follows the ordinary death
 // rules; other participants' funds remain in their own Nexus.
 const duels=await rows<DuelFunding>(db,`SELECT * FROM fencing_duels_v55 WHERE $1 IN(proposer,invited,patron)
   AND state IN ('proposé','accepté','autorisé') ORDER BY id FOR UPDATE`,[person])
 for(const d of duels)await cancelDuelFunding(db,d,'Décès reconnu d’un participant ou du mécène.')
}
