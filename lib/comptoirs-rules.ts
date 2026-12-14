import data from '../data/comptoirs-v60.json'
import illustrations from '../data/comptoirs-illustrations.json'
import shopData from '../data/comptoirs-boutiques.json'
export const comptoirCatalogue=data.objects
export const comptoirRecipes=data.recipes
export type ImperialShop={id:string;name:string;description:string;art:string|null;numbers:number[];brief:string}
export const imperialShops:readonly ImperialShop[]=shopData
export const imperialShop=(id:string)=>imperialShops.find(s=>s.id===id)
export const imperialShopFor=(n:number)=>imperialShops.find(s=>s.numbers.includes(n))
export const foundingStock=comptoirCatalogue.filter(c=>!c.deferred&&!c.exceptional&&c.suggestedStock>0)
export function eligibleFoundingStock(row:{revision:number;stock:number;selling:boolean;price:number},price:number){
 return row.revision===1&&row.stock===0&&!row.selling&&row.price===price
}
export const comptoirEnabled=()=>process.env.OUTRECIEL_COMPTOIRS_V60==='1'
export const comptoirProductionEnabled=()=>comptoirEnabled()&&process.env.OUTRECIEL_COMPTOIRS_PRODUCTION==='1'
export const comptoirPath='/jeu/comptoirs-imperium'
export const secretShopsPath=comptoirPath+'#echoppes'
export const comptoirOfficePath='/regie/comptoirs-imperium'
export const modelId=(n:number)=>'6c060000-0000-4000-8000-'+n.toString(16).padStart(12,'0')
export const recipeId=(n:number)=>'6c060001-0000-4000-8000-'+n.toString(16).padStart(12,'0')
export const itemByNumber=(n:number)=>comptoirCatalogue.find(x=>x.number===n)
export type ShopStock={
 number:number; model:string; published:boolean; price:number; stock:number; selling:boolean
 version:number; revision:number; illustration:string|null
}
export function storefrontOffers(stock:readonly ShopStock[]){
 return stock.flatMap(row=>{
  const item=itemByNumber(row.number),shop=imperialShopFor(row.number)
  if(!shop||!item||row.model!==modelId(row.number)||!row.published||!row.selling||row.stock<=0||item.deferred||item.exceptional)return []
  return [{item,shop,stock:row}]
 })
}
export const itemByModel=(id:string)=>comptoirCatalogue.find(x=>modelId(x.number)===id.toLowerCase())
export const comptoirArt=illustrations as Readonly<Record<string,string>>
export const comptoirIllustration=(number:number)=>comptoirArt[String(number)]??null
export function comptoirModelIllustration(id:string){const item=itemByModel(id);return item?comptoirIllustration(item.number):null}
export const forbiddenOrdinaryModel=(id:string)=>[6,26,27].includes(itemByModel(id)?.number??0)
export function totalPrice(price:number,quantity:number){
  if(!Number.isSafeInteger(price)||!Number.isSafeInteger(quantity)||price<1||quantity<1||quantity>1000||price*quantity>1000000)throw Error('Montant ou quantité invalide.')
  return price*quantity
}
export function restoredHealth(hp:number,number:number){
  if(!Number.isInteger(hp)||hp<1||hp>=3||![16,17].includes(number))return null
  return Math.min(3,hp+(number===16?1:2))
}
export function recipeCost(output:number){
  const r=comptoirRecipes.find(x=>x.output===output)
  if(!r)return null
  return r.ingredients.reduce((s,i)=>s+(itemByNumber(i.number)?.price??0)*i.units,0)
}
