import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import test from 'node:test'
import { catalogue } from '../lib/catalogue'
import { courtCollections, libraryCollections, libraryTabs } from '../lib/section-navigation'
import { courtArt, libraryArt, extraArt, volumeArt, skillArtwork, dedicatedSkillIds, missingDedicatedSkillIds } from '../lib/editorial-art'

test('V5.3 : toutes les cartes autorisées des deux accueils ont une image et les droits restent inchangés', async ()=>{
  for(const c of courtCollections) assert.ok(courtArt[c.id]?.src,c.id)
  for(const c of libraryCollections) assert.ok(libraryArt[c.id]?.src,c.id)
  assert.ok(!libraryTabs({oracle:false,scriptures:false}).some(t=>t.id==='oracle'))
  for(const slug of [...Array.from({length:10},(_,i)=>'monde-'+(i+1)),...['i','ii','iii','iv','v','vi','vii'].map(i=>'regles-'+i)]) assert.ok(volumeArt[slug]?.src,slug)
  const all=[...Object.values(courtArt),...Object.values(libraryArt),...Object.values(extraArt),...Object.values(volumeArt)]
  await Promise.all(all.flatMap(a=>[a.src,...(a.thumb?[a.thumb]:[])].map(src=>access('public'+src))))
})
test('V5.3 : aucun chemin de miniature de compétence inventé',async()=>{
  for(const skill of catalogue.skills){
    const art=skillArtwork(skill.id)
    assert.ok(art,skill.id)
    assert.ok(art.alt)
    assert.ok(!(art.thumb??art.src).endsWith('-petit.webp'),skill.id)
    await access('public'+art.src)
    if(art.thumb)await access('public'+art.thumb)
  }
  assert.equal(dedicatedSkillIds.length,8)
  assert.equal(missingDedicatedSkillIds.length,17)
  assert.equal(skillArtwork('INCONNUE'),undefined)
})
