// Shared, bounded checkout payload. The server still verifies every offer against its locked stock.
export type CartLine={number:number;quantity:number;price:number;revision:number;version:number}
export const cartLimits={lines:50,units:1000,credits:1000000} as const
const integer=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max
export function parseComptoirCart(raw:string):{lines:CartLine[];total:number;units:number}|null{
 if(typeof raw!=='string'||raw.length>12000)return null
 let data:unknown
 try{data=JSON.parse(raw)}catch{return null}
 if(!Array.isArray(data)||data.length<1||data.length>cartLimits.lines)return null
 const lines:CartLine[]=[],seen=new Set<number>()
 let total=0,units=0
 for(const x of data){
  if(!x||typeof x!=='object'||Array.isArray(x))return null
  const {number,quantity,price,revision,version}=x
  if(!integer(number,1,50)||seen.has(number)||!integer(quantity,1,cartLimits.units)||!integer(price,1,cartLimits.credits)||!integer(revision,1,2147483647)||!integer(version,1,2147483647))return null
  seen.add(number);total+=quantity*price;units+=quantity
  if(total>cartLimits.credits||units>cartLimits.units)return null
  lines.push({number,quantity,price,revision,version})
 }
 return {lines:lines.sort((a,b)=>a.number-b.number),total,units}
}
