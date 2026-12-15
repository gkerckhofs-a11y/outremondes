import test from 'node:test'
import assert from 'node:assert/strict'
import {destinations} from '../lib/player-routes'
import {characterTabs} from '../lib/character-routes'
import {palaceTabs,councilRooms,warRooms,stewardshipRooms,administrationRooms,domainRooms,archiveRooms} from '../lib/palace-routes'
import {careerServices} from '../lib/career-actions'
import {atlasTabs} from '../lib/atlas-routes'
import {researchTabs,atlasSecretTabs} from '../lib/secrets-navigation'
import {sectionNavigation} from '../lib/section-navigation'
import {tabExplanation} from '../lib/tab-explanations'

test('Les menus du joueur disposent de notices du Précepteur',()=>{
 const labels=new Set<string>([...destinations,...careerServices].map(x=>x.label))
 for(const group of [characterTabs,palaceTabs,councilRooms,warRooms,stewardshipRooms,administrationRooms,domainRooms,archiveRooms,atlasTabs,researchTabs,atlasSecretTabs]){
   for(const [,label] of group)labels.add(label)
 }
 for(const pilot of [false,true]){
   const flags={pilot,oracle:pilot,scriptures:pilot,government:pilot}
   for(const {id,href} of destinations){
     const plan=sectionNavigation(id,href,new URLSearchParams(),flags)
     for(const entry of plan?.items??[]){
       labels.add(entry.label)
       const url=new URL(entry.href,'https://example.org')
       for(const child of sectionNavigation(id,url.pathname,url.searchParams,flags)?.subItems??[])labels.add(child.label)
     }
   }
 }
 assert.deepEqual([...labels].filter(label=>!tabExplanation('',label)),[])
 assert.ok(labels.size>85)
})
test('Les homonymes dépendent du menu affiché',()=>{
 for(const [menu,label] of [['Dans la Bibliothèque impériale','Archives'],['Salle de guerre','Recrutement'],['Dans l’intendance','Tableau de bord'],['Dans mon personnage','Lignage']]){
   assert.notEqual(tabExplanation(menu,label),tabExplanation('',label))
 }
 assert.equal(tabExplanation('','constructor'),undefined)
})
