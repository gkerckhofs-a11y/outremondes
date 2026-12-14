import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import sharp from 'sharp'
import {secretCommercialIllustrations,secretMerchantArt,secretObjectArt,secretShopArt} from '../lib/secrets-art'
test('Secrets : visuels commerciaux présents, distincts et dimensionnés, sans substitution arbitraire',async()=>{
 const paths=new Set<string>()
 const expected={
  objects:{count:25,width:1000,height:1000},
  shops:{count:10,width:1280,height:720},
  merchants:{count:7,width:640,height:800},
  banners:{count:2,width:1280,height:720},
 } as const
 for(const [kind,entries] of Object.entries(secretCommercialIllustrations)){
  const {count,width,height}=expected[kind as keyof typeof expected]
  assert.equal(Object.keys(entries).length,count)
  for(const path of Object.values(entries)){
   assert.match(path,/^\/art\/secrets\/(objets|echoppes|portraits|bannieres)\/[a-z-]+\.webp$/)
   assert.ok(!paths.has(path));paths.add(path)
   const meta=await sharp(await readFile(join(process.cwd(),'public',path))).metadata()
   assert.equal(meta.format,'webp');assert.equal(meta.width,width);assert.equal(meta.height,height)
  }
 }
 assert.equal(secretMerchantArt('Comtesse douairière Adélaïde de Verson'),secretCommercialIllustrations.merchants['Adélaïde de Verson'])
 assert.equal(secretMerchantArt('Octave de Mérancourt'),null)
 assert.equal(secretObjectArt('prototype'),null);assert.equal(secretShopArt('Inconnue'),null)
})
