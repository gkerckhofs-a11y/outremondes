import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {storefrontOffers,comptoirArt,comptoirIllustration,comptoirModelIllustration,imperialShops,imperialShopFor,foundingStock,eligibleFoundingStock} from '../lib/comptoirs-rules'
import {comptoirCatalogue,comptoirRecipes,modelId,recipeId,forbiddenOrdinaryModel,totalPrice,restoredHealth,recipeCost} from '../lib/comptoirs-rules'
test('Catalogue V6 : 50 identifiants stables, 23 composants, 27 fabrications',()=>{
 assert.equal(comptoirCatalogue.length,50)
 assert.deepEqual(comptoirCatalogue.map(x=>x.number),Array.from({length:50},(_,i)=>i+1))
 assert.equal(comptoirCatalogue.filter(x=>x.category.startsWith('composant')).length,23)
 assert.equal(comptoirRecipes.length,27)
 assert.equal(new Set(comptoirRecipes.map(x=>recipeId(x.output))).size,27)
 for(const r of comptoirRecipes){
  assert.ok(comptoirCatalogue.some(x=>x.number===r.output))
  assert.ok(!forbiddenOrdinaryModel(modelId(r.output)))
  assert.ok(r.ingredients.every(i=>i.units>0&&comptoirCatalogue.some(x=>x.number===i.number&&x.category.startsWith('composant'))))
  assert.ok(r.aura>=1)
 }
 assert.deepEqual(comptoirRecipes.filter(x=>x.quantity===3).map(x=>x.output),[43,44,46])
 assert.equal(recipeCost(5),6)
 assert.equal(recipeCost(17),3)
})
test('Objets exceptionnels et effets différés fermés à la vente ordinaire',()=>{
 assert.deepEqual(comptoirCatalogue.filter(x=>x.deferred).map(x=>x.number),[26,27])
 for(const n of [6,26,27,50])assert.equal(comptoirCatalogue.find(x=>x.number===n)?.suggestedStock,0)
})
test('Paiement borné et soin strictement hors stase',()=>{
 assert.equal(totalPrice(5,3),15)
 for(const [p,q] of [[0,1],[5,0],[5,1.5],[1,1001],[1000000,2]])assert.throws(()=>totalPrice(p,q))
 assert.equal(restoredHealth(1,16),2)
 assert.equal(restoredHealth(1,17),3)
 assert.equal(restoredHealth(2,17),3)
 assert.equal(restoredHealth(0,17),null)
 assert.equal(restoredHealth(3,16),null)
 assert.equal(restoredHealth(1,26),null)
})

test('Les illustrations fondatrices sont des WebP réels, uniques, rattachés aux références existantes',()=>{
 const paths=Object.entries(comptoirArt)
 assert.equal(paths.length,comptoirCatalogue.length)
 assert.equal(new Set(paths.map(([,src])=>src)).size,paths.length)
 for(const [key,src] of paths){
  const n=Number(key)
  assert.ok(comptoirCatalogue.some(x=>x.number===n))
  assert.match(src,new RegExp('^/art/comptoirs/'+String(n).padStart(2,'0')+'-[a-z0-9-]+[.]webp$'))
  const bytes=readFileSync(join(process.cwd(),'public',src))
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  assert.ok(bytes.length<400000)
  assert.equal(comptoirModelIllustration(modelId(n)),src)
 }
 for(const o of comptoirCatalogue)assert.equal(comptoirIllustration(o.number),comptoirModelIllustration(modelId(o.number)))
 assert.equal(comptoirModelIllustration('00000000-0000-4000-8000-000000000000'),null)
})

test('Six boutiques impériales : partition intégrale sans doublon et approvisionnement initial limité',()=>{
 assert.equal(imperialShops.length,6)
 assert.equal(new Set(imperialShops.map(s=>s.id)).size,6)
 for(const shop of imperialShops){
  assert.equal(shop.art,'/art/comptoirs/boutiques/'+shop.id+'.webp')
  const bytes=readFileSync(join(process.cwd(),'public',shop.art!))
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
 }
 assert.deepEqual(imperialShops.flatMap(s=>s.numbers).sort((a,b)=>a-b),comptoirCatalogue.map(c=>c.number))
 for(const c of comptoirCatalogue)assert.ok(imperialShopFor(c.number))
 assert.equal(foundingStock.length,40)
 assert.equal(foundingStock.reduce((sum,c)=>sum+c.suggestedStock,0),202)
 assert.ok(foundingStock.every(c=>!c.exceptional&&!c.deferred&&c.suggestedStock>0))
 assert.ok(!foundingStock.some(c=>[6,26,27,37,38,39,47,48,49,50].includes(c.number)))
})
test('Approvisionnement initial uniquement pour les lignes jamais gérées, sans réassort après achat',()=>{
 const pristine={revision:1,stock:0,selling:false,price:5}
 assert.equal(eligibleFoundingStock(pristine,5),true)
 for(const row of [{...pristine,revision:2},{...pristine,stock:1},{...pristine,selling:true},{...pristine,price:6}])assert.equal(eligibleFoundingStock(row,5),false)
})

test('Les vitrines et les liens directs se limitent aux offres publiées, ouvertes et en stock',()=>{
 const line=(number:number)=>({number,model:modelId(number),stock:1,selling:true,price:8,published:true,version:1,revision:2,illustration:null})
 const available=storefrontOffers([
  line(1),{...line(2),stock:0},{...line(3),selling:false},{...line(4),published:false},
  {...line(5),model:modelId(4)},line(6),line(26),line(27),line(50),line(99),
 ])
 assert.deepEqual(available.map(o=>o.item.number),[1])
 assert.equal(available[0].shop,imperialShopFor(1))
 assert.equal(available[0].stock.price,8)
 assert.equal(storefrontOffers(foundingStock.map(c=>line(c.number))).length,40)
 assert.deepEqual(storefrontOffers([]),[])
})
