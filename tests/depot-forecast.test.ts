import test from 'node:test'
import assert from 'node:assert/strict'
import {balances, depotForecast,projectGaps} from '../lib/depot-forecast'
import {standardCapacity as cap} from '../lib/economy-rules'

const world={id:'a',holder:'h',controller:'h',name:'A',dated:true,reference:true,ancestral:null,reserved_for:null,opening:'ouvert',since:null,profile:'Agricole'}
const storage={used:{V:18,A:5,N:10},cap}
const stock=[
 {resource:'C',available:'4',reserved:'3'},
 {resource:'V',available:'8',reserved:'3',fief:'a'},
 {resource:'V',available:'11',reserved:'1',fief:'b'},
 {resource:'A',available:'2',reserved:'3',fief:'a'},
 {resource:'A',available:'7',reserved:'0',fief:'b'}
]
const work={task:'entrepôt',state:'préparé',building:'entrepôt',fief:'a'}
test('Totaux de la Maison, réservations comptées une seule fois',()=>{
 assert.deepEqual(balances(stock).V,{available:19,reserved:4})
 assert.deepEqual(balances(stock).N,{available:0,reserved:0})
})
test('Espace partagé, excédent agricole et absence de perte en dépôt plein sans production',()=>{
 const [v,,n]=depotForecast(world,'h',stock,storage,[])
 assert.deepEqual(v.space,{used:18,cap:20,free:2,other:7,nextCap:20,production:6,loss:4})
 assert.equal(n.space?.loss,0)
})
test('Seul un entrepôt exécuté ou réparé sur ce fief augmente la capacité future',()=>{
 for(const task of ['réparer','entrepôt']){
  const [v]=depotForecast(world,'h',stock,storage,[{...work,task,state:'exécuté'}])
  assert.equal(v.space?.loss,0)
  assert.equal(v.space?.nextCap,30)
 }
 assert.equal(depotForecast(world,'h',stock,storage,[work,{...work,fief:'b',state:'exécuté'}])[0].space?.loss,4)
})
test('Pas de capacité exposée sans titre et contrôle ni de rendement fictif',()=>{
 for(const w of [{...world,holder:'x'},{...world,controller:'x'}])assert.equal(depotForecast(w,'h',stock,storage,[])[0].space,null)
 for(const w of [{...world,dated:false},{...world,opening:'réserve'},{...world,profile:null}])assert.equal(depotForecast(w,'h',stock,storage,[])[0].space?.loss,null)
})
test('Projets cumulés, trésor commun, alliages locaux, payeur professionnel exclu',()=>{
 const needs=projectGaps(stock,[work,{...work,task:'légion'},{...work,task:'établissement'},{...work,state:'retiré'}])
 assert.equal(needs.credits,1)
 assert.equal(needs.alloy.get('a'),2)
})
