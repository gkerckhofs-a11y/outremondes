import { randomUUID } from 'node:crypto'
import { auraEnabled, reserveAura, resolveAura } from './aura'
import { field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, openForOrders } from './economy-ledger'

function mobilisation(order: {action?:unknown;side?:unknown}) {
  if (order.action==='soutenir' && order.side==='attaque') return 'soutien-offensif'
  if (['attaquer','assiéger','bloquer'].includes(String(order.action))) return 'mobilisation-offensive'
  return null
}

export async function warAuraPrices(db:Db) {
  if (!await auraEnabled(db)) return null
  return rows<{code:string;points:number;version:string}>(db,`SELECT code,points,version FROM aura_action_policies
    WHERE enabled AND code IN ('mobilisation-offensive','soutien-offensif') ORDER BY code`)
}

export async function releaseWarAura(db:Db,cycle:number,army:string) {
  await db.query(`UPDATE aura_reservations r SET state='released',resolved_at=now()
    FROM war_aura_shares_v51 s WHERE r.reference=s.reservation AND r.state='reserved' AND s.cycle=$1 AND s.army=$2`,
    [cycle,army])
}

export async function releaseWarAuraAtDeath(db:Db,person:string,account:string) {
  const affected=await rows<{cycle:number;army:string}>(db,`SELECT DISTINCT o.cycle,o.army FROM war_orders o
    JOIN war_aura_shares_v51 s ON s.cycle=o.cycle AND s.army=o.army AND s.revision=o.revision
    JOIN aura_reservations r ON r.reference=s.reservation AND r.state='reserved'
    WHERE s.person=$1 OR o.issuer=$2`,[person,account])
  for (const order of affected) await releaseWarAura(db,order.cycle,order.army)
}

export async function prepareWarAura(db:Db,cycle:number,army:string,order: {action?:unknown;side?:unknown}) {
  const code=mobilisation(order)
  const prices=code ? await warAuraPrices(db) : null
  const terms=prices?.find(price=>price.code===code)
  requireThat(!prices || terms,'aura-barème','Le barème d’Aura de cet ordre offensif est fermé.')
  await releaseWarAura(db,cycle,army)
  return {cost:terms?.points??null,version:terms?.version??null}
}

type Mobilisation = {
  revision:number; aura_cost:number | null; aura_policy:string | null; warHouse:string;
  instructions:{action:string;side?:string;target?:string}; current:boolean;
}

async function mobilisationOrder(db:Db,cycle:number,army:string) {
  return one<Mobilisation>(db,`SELECT o.revision,o.aura_cost,o.aura_policy,o.instructions,g.house AS "warHouse",
    coalesce(w.active AND w.revision=o.warrant_revision AND coalesce(c.revision,0)=o.command_revision,false) AS current
    FROM war_orders o JOIN war_groups g ON g.id=o.army
    LEFT JOIN war_warrants w ON w.house=g.house AND w.cycle=o.cycle
    LEFT JOIN war_commands c ON c.army=o.army AND c.cycle=o.cycle
    WHERE o.cycle=$1 AND o.army=$2`,[cycle,army])
}

async function payers(db:Db,cycle:number,army:string,house:string) {
  return rows<{person:string;account:string}>(db,`SELECT p.id AS person,p.account FROM people p JOIN accounts a ON a.id=p.account
    JOIN seats s ON s.account=a.id AND s.house=p.house
    WHERE p.house=$3 AND p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended
      AND NOT EXISTS(SELECT FROM aura_wallets w WHERE w.person=p.id AND w.closed_at IS NOT NULL)
      AND (EXISTS(SELECT FROM titles t WHERE t.house=p.house AND t.person=p.id AND t.ended_at IS NULL)
        OR 'COMMANDEMENT'=ANY(p.skills) AND EXISTS(SELECT FROM war_commands c
          WHERE c.cycle=$1 AND c.army=$2 AND c.officer=p.account))`,[cycle,army,house])
}

