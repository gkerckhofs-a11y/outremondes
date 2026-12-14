import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeCoordinates,coordinateString,remainingCopies} from '../lib/secrets-rules'
test('Astrolabe : format ASCII strict, normalisation et aucune correction implicite',()=>{
 const good={sector:' ab12 ',bearing:'CD34',resonance:' EF56 ',orbit:'03'}
 assert.equal(coordinateString(normalizeCoordinates(good)!),'AB12-CD34-EF56-03')
 for(const bad of [{sector:'A B1'},{bearing:'éA12'},{resonance:'ABC'},{orbit:'00'},{orbit:'3'},{orbit:'100'}])assert.equal(normalizeCoordinates({...good,...bad}),null)
})
test('Les réserves ne sont ni régénérées par une vente ni dépassées',()=>{
 assert.equal(remainingCopies(3,2,0),1);assert.equal(remainingCopies(3,2,1),0)
 assert.throws(()=>remainingCopies(3,2,2))
})
