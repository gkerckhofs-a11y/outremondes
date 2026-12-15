import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {catalogue} from '../lib/catalogue'
import {formationVisual,formationArt} from '../lib/formation-art'
test('Les douze scènes ducales respectent la priorité des œuvres signées',()=>{
 const alts=new Set<string>()
 for(const kind of ['flotte','legion'] as const){
  assert.equal(formationVisual(kind,'autre'),formationArt[kind])
  for(const house of catalogue.houses){
   const image=formationVisual(kind,house.id)
   assert.equal(image.panel,kind)
   assert.ok(existsSync('public'+image.src))
   alts.add(image.alt)
   const custom={src:'/media/exemple',alt:'Exemple',signature:'Artiste'}
   assert.equal(formationVisual(kind,house.id,custom),custom)
  }
 }
 assert.equal(alts.size,12)
})
