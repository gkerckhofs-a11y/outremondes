import test from 'node:test'
import assert from 'node:assert/strict'
import {figures,searchConfins} from '../lib/confins'
import {roleSheet} from '../lib/confins-scenes'
import {publicPortalPath} from '../lib/portal-access'

test('Confins · les douze portraits publics sont isolés des contrats et des fiches de jeu',()=>{
  assert.equal(figures.length,12)
  assert.ok(publicPortalPath(['bibliotheque','confins']))
  for(const c of figures){
    const path=c.href.slice(1).split('/')
    assert.ok(publicPortalPath(path))
    assert.ok(!publicPortalPath([...path,'regie']))
    assert.ok(!publicPortalPath(['regie','corsaires']))
    assert.deepEqual(Object.keys(c).sort(),['captain','color','epithet','href','id','life','name','portrait','rumour','ship'])
    for(const text of [c.captain,c.ship,c.name])assert.ok(searchConfins(text).some(x=>x.href===c.href))
    const sheet=roleSheet(c)
    assert.ok(sheet.includes(c.captain)&&sheet.includes('Objectif de la scène'))
    assert.equal(searchConfins(sheet.split('Objectif de la scène\n')[1].split('\n')[0]).length,0)
  }
  assert.ok(!publicPortalPath(['bibliotheque','confins','contrats']))
  assert.equal(searchConfins("Sabine d'Orvel")[0].href,'/bibliotheque/confins/main')
  assert.equal(searchConfins('heloise vern')[0].href,'/bibliotheque/confins/lys')
})
