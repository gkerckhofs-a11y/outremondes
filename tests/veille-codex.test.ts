import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {initialProfile,related} from '../lib/initial-profiles'
import {codex} from '../lib/medical-codex'

test('Veille · couverture des mondes et des flacons',()=>{
 const worlds=[...JSON.parse(readFileSync('data/catalogue.json','utf8')).planets,...JSON.parse(readFileSync('data/mondes-accueil.json','utf8'))]
 assert.equal(worlds.length,145)
 for(const w of worlds){
  const p=initialProfile(w)
  assert.ok(p,w.id)
  assert.ok(codex.some(c=>c.cure&&c.climate===(related[p.climate]??p.climate)),w.id)
  assert.equal(initialProfile({...w,noticeOnly:true}),null)
 }
 const images=new Set<string>()
 codex.forEach((c,i)=>{
  if(!c.cure)return
  const b=readFileSync('public/art/medecine/remedes/'+(i+1)+'.webp')
  assert.equal(b.toString('ascii',8,12),'WEBP')
  images.add(b.toString('base64'))
 })
 assert.equal(images.size,30)
})
