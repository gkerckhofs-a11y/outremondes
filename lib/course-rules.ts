export const freightPlans = [
  {name:'Économique', price:75, risk:150, min:40,max:80},
  {name:'Régulier', price:100, risk:100, min:25,max:60},
  {name:'Sécurisé', price:150, risk:65, min:20,max:40},
  {name:'Escorté', price:200, risk:35, min:10,max:30},
  {name:'Blindé', price:300, risk:15, min:5,max:20},
] as const

function bounded(n:number,low:number,high:number){
  if(!Number.isSafeInteger(n)||n<low||n>high)throw new RangeError('Barème de course invalide')
  return n
}
export function freightQuote(plan:number,base:number,natural:number,hostile:number[]=[],patrolled=false){
  const f=freightPlans[bounded(plan,0,freightPlans.length-1)]
  const threats=hostile.map(x=>bounded(x,0,100)).sort((a,b)=>b-a).slice(0,2)
  const safe=threats.reduce((p,x)=>p*(1-x/100),1-bounded(natural,0,100)/100)
  return {cost:Math.ceil(bounded(base,1,1e9)*f.price/100),basisPoints:Math.min(4000,Math.round((1-safe)*f.risk*(patrolled?75:100)))}
}
export function freightLoss(units:number,plan:number,draw:number){
  const f=freightPlans[bounded(plan,0,freightPlans.length-1)]
  const percent=f.min+Math.floor(bounded(draw,0,9999)*(f.max-f.min+1)/10000)
  bounded(units,1,1e9)
  return Math.min(units===1?1:units-1,Math.max(1,Math.round(units*percent/100)))
}
export function splitPrize(total:number,percent:number){
  const sponsor=Math.floor(bounded(total,0,1e9)*bounded(percent,50,70)/100)
  return {sponsor,company:total-sponsor}
}

export const passages=['Économique','Régulier','Sécurisé','Escorté','Sous haute protection'] as const
export function passageQuote(plan:number,base:number,natural:number,hostile:number[]=[],covered=false,patrolled=false){
  bounded(plan,0,4)
  const risk=[150,100,50,25,10][plan]*(patrolled?0.75:1)
  const price=[50,100,200,300,500][plan]
  const targeted=hostile.map(x=>bounded(x,0,100)/(covered?2:1)).sort((a,b)=>b-a).slice(0,2)
  const thresholds=[natural,...targeted].map((_,i,list)=>{
    const safe=list.slice(0,i+1).reduce((p,x)=>p*(1-x/100),1)
    return Math.max(100,Math.min(4000,Math.round((1-safe)*risk*100)))
  })
  bounded(natural,1,100)
  return {cost:Math.ceil(bounded(base,1,1e9)*price/100),thresholds}
}
export const routeRisk=(systems:number)=>systems<=2?5:systems===3?10:15

export function corridorRisk(route:readonly string[],danger:ReadonlyMap<string,number>,base=routeRisk(route.length)){
  return route.reduce((risk,id)=>Math.max(risk,danger.get(id)??0),base)
}
