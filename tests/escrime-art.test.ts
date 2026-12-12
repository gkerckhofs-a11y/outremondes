import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { fencingSchools,fencingArt } from '../lib/escrime-catalogue'
import { illustrationFor } from '../lib/world-book-art'
import assets from '../data/escrime-art-assets.json'
test('Les six illustrations d’origine et leurs miniatures sont présentes, intactes et reliées au Livre des Lames',async()=>{
 assert.deepEqual(Object.keys(fencingArt).sort(),fencingSchools.map(s=>s.id).sort())
 assert.equal(assets.length,12)
 assert.equal(new Set(assets.map(a=>a.path)).size,12)
 for(const s of fencingSchools){
  const scene=fencingArt[s.id]
  assert.equal(scene.fit,'contain')
  assert.equal(illustrationFor('monde-4/'+s.heading)?.src,scene.src)
  assert.ok(scene.alt&&scene.caption&&scene.thumb)
  for(const [role,src,w,h] of [['src',scene.src,scene.width,scene.height],['thumb',scene.thumb,scene.thumbWidth,scene.thumbHeight]] as const){
   const a=assets.find(x=>x.school===s.id&&x.role===role)
   assert.ok(a);assert.equal(a.path,'public'+src)
   const bytes=await readFile(a.path)
   assert.equal(bytes.length,a.size,a.path)
   assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),a.sha,a.path)
   const meta=await sharp(bytes).metadata()
   assert.equal(meta.format,'webp')
   assert.equal(meta.width,w);assert.equal(meta.height,h)
   assert.equal(meta.width,a.width);assert.equal(meta.height,a.height)
  }
  assert.ok(Math.abs(scene.width/scene.height-scene.thumbWidth!/scene.thumbHeight!)<0.015)
 }
})
