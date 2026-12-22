import { one, rows, requireThat, type Actor, type Db, type Fields } from './db'
import { available, authority, houseAccount, onDuty, openForOrders, post, storage, type Move } from './economy-ledger'
import { localFreight, materials } from './economy-rules'

import {individualModule} from './individual-modules'
import {ransomEnabled} from './ransoms'
import {hazards,patrols,traceRaid} from './course-watch'
import {createHash} from 'node:crypto'
import {transportNetwork} from './marches'
import {corridorRisk,freightLoss,freightQuote,splitPrize} from './course-rules'

export async function freightRiskEnabled(db:Db,cycle:number){
  return await ransomEnabled(db)&&!!await individualModule(db,'corsaires',cycle)
}
const escrow = (id: string) => 'séquestre:' + id
const transit = (id: string) => 'transit:' + id
function cargo(f: Record<string, unknown>) {
  return { V: Number(f.v), A: Number(f.a), N: Number(f.n) }
}
const acceptsFreight = `b.controller=$1 AND (b.holder=$1 OR (b.holder IS NULL AND EXISTS(
  SELECT FROM frontier_colonies_v51 p WHERE p.world=b.id AND p.house=$1 AND p.state='chantier')))`

export async function localFreightDepots(db:Db,house:string) {
  return rows<{id:string;name:string;system_name:string;source:boolean}>(db,`SELECT b.id,b.name,b.system_name,coalesce(b.holder=$1,false) AS source
    FROM fiefs b WHERE ${acceptsFreight} ORDER BY b.system_name,b.name,b.id`,[house])
}

