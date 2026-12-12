import test from 'node:test'
import assert from 'node:assert/strict'
import {damage,stasisMinute,shieldWindow,NEXUS} from '../lib/nexus-rules'
test('L’armure absorbe avant les PV et aucune valeur ne devient négative',()=>{
  assert.deepEqual(damage(3,1,1),{hp:3,armour:0})
  assert.deepEqual(damage(3,1,4),{hp:0,armour:0})
  assert.throws(()=>damage(3,1,-1))
  assert.throws(()=>damage(4,1,1))
})
test('Stase : 5 minutes garanties, 10 maximum, Aura sacrifiée',()=>{
  for(const [aura,expected,burned] of [[0,5,0],[3,5,3],[5,5,5],[7,7,7],[15,10,10]]){
    let available=aura,minute=0,burn=0
    while(stasisMinute(minute,available)!=='expire'){
      if(stasisMinute(minute,available)==='burn'){available--;burn++}
      minute++
    }
    assert.equal(minute,expected);assert.equal(burn,burned)
  }
  assert.equal(stasisMinute(5,0),'expire')
  assert.equal(stasisMinute(5,1),'burn')
  assert.equal(stasisMinute(10,100),'expire')
})
test('Bouclier : 5 minutes actives, fenêtre de dix minutes fixe',()=>{
  assert.deepEqual(shieldWindow(1000),{activeUntil:301000,cooldownUntil:601000})
  assert.equal(NEXUS.shieldCycle-NEXUS.shieldActive,300000)
})
