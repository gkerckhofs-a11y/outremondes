import data from '../data/comptoirs-v60.json'
import illustrations from '../data/comptoirs-illustrations.json'
export const comptoirCatalogue=data.objects
export const comptoirRecipes=data.recipes
export const comptoirEnabled=()=>process.env.OUTRECIEL_COMPTOIRS_V60==='1'
export const comptoirProductionEnabled=()=>comptoirEnabled()&&process.env.OUTRECIEL_COMPTOIRS_PRODUCTION==='1'
export const comptoirPath='/jeu/comptoirs-imperium'
export const comptoirOfficePath='/regie/comptoirs-imperium'
export const modelId=(n:number)=>'6c060000-0000-4000-8000-'+n.toString(16).padStart(12,'0')
export const recipeId=(n:number)=>'6c060001-0000-4000-8000-'+n.toString(16).padStart(12,'0')
export const itemByNumber=(n:number)=>comptoirCatalogue.find(x=>x.number===n)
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
