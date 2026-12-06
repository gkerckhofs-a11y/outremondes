import { available,houseAccount,post } from './economy-ledger'
import type { Db } from './db'
import type { MapSite } from './war-command'
import type { Army,Order,resolveLand } from './war-resolver'

type Land=ReturnType<typeof resolveLand>
export async function resolveSpecialOrders(db:Db,cycle:number,armies:Army[],orders:Record<string,Order>,land:Land,
  sites:Map<string,MapSite>,control:Map<string,string>,depots:Map<string,string>,reserved:Map<string,string>,fees:Map<string,number>,reasons:Map<string,string>) {
  const events=new Map<string,string>(),groupAt=new Map(armies.map(g=>[g.origin,g]))
  const candidates=armies.filter(g=>orders[g.id]?.action==='réorganiser' && orders[g.id].detach?.length)
  const contested=new Set(land.held)
  for(const battle of land.battles)for(const side of [...battle.attackers,battle.defenders]) {
    const origin=armies.find(g=>g.id===side?.group)?.origin
    if(origin)contested.add(origin)
  }
  for(const g of armies) {
    const o=orders[g.id],p=land.positions.find(p=>p.id===g.id)
    if(!o?.target||!p||!['assiéger','réorganiser'].includes(o.action))continue
    const site=sites.get(o.target)!
    if(p.place!==g.origin||contested.has(g.origin)||!p.units.length) {reasons.set(g.id,'Opération interrompue par un engagement à l’origine.');continue}
    if(o.action==='assiéger') {
      const depot=reserved.get(g.id)
      if(!depot||control.get(depot)!==g.house || control.get(site.id)!==site.controller || !site.fort) {
        reasons.set(g.id,'Le bastion ou le dépôt a changé de contrôle.');continue
      }
      await post(db,{id:'siège/'+cycle+'/'+g.id,cycle,kind:'siège',label:'Alliage engagé au siège du bastion',detail:{house:g.house,fief:site.id,depot}},
        [{asset:'A',units:1,from:houseAccount(g.house),to:'puits:siège',fief:depot}])
      await db.query("UPDATE eco_buildings SET damaged=true WHERE fief=$1 AND kind='fortification' AND active_from<=$2",[site.id,cycle])
      fees.set(g.id,2);events.set(g.id,'Bastion de '+site.name+' neutralisé pour le prochain cycle.');continue
    }
    const units=o.detach??[]
    if(!units.length)continue
    const recipient=groupAt.get(site.id),destination=land.positions.find(x=>x.place===site.id)
    const targetOrder=recipient&&orders[recipient.id]
    const reciprocal=recipient && destination?.id===recipient.id && recipient.house===g.house && targetOrder?.action==='réorganiser' && targetOrder.target===g.origin && !targetOrder.detach?.length
    if(contested.has(site.id)||control.get(site.id)!==g.house||!units.every(u=>p.units.includes(u))
      ||candidates.filter(c=>orders[c.id].target===site.id).length!==1
      ||(recipient||destination ? !reciprocal || units.length+destination!.units.length>3 : units.length===p.units.length)) {
      reasons.set(g.id,'Transfert suspendu. Vérifiez la place disponible, les accords concordants et les cohortes survivantes.');continue
    }
    const next=recipient?.id??'détachement-'+cycle+'-'+g.id
    if(!recipient)await db.query('INSERT INTO war_groups(id,house,place,depot) VALUES($1,$2,$3,$4)',[next,g.house,site.id,depots.get(g.id)||g.origin])
    await db.query('UPDATE war_units SET army=$1 WHERE army=$2 AND id=ANY($3) AND retired IS NULL',[next,g.id,units])
    p.units=p.units.filter(id=>!units.includes(id))
    if(!p.units.length)p.place=null
    if(destination)destination.units.push(...units)
    fees.set(g.id,1);events.set(g.id,units.length+' cohorte(s) transférée(s) à '+site.name+'.')
    if(recipient)events.set(recipient.id,units.length+' cohorte(s) accueillie(s).')
  }
  return events
}

export async function allocateSiegeAlloy(db:Db,house:string,depot:string,used:Map<string,number>) {
  if(!depot)return false
  const key=house+'/'+depot,n=used.get(key)??0
  if(await available(db,houseAccount(house),'A',depot)<=n)return false
  used.set(key,n+1)
  return true
}