function shares(db:Db,cycle:number,army:string,revision:number) {
  return rows<{person:string;reference:string;amount:number}>(db,`SELECT s.person,r.reference,r.amount
    FROM war_aura_shares_v51 s JOIN aura_reservations r ON r.reference=s.reservation AND r.person=s.person
    WHERE s.cycle=$1 AND s.army=$2 AND s.revision=$3 AND r.state='reserved' ORDER BY s.person`,
    [cycle,army,revision])
}

export async function warAuraDesk(db:Db,actor:Actor,cycle:number,army:string) {
  if (!await auraEnabled(db)) return null
  const order=await mobilisationOrder(db,cycle,army)
  if (!order?.aura_cost || !order.current) return null
  const signer=(await payers(db,cycle,army,order.warHouse)).find(candidate=>candidate.account===actor.id)
  if (!signer) return null
  const funding=await shares(db,cycle,army,order.revision)
  return {order,cost:order.aura_cost,funded:funding.reduce((total,part)=>total+part.amount,0),
    own:funding.find(part=>part.person===signer.person)?.amount??0}
}

export async function warAuraAction(db:Db,actor:Actor,f:Fields) {
  const cycle=await openForOrders(db,Number(f.cycle)), army=field(f,'groupe',200)
  const order=await mobilisationOrder(db,cycle,army)
  requireThat(order?.aura_cost && String(order.revision)===f.version,'version','Cet ordre a changé. Relisez la version à financer.')
  requireThat(f.accord==='oui','aura-consentement','Confirmez votre décision pour cette version de l’ordre.')
  const member=await activeMember(db,actor.id)
  requireThat(member,'personnage','Un personnage actif est nécessaire.')
  const funding=await shares(db,cycle,army,order.revision), own=funding.find(part=>part.person===member.id)
  if (f.operation==='retirer') {
    requireThat(own,'aura-réserve','Vous n’avez aucune part réservée sur cet ordre.')
    await resolveAura(db,actor,member.id,own.reference,'released')
    return
  }
  requireThat(f.operation==='signer' && order.current && !own &&
    (await payers(db,cycle,army,order.warHouse)).some(p=>p.person===member.id),
    'mandat','Le suzerain ou le général titulaire de la formation peut signer sa propre part, une fois par version.')
  const amount=Number(f.points), remaining=order.aura_cost-funding.reduce((total,part)=>total+part.amount,0)
  requireThat(/^\d+$/.test(f.points) && Number.isSafeInteger(amount) && amount>0 && amount<=remaining,
    'aura-montant','Indiquez un nombre entier de points dans la limite du montant restant.')
  const code=mobilisation(order.instructions)
  requireThat(code,'aura-barème','Cet ordre ne requiert pas de mobilisation en Aura.')
  const reference='ordre-militaire/'+randomUUID()
  await reserveAura(db,actor,member.id,amount,code,reference)
  await db.query(`INSERT INTO war_aura_shares_v51(cycle,army,revision,person,reservation) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(cycle,army,revision,person) DO UPDATE SET reservation=excluded.reservation`,
    [cycle,army,order.revision,member.id,reference])
}

export async function freezeWarAura(db:Db,cycle:number,army:string,valid:boolean) {
  const order=await mobilisationOrder(db,cycle,army)
  if (!order || !mobilisation(order.instructions)) return valid
  const enabled=await auraEnabled(db)
  if (!order.aura_cost) return valid && !enabled
  const funding=await shares(db,cycle,army,order.revision)
  const signers=await payers(db,cycle,army,order.warHouse)
  const ready=valid && enabled && order.current && funding.every(part=>signers.some(signer=>signer.person===part.person)) &&
    funding.reduce((total,part)=>total+part.amount,0)===order.aura_cost
  if (!ready) {
    await releaseWarAura(db,cycle,army)
    return false
  }
  for (const part of funding) {
    const signer=signers.find(s=>s.person===part.person)!
    await resolveAura(db,{id:signer.account,elevated:false},part.person,part.reference,'committed')
  }
  return true
}
