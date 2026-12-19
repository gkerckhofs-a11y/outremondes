import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {codex,publicCodex} from '../lib/medical-codex'
import {preview} from '../lib/medical-preview'
test('Collège · notices publiques et dossiers confidentiels',()=>{
 assert.equal(new Set(codex.map(c=>c.label)).size,33)
 assert.equal(publicCodex().length,30)
 assert.equal(codex.filter(c=>c.category==='Rare').length,10)
 for(const c of publicCodex())assert.deepEqual(Object.keys(c).sort(),['category','climate','label','symptom'])
 for(const c of codex)assert.ok(c.duration<=48&&c.remedy.length<=300&&c.finding.length<=300)
 for(const art of ['college','codex','officine'])assert.equal(readFileSync('public/art/medecine/'+art+'.webp').toString('ascii',8,12),'WEBP')
})
test('Exercice sanitaire · seuils et cas isolé',()=>{
 assert.equal(preview(1,1,6,true)?.review,false)
 assert.equal(preview(20,5,2,false)?.review,true)
 assert.equal(preview(100,5,2,false)?.review,false)
 assert.equal(preview(1,2,1,false),null)
 assert.equal(preview(20,5,7,false),null)
})
