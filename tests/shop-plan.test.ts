import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogue} from '../lib/catalogue'
import {imperialShops} from '../lib/comptoirs-rules'
import {foundingNetwork,makeNetwork} from '../lib/gate-network'
import {secretCommercialIllustrations} from '../lib/secrets-art'
import {commercialRoutes,curiosities,suggestedSite} from '../lib/shop-plan'

test('Les six Comptoirs couvrent les six systèmes ducaux du registre fondateur',()=>{
 const sites=imperialShops.map(s=>suggestedSite(s)!.world)
 assert.equal(sites.length,6)
 const systems=sites.map(id=>catalogue.planets.find(w=>w.id===id)!.system)
 assert.deepEqual(systems.sort(),catalogue.houses.map(h=>h.home).sort())
})
test('Les seize propositions sont distinctes et ne créent aucun commerce par approximation',()=>{
 assert.deepEqual(Object.keys(curiosities).sort(),Object.keys(secretCommercialIllustrations.shops).sort())
 const routes=commercialRoutes(foundingNetwork)
 const worlds=[...imperialShops.map(s=>suggestedSite(s)!.world),...Object.values(curiosities).map(c=>c.world)]
 assert.equal(new Set(worlds).size,16)
 for(const id of worlds){
   const system=catalogue.planets.find(w=>w.id===id)!.system
   assert.equal(routes.get(system)?.at(-1),system)
 }
 assert.equal(suggestedSite({id:'inconnu',name:'Rose des Étoiles bis'}),undefined)
 assert.equal(suggestedSite({id:'inconnu',name:'constructor'}),undefined)
})
test('Un secteur sans Porte ouverte ne reçoit aucune recommandation accessible',()=>{
 const network=makeNetwork([{id:'solance',name:'Solance',links:['Halys']},{id:'halys',name:'Halys',links:[]},{id:'kareth',name:'Kareth',links:[]}])
 const routes=commercialRoutes(network)
 assert.equal(routes.has('Kareth'),false)
 assert.deepEqual(routes.get('Halys'),['Solance','Halys'])
 assert.deepEqual(routes.get('Solance'),['Solance'])
})
