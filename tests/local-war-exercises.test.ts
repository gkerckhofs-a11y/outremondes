import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localWarExercises} from '../lib/local-war-exercises'
test('Les exercices militaires ne sont disponibles qu’en recette sur la boucle locale',()=>{
 const env={...process.env,CAMPAIGN_KIND:'test',APP_URL:'http://127.0.0.1:3100',OUTRECIEL_LOCAL_EXERCISES:'1'}
 assert.equal(localWarExercises(env),true)
 assert.equal(localWarExercises({...env,APP_URL:'https://outreciel.be'}),false)
 assert.equal(localWarExercises({...env,OUTRECIEL_LOCAL_EXERCISES:''}),false)
 assert.equal(localWarExercises({...env,CAMPAIGN_KIND:'production'}),false)
})
