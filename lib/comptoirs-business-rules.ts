import {comptoirEnabled} from './comptoirs-rules'
export const businessEnabled=()=>comptoirEnabled()&&process.env.OUTRECIEL_COMPTOIRS_AFFAIRES==='1'
export const storefrontsEnabled=()=>businessEnabled()||(comptoirEnabled()&&process.env.OUTRECIEL_ENSEIGNES==='1')
export const businessPath='/jeu/comptoirs-affaires'
export const businessOfficePath='/regie/comptoirs-affaires'
export const shareTotal=10000
export const companyWallet=(id:string)=>'séquestre:comptoirs/compagnie/'+id
export const strictMajority=(shares:number)=>Number.isInteger(shares)&&shares>shareTotal/2&&shares<=shareTotal
export function distribute(amount:number,owners:{person:string;shares:number}[]){
 if(!Number.isSafeInteger(amount)||amount<1||amount>1000000||!owners.length||new Set(owners.map(x=>x.person)).size!==owners.length||owners.some(x=>!Number.isInteger(x.shares)||x.shares<1)||owners.reduce((s,x)=>s+x.shares,0)!==shareTotal)throw Error('Répartition invalide.')
 // Largest remainders; deterministic tie-break. All credits distributed, no creation.
 const allocation=owners.map(x=>({person:x.person,units:Math.floor(amount*x.shares/shareTotal),remainder:amount*x.shares%shareTotal}))
 let remaining=amount-allocation.reduce((s,x)=>s+x.units,0)
 allocation.sort((a,b)=>b.remainder-a.remainder||a.person.localeCompare(b.person))
 for(const x of allocation)if(remaining>0){x.units++;remaining--}
 return allocation.map(({person,units})=>({person,units}))
}
export function splitCommission(total:number,bps:number){
 if(!Number.isSafeInteger(total)||total<1||total>1000000||!Number.isInteger(bps)||bps<0||bps>10000)throw Error('Commission invalide.')
 const commission=Math.floor(total*bps/10000)
 return {commission,proceeds:total-commission}
}
