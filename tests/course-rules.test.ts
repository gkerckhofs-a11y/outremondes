import {test} from 'node:test'
import assert from 'node:assert/strict'
import {corridorRisk,freightQuote,freightLoss,splitPrize} from '../lib/course-rules'
test('Fret escorté et attaques indépendantes',()=>{
  assert.deepEqual(freightQuote(3,2,10,[20]),{cost:4,basisPoints:980})
  assert.equal(freightQuote(0,2,25,[30,30]).basisPoints,4000)
  assert.equal(freightQuote(1,2,0,[1,10,20]).basisPoints,2800)
  assert.throws(()=>freightQuote(5,1,10))
})
test('Partage et conservation des unités',()=>{
  for(let n=1;n<101;n++)for(let plan=0;plan<5;plan++)for(const d of [0,5000,9999]){
    const taken=freightLoss(n,plan,d)
    assert.ok(taken>0 && (taken<n||n===1))
    const {company,sponsor}=splitPrize(taken,60)
    assert.equal(n-taken+company+sponsor,n)
  }
  assert.deepEqual(splitPrize(30,60),{company:12,sponsor:18})
})

import {passageQuote} from '../lib/course-rules'
test('Passages · protection, cumul plafonné et couverture locale',()=>{
  assert.deepEqual([0,1,2,3,4].map(i=>passageQuote(i,3,10).cost),[2,3,6,9,15])
  assert.deepEqual(passageQuote(1,3,10,[20,10,5]).thresholds,[1000,2800,3520])
  assert.deepEqual(passageQuote(1,3,10,[20],true).thresholds,[1000,1900])
  assert.deepEqual(passageQuote(0,3,25,[100]).thresholds,[3750,4000])
  assert.deepEqual(passageQuote(4,3,5).thresholds,[100])
  assert.throws(()=>passageQuote(-1,3,10))
})

test('Patrouille de la Maison · passage et fret',()=>{
  assert.deepEqual(passageQuote(1,3,10,[20],false,true).thresholds,[750,2100])
  assert.equal(freightQuote(1,3,10,[20],true).basisPoints,2100)
  assert.equal(passageQuote(4,3,5,[],false,true).thresholds[0],100)
})

test('Conflits · seul le pire danger traversé compte avant la patrouille',()=>{
  const danger=new Map([['A',20],['B',25]])
  assert.equal(corridorRisk(['C'],danger),5)
  assert.equal(corridorRisk(['C'],danger,10),10)
  assert.equal(corridorRisk(['A','C'],danger),20)
  const risk=corridorRisk(['B','A','B'],danger)
  assert.equal(risk,25)
  assert.equal(passageQuote(1,1,risk,[],false,true).thresholds[0],1875)
  assert.equal(freightQuote(1,1,risk,[],true).basisPoints,1875)
})
