import { audit, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, openForOrders, personalAccount, post } from './economy-ledger'
import { reserveAura } from './aura'
import { amount, payerFor, uuid, type Professional } from './professional'

export const collectiveBudget = { C:6, V:3, A:3, I:8 } as const
type Funding = {id:string;expedition:string;person:string;owner:string;asset:'C'|'V'|'A'|'I';units:number;spent:number;fief:string|null;state:string}
export async function releaseCollectiveFunding(db:Db,a:Actor,expedition:string,cycle:number,person?:string) {
  for (const x of await rows<Funding>(db,"SELECT * FROM collective_funding_v51 WHERE expedition=$1 AND state='réservé' AND ($2::uuid IS NULL OR person=$2) ORDER BY id",[expedition,person??null])) {
    if(x.asset==='I') {
      const reservation=await one(db,'SELECT state FROM aura_reservations WHERE reference=$1',['collectif/'+x.id])
      requireThat(reservation && ['reserved','released'].includes(reservation.state),'budget','Cet engagement a déjà été consommé.')
      await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1 AND state='reserved'",['collectif/'+x.id])
    } else await post(db,{id:'collectif/remboursement/'+x.id,cycle,kind:'expédition',label:'Réserve du voyage libérée',actor:a.id,detail:{expedition,contribution:x.id}},
      [{asset:x.asset,units:x.units-x.spent,from:'séquestre:collectif/'+x.id,to:x.owner,fief:x.fief??undefined}])
    await db.query("UPDATE collective_funding_v51 SET state='libéré' WHERE id=$1",[x.id])
    await audit(db,a.id,'collectif-réserve-libérée',x.id)
  }
}
export async function fundCollective(db:Db,a:Actor,p:Professional,e:Record<string,any>,f:Fields) {
  const n=await openForOrders(db,Number(f.cycle))
  requireThat(f.accord==='oui','consentement','Confirmez votre contribution au budget annoncé.')
  const asset=f.ressource as keyof typeof collectiveBudget, units=amount(f.quantite,1000), id=uuid(f.contribution)
  requireThat(Object.hasOwn(collectiveBudget,asset) && units>0,'budget','Choisissez une ressource et un montant positif.')
  const owner=asset==='I'?personalAccount(p.id):await payerFor(db,p,a,f.compte)
  const fief=['V','A'].includes(asset)?f.depot:null
  if(fief) requireThat(await one(db,'SELECT 1 FROM fiefs WHERE id=$1 AND controller=$2 AND holder=$2',[fief,p.house]),'dépôt','Choisissez un dépôt autorisé de votre Maison.')
  requireThat(!['V','A'].includes(asset)||fief,'dépôt','Un dépôt est nécessaire pour les matières.')
  const prior=await one<Funding>(db,'SELECT * FROM collective_funding_v51 WHERE id=$1',[id])
  if(prior) {requireThat(prior.expedition===e.id && prior.person===p.id && prior.owner===owner && prior.asset===asset && prior.units===units && prior.fief===fief,'référence','Cette contribution désigne un autre engagement.');return}
  const total=await one(db,`SELECT coalesce(sum(f.units),0)::int n FROM collective_funding_v51 f
    WHERE expedition=$1 AND asset=$2 AND state='réservé' AND (asset<>'I' OR EXISTS(SELECT 1 FROM aura_reservations r WHERE r.reference='collectif/'||f.id::text AND r.state='reserved'))`,[e.id,asset])
  requireThat(total!.n+units<=collectiveBudget[asset],'budget','Cette contribution dépasserait le budget annoncé.')
  if(asset==='I') await reserveAura(db,a,p.id,units,'expédition-collective','collectif/'+id)
  else {
    requireThat(await available(db,owner,asset,fief??undefined)>=units,'provision','La provision disponible est insuffisante.')
    await post(db,{id:'collectif/réserve/'+id,cycle:n,kind:'expédition',label:'Contribution réservée au voyage',actor:a.id,detail:{expedition:e.id,contribution:id}},
      [{asset,units,from:owner,to:'séquestre:collectif/'+id,fief:fief??undefined}])
  }
  await db.query('INSERT INTO collective_funding_v51(id,expedition,person,owner,asset,units,fief) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,e.id,p.id,owner,asset,units,fief])
}
