import {test} from 'node:test'
import assert from 'node:assert/strict'
import {portraits612} from '../lib/portraits-612'
import {makeDirectory} from '../ui/portrait-links'
test('Les 43 portraits ont chacun une scène et deux renvois distincts',()=>{
 assert.equal(Object.keys(portraits612).length,43)
 for(const [ref,[title,body,peer,tie,next]] of Object.entries(portraits612)){
   assert.equal(new Set([ref,peer,next]).size,3)
   assert.ok(portraits612[peer] && portraits612[next] && title.length>4 && body.length>110 && tie.length>35,ref)
 }
})
test('Les renvois respectent accents, homonymes, mots entiers, retrait et fiche courante',()=>{
 const d=makeDirectory([{id:'1',nom:'Élian III Aelys',dyn_ref:'AE1'},{id:'2',nom:'Iria Ordan',dyn_ref:'OR3'},{id:'3',nom:'Iria Aelys',dyn_ref:'AE9'}])
 const hrefs=(t:string,self?:string)=>[d.link(t,self)].flat().flatMap(v=>typeof v==='string'?[]:[v.props.href])
 assert.deepEqual(hrefs('d’Élian III, Iria, Iria Ordan et Iria Aelys.'),['/personnages/1','/personnages/2','/personnages/3'])
 assert.deepEqual(hrefs('Élian, Iria, Éliane et Ysoria','1'),[])
})
