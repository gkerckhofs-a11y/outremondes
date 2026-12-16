import {transportNetwork} from './marches'
import {commercialRoutes} from './shop-plan'
import {audit,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {publicWorlds} from './atlas'
import {civilPresence} from './civil-travel'
import {imperialShop,imperialShopFor} from './comptoirs-rules'

export const nearby=(address:string|null|undefined,position:string|null)=>!address||address===position

export async function commercialMap(db:Db,person:string){
 const [position,addresses]=await Promise.all([
   civilPresence(db,person),
   rows<{shop:string;world:string}>(db,'SELECT shop,world FROM comptoir_addresses')
 ])
 const map=new Map(addresses.map(a=>[a.shop,a.world]))
 return {position,map,canEnter:(shop:string)=>nearby(map.get(shop),position.world)}
}

export async function requireLocalPurchase(db:Db,person:string,shops:string[]){
 const {canEnter}=await commercialMap(db,person)
 requireThat(shops.every(canEnter),'commerce-distance','Rejoignez la planète de chaque boutique avant de confirmer. Aucun achat effectué.')
}

export async function requireImperialPurchase(db:Db,person:string,numbers:number[]){
 const shops=numbers.map(n=>{
   const shop=imperialShopFor(n)
   requireThat(shop,'comptoir-objet','Boutique inconnue.')
   return shop.id
 })
 await requireLocalPurchase(db,person,shops)
}

export async function assignAddress(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 requireThat(f.confirmation==='oui','commerce-adresse','Confirmez cette adresse.')
 const shop=f.boutique,world=f.monde
 requireThat(shop&&(imperialShop(shop)||await one(db,'SELECT 1 FROM secrets_shops WHERE id::text=$1',[shop])),
  'commerce-adresse','Établissement inconnu.')
 requireThat(world,'commerce-adresse','Choisissez un monde publié.')
 const [planets,network]=await Promise.all([publicWorlds(db,world),transportNetwork(db)])
 const planet=planets.find(w=>w.id===world)
 requireThat(planet,'commerce-adresse','Choisissez un monde publié.')
 requireThat(commercialRoutes(network).has(planet.system),'commerce-adresse','Aucune route ouverte depuis Solance. Vérifiez les passages avant de localiser cette boutique.')
 const old=await one(db,'SELECT revision FROM comptoir_addresses WHERE shop=$1 FOR UPDATE',[shop])
 requireThat(String(old?.revision??0)===f.revision,'commerce-adresse','Adresse modifiée. Rechargez le registre.')
 if(old)await db.query('UPDATE comptoir_addresses SET world=$2,revision=revision+1 WHERE shop=$1',[shop,world])
 else await db.query('INSERT INTO comptoir_addresses(shop,world) VALUES ($1,$2)',[shop,world])
 await audit(db,a.id,'comptoir-adresse',shop,world)
}

export async function localTrade(db:Db,person:string,offer:string){
 const shop=await one(db,'SELECT s.world FROM comptoir_shop_offers l JOIN comptoir_shops s ON s.id=l.shop WHERE l.offer=$1',[offer])
 return !shop?.world||nearby(shop.world,(await civilPresence(db,person)).world)
}
