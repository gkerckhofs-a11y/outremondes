import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import sharp from 'sharp'
import {secretCommercialIllustrations,secretObjectArt,secretShopArt} from '../lib/secrets-art'
test('Secrets : visuels commerciaux présents, distincts et dimensionnés, sans substitution arbitraire',async()=>{
 const paths=new Set<string>()
 for(const [kind,entries] of Object.entries(secretCommercialIllustrations)){
  assert.equal(Object.keys(entries).length,kind==='objects'?6:10)
  for(const path of Object.values(entries)){
   assert.match(path,/^\/art\/secrets\/(objets|echoppes)\/[a-z-]+\.webp$/)
   assert.ok(!paths.has(path));paths.add(path)
   const meta=await sharp(await readFile(join(process.cwd(),'public',path))).metadata()
   assert.equal(meta.format,'webp');assert.equal(meta.width,kind==='objects'?1000:1280);assert.equal(meta.height,kind==='objects'?1000:720)
  }
 }
 assert.equal(secretObjectArt('prototype'),null);assert.equal(secretShopArt('Inconnue'),null)
})
