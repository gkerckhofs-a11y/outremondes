import test from 'node:test'
import assert from 'node:assert/strict'
import {distribute,strictMajority,splitCommission} from '../lib/comptoirs-business-rules'
test('Majorité stricte des parts et distribution sans création de crédits',()=>{
 assert.equal(strictMajority(5000),false)
 assert.equal(strictMajority(5001),true)
 assert.equal(strictMajority(10000),true)
 const members=[{person:'a',shares:4000},{person:'b',shares:3500},{person:'c',shares:2500}]
 for(const amount of [1,2,3,101,1000000])assert.equal(distribute(amount,members).reduce((s,x)=>s+x.units,0),amount)
 assert.throws(()=>distribute(100,[{person:'a',shares:9999}]))
})
test('Commission libre, entière et jamais supérieure au prix',()=>{
 assert.deepEqual(splitCommission(30,2000),{commission:6,proceeds:24})
 assert.deepEqual(splitCommission(3,5000),{commission:1,proceeds:2})
 assert.throws(()=>splitCommission(30,10001))
})