export function freightStarts(worlds:Awaited<ReturnType<typeof localFreightDepots>>,closed=new Set<string>()){
  const open=worlds.filter(w=>!closed.has(w.id))
  return open.filter(w=>w.source&&open.some(v=>w.system_name===v.system_name&&v.id!==w.id))
}
async function route(db: Db, house: string, origin: string, destination: string) {
  return one(db, `SELECT a.name start,b.name finish FROM fiefs a JOIN fiefs b ON b.system_name=a.system_name
    WHERE a.id=$2 AND b.id=$3 AND a.id<>b.id AND a.holder=$1 AND a.controller=$1
    AND ${acceptsFreight}`, [house, origin, destination])
}
export async function freightList(db: Db, house: string) {
  return rows(db, `SELECT c.id,c.state,c.cycle,c.v,c.a,c.n,c.reason,c.delivered,c.premium,c.protection,a.name start,b.name finish FROM eco_freight c JOIN fiefs a ON a.id=c.origin
    JOIN fiefs b ON b.id=c.destination WHERE c.house=$1 ORDER BY c.cycle DESC,c.created_at DESC,c.id LIMIT 40`, [house])
}
async function returnFee(db: Db, id: string, house: string, cycle: number) {
  await post(db, { id: 'fret/retrait/' + id, kind: 'retrait-fret', cycle, label: 'Fret local · crédit libéré', detail: { convoi: id, house } },
    [{ asset: 'C', units: localFreight.cost+Number((await one(db,'SELECT premium FROM eco_freight WHERE id=$1',[id]))!.premium), from: escrow(id), to: houseAccount(house) }])
}
export async function freightOrder(db: Db, a: Actor, f: Fields) {
  const cycle = await openForOrders(db, Number(f.cycle))
  const { member, owner } = await onDuty(db, a, true)
  const id = f.id
  requireThat(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id), 'référence', 'Rechargez le formulaire de convoi.')
  const prior = await one(db, 'SELECT * FROM eco_freight WHERE id=$1', [id])
  if (f.operation === 'retirer') {
    requireThat(prior && prior.house === member.house && prior.cycle === cycle && ['préparé', 'retiré'].includes(prior.state), 'convoi', 'Ce convoi ne peut pas être retiré.')
    if (prior.state === 'retiré') return
    await db.query("UPDATE eco_freight SET state='retiré',reason='Retiré avant le départ' WHERE id=$1", [id])
    await returnFee(db, id, member.house, cycle)
    return
  }
  requireThat(f.operation === 'préparer', 'convoi', 'Action de transport inconnue.')
  const { origine, destination } = f, lot = cargo(f)
  for (const k of materials) requireThat(/^[0-8]$/.test(f[k.toLowerCase()]) && Number.isInteger(lot[k]), 'cargaison', 'Indiquez les unités entières à transporter.')
  const units = lot.V + lot.A + lot.N
  requireThat(units > 0 && units <= localFreight.capacity, 'cargaison', 'Un convoi local transporte de une à huit unités au total.')
  if (prior) {
    requireThat(prior.house === member.house && prior.actor === a.id && prior.cycle === cycle && prior.origin === origine &&
      prior.destination === destination && prior.v === lot.V && prior.a === lot.A && prior.n === lot.N && (prior.protection==null?!f.protection:String(prior.protection)===f.protection), 'référence', 'Cette référence appartient à un autre convoi.')
    return
  }
  requireThat(!await (await import('./college-watch')).closedFreight(db,cycle,origine,destination),'quarantaine','Quarantaine totale sur cet itinéraire.')
  requireThat(await route(db, member.house, origine, destination), 'itinéraire', 'Choisissez deux dépôts contrôlés par la Maison dans le même système.')
  const risk=await freightRiskEnabled(db,cycle)
  requireThat(risk?/^[0-4]$/.test(f.protection):!f.protection,'convoi','Les conditions du fret ont changé. Rechargez la page.')
  const plan=risk?Number(f.protection):null
  const cost=plan===null?localFreight.cost:freightQuote(plan,localFreight.cost,10).cost
  requireThat(await available(db,owner,'C')>=cost,'crédits','La trésorerie ne couvre pas ce transport.')
  for (const k of materials) requireThat(await available(db, owner, k, origine) >= lot[k], 'stock', 'La cargaison dépasse le stock disponible au départ.')
  await db.query('INSERT INTO eco_freight(id,cycle,house,actor,origin,destination,v,a,n,protection,premium,raid_seed) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CASE WHEN $10::smallint IS NOT NULL THEN gen_random_uuid() END)',
    [id, cycle, member.house, a.id, origine, destination, lot.V, lot.A, lot.N,plan,cost-localFreight.cost])
  await post(db, { id: 'fret/réserve/' + id, cycle, kind: 'réserve-fret', label: 'Fret local · crédit séquestré', actor: a.id, detail: { convoi: id, house: member.house } },
    [{ asset: 'C', units: cost, from: owner, to: escrow(id) }])
}
export async function resolveFreight(db: Db, cycle: number) {
  const results = []
  for (const f of await rows(db, "SELECT * FROM eco_freight WHERE state IN ('préparé','en transit') AND cycle<=$1 ORDER BY cycle,created_at,id", [cycle])) {
    const lot = cargo(f), owner = houseAccount(f.house)
    const result = { convoi: f.id, résultat: 'livré' }
    if(await (await import('./college-watch')).closedFreight(db,cycle,f.origin,f.destination)){
      result.résultat='En attente de la levée de quarantaine'
      results.push(result)
      continue
    }
    if (f.state === 'préparé') {
      const delegate = await authority(db, { id: f.actor, elevated: false }, f.house)
      if (!delegate.manage || !await route(db, f.house, f.origin, f.destination)) {
        result.résultat = 'Retiré avant départ · mandat ou droit de dépôt expiré'
        await db.query("UPDATE eco_freight SET state='retiré',reason=$2 WHERE id=$1", [f.id, result.résultat])
        await returnFee(db, f.id, f.house, cycle)
        results.push(result)
        continue
      }
      // Release the exact reservation, place the complete lot in transit and settle the single local fee.
      await db.query("UPDATE eco_freight SET state='en transit',departed=$2 WHERE id=$1", [f.id, cycle])
      const moves: Move[] = [{ asset: 'C', units: localFreight.cost+f.premium, from: escrow(f.id), to: 'puits:fret-local' }]
      for (const k of materials) {
        requireThat(await available(db, owner, k, f.origin) >= lot[k], 'bilan', 'Une réservation de fret est sans couverture.')
        moves.push({ asset: k, units: lot[k], from: owner, to: transit(f.id), fief: f.origin })
      }
      await post(db, { id: 'fret/départ/' + f.id, cycle, kind: 'départ-fret', label: 'Départ du convoi local', detail: { convoi: f.id, house: f.house } }, moves)
    }
    if (await one(db,'SELECT 1 FROM war_blockades WHERE cycle=$1 AND fief=$2 AND house<>$3',[cycle,f.destination,f.house])) {
      result.résultat='En attente de la levée du blocus'
      await db.query('UPDATE eco_freight SET reason=$2 WHERE id=$1',[f.id,result.résultat])
      results.push(result)
      continue
    }
    const { used, cap } = await storage(db, f.destination, cycle)
    const accepts = await one(db, `SELECT 1 FROM fiefs b WHERE b.id=$2 AND ${acceptsFreight}`, [f.house, f.destination])
    if (!accepts || materials.some(k => used[k] + lot[k] > cap[k])) {
      result.résultat = accepts ? 'En attente de place pour la cargaison entière' : 'En attente de droit de dépôt'
      await db.query('UPDATE eco_freight SET reason=$2 WHERE id=$1', [f.id, result.résultat])
    } else {
      const {moves,reason}=await freightDelivery(db,cycle,{origin:f.origin,destination:f.destination,house:f.house,protection:f.protection,raid_seed:f.raid_seed},lot,transit(f.id),owner)
      if(reason)result.résultat=reason
      await post(db, { id: 'fret/remise/' + f.id, cycle, kind: 'livraison-fret', label: 'Remise du convoi local', detail: { convoi: f.id, house: f.house } },
        moves)
      await db.query("UPDATE eco_freight SET state='livré',reason=$3,delivered=$2 WHERE id=$1", [f.id, cycle,reason])
    }
    results.push(result)
  }
  return results
}
export async function checkFreight(db: Db) {
  const invalid = await one(db, `SELECT f.id FROM eco_freight f WHERE
    coalesce((SELECT total FROM eco_balances WHERE owner='séquestre:'||f.id::text AND resource='C'),0)
      <> CASE WHEN f.state='préparé' THEN $1::integer+f.premium ELSE 0 END
    OR EXISTS(SELECT FROM (VALUES('V',f.v),('A',f.a),('N',f.n)) l(r,q)
      WHERE coalesce((SELECT total FROM eco_balances WHERE owner='transit:'||f.id::text AND fief=f.origin AND resource=l.r),0)
      <> CASE WHEN f.state='en transit' THEN l.q ELSE 0 END) LIMIT 1`, [localFreight.cost])
  requireThat(!invalid, 'bilan', 'Les fonds ou la cargaison d’un convoi divergent du registre.')
}

