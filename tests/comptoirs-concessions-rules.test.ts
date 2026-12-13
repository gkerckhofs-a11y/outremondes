import test from 'node:test'
import assert from 'node:assert/strict'
import {harvestSplit} from '../lib/comptoirs-concession-rules'
test('La quote-part ne crée aucune matière et garantit une récolte nette positive',()=>{
 for(let gross=1;gross<=10;gross++)for(let percent=0;percent<100;percent++){
  const {levy,net}=harvestSplit(gross,percent)
  assert.equal(levy+net,gross);assert.ok(net>=1)
 }
 assert.deepEqual(harvestSplit(5,20),{levy:1,net:4})
 assert.deepEqual(harvestSplit(1,99),{levy:0,net:1})
 assert.throws(()=>harvestSplit(5,100))
})
