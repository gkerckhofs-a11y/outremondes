import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {comptoirArt,comptoirIllustration,comptoirModelIllustration} from '../lib/comptoirs-rules'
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
 assert.ok(paths.length>0&&paths.length<=comptoirCatalogue.length)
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