// Shared by internal shipments and the outbound leg of material treaties.
export async function freightDelivery(db:Db,cycle:number,f:{origin:string;destination:string;house:string;protection:number|null;raid_seed:string|null},lot:{V:number;A:number;N:number},source:string,owner:string){
  const lost={V:0,A:0,N:0}
  let reason=''
  const prize:Move[]=[]
  // Frozen cycles must reproduce the preview exactly.
  if(f.raid_seed&&f.protection!=null&&await ransomEnabled(db)&&await one(db,"SELECT FROM individual_cycle_modules WHERE module='corsaires' AND cycle=$1",[cycle])){
    const network=await transportNetwork(db)
    const stops=await rows(db,'SELECT DISTINCT system_name FROM fiefs WHERE id IN ($1,$2)',[f.origin,f.destination])
    const zones=stops.map(s=>network.orbitId(s.system_name)).filter((id):id is string=>!!id)
    const danger=await hazards(db,cycle)
    const escort=await patrols(db,f.house,cycle)
    const protectedRoute=zones.some(id=>escort.has(id))
    const contracts=await rows(db,`SELECT m.id,m.sponsor,c.chance,c.zone FROM corsair_commissions m
      JOIN corsair_companies c ON c.id=m.company WHERE m.cycle=$1 AND m.rival=$2 AND m.scope<>'voyageurs' AND c.zone=ANY($3::text[])
      AND m.cargo_hits+(SELECT count(*) FROM corsair_draws d JOIN corsair_incidents i USING(journey) WHERE d.commission=m.id)<least(3,c.capacity)
      ORDER BY c.chance DESC,m.id LIMIT 2`,[cycle,f.house,zones])
    let counter=0
    const draw=()=>Math.floor(createHash('sha256').update(f.raid_seed+'/'+counter++).digest().readUInt32BE(0)*10000/4294967296)
    const roll=draw()
    const plan=f.protection
    const hit=[0,1,2].find(i=>roll<freightQuote(plan,localFreight.cost,corridorRisk(zones,danger,10),contracts.slice(0,i).map(c=>c.chance),protectedRoute).basisPoints)
    if(hit!==undefined){
      const units=materials.flatMap(k=>Array<typeof k>(lot[k]).fill(k))
      const count=freightLoss(units.length,f.protection,draw())
      for(let i=0;i<count;i++){
        const [k]=units.splice(Math.floor(draw()*units.length/10000),1)
        lost[k]++
      }
      const mandate=contracts[hit-1]
      if(mandate){
        const system=network.systemById.get(mandate.zone)?.name
        await traceRaid(db,mandate.id,source,cycle,'pillage')
        await db.query('UPDATE corsair_commissions SET cargo_hits=cargo_hits+1 WHERE id=$1',[mandate.id])
        let share=splitPrize(count,60).sponsor
        const depots=await rows(db,`SELECT id FROM fiefs WHERE system_name=$1 AND controller=$2 AND holder=$2
          AND NOT EXISTS(SELECT FROM war_blockades WHERE cycle=$3 AND fief=fiefs.id AND house<>$2) ORDER BY id`,[system,mandate.sponsor,cycle])
        for(const depot of depots){
          if(!share)break
          const space=await storage(db,depot.id,cycle)
          for(const k of materials){
            const qty=Math.min(share,lost[k],space.cap[k]-space.used[k])
            if(qty<=0)continue
            prize.push({asset:k,units:qty,from:source,to:houseAccount(mandate.sponsor),fief:f.origin,arrival:depot.id})
            share-=qty
          }
          if(prize.length)break
        }
      }
      reason=(mandate?'Attaque corsaire':'Attaque pirate')+' · pertes sur le chargement initial · '+lost.V+' V · '+lost.A+' A · '+lost.N+' N'

    }
  }

  const moves:Move[]=[...prize,...materials.flatMap(k => [
          {asset:k,units:lot[k]-lost[k],from:source,to:owner,fief:f.origin,arrival:f.destination},
          {asset:k,units:lost[k]-(prize.find(m=>m.asset===k)?.units??0),from:source,to:'puits:pirates',fief:f.origin}
        ])]
  return {moves,reason,lost}
}
