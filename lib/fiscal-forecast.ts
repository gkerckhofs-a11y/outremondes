import { one, rows, type Actor, type Db } from './db'
import { economyTest, latestCycle, titledWorlds } from './economy-ledger'
import { fiefIncome } from './economy-rules'
import { applicablePolicies, fiscalScope, imperialContribution, imperialPolicy, levyAmount } from './feudal-tax'

type ForecastPact = {
  vassal:string; vassalName:string; liege:string; liegeName:string; basis:string; ceiling:number
}
export async function nextFiscalForecast(db:Db, actor:Actor) {
  if (!await economyTest(db)) return null
  const scope=await fiscalScope(db,actor)
  if (!scope) return null
  const cycle=((await latestCycle(db))?.number ?? 0)+1
  const [settings,common,policies,rights,worlds]=await Promise.all([
    one<{enabled:boolean}>(db,"SELECT enabled FROM individual_module_settings WHERE module='fiscalité'"),
    imperialPolicy(db,cycle),applicablePolicies(db,cycle,scope.house),
    rows<ForecastPact>(db,`SELECT r.vassal,v.name "vassalName",r.liege,l.name "liegeName",r.basis,r.ceiling
      FROM fiscal_current_rights r JOIN houses v ON v.id=r.vassal JOIN houses l ON l.id=r.liege
      WHERE $1 IN (r.vassal,r.liege) ORDER BY l.name,v.name,r.vassal`,[scope.house]),
    titledWorlds(db),
  ])
  const enabled=settings?.enabled===true
  const pacts=rights.map(right=>{
    const policy=policies.get(right.vassal)
    const exempt=policy?.exempt_until!=null && cycle<=policy.exempt_until
    const fiefs=worlds.flatMap(w=>{
      if (w.holder!==right.vassal) return []
      const income=fiefIncome(w)
      if (!income?.taxable) return []
      const {gross,admin}=income
      const imperial=enabled && common ? imperialContribution(gross,admin,common.rate) : 0
      const net=gross-admin-imperial
      const levy=enabled ? levyAmount(net,policy?.rate ?? 0,right.ceiling,exempt) : 0
      const netIfEnabled=gross-admin-(common ? imperialContribution(gross,admin,common.rate) : 0)
      return [{id:w.id,name:w.name,gross,admin,imperial,net,levy,retained:net-levy,
        maximum:levyAmount(netIfEnabled,right.ceiling,right.ceiling,false)}]
    })
    return {...right,rate:Number(policy?.rate ?? 0),exempt,fiefs,total:fiefs.reduce((n,f)=>n+f.levy,0),
      atCeiling:fiefs.reduce((n,f)=>n+f.maximum,0)}
  })
  return {cycle,enabled,house:scope.house,pacts,
    receivable:pacts.reduce((n,p)=>p.liege===scope.house?n+p.total:n,0),
    payable:pacts.reduce((n,p)=>p.vassal===scope.house?n+p.total:n,0)}
}
