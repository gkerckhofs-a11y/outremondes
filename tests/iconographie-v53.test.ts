import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { catalogue } from '../lib/catalogue'
import { courtCollections, libraryCollections, libraryTabs } from '../lib/section-navigation'
import { courtArt, libraryArt, extraArt, volumeArt, skillArtwork, dedicatedSkillIds, missingDedicatedSkillIds, uniformologyArt, uniformologyForJob } from '../lib/editorial-art'
import assets from '../data/iconographie-v53-assets.json'
import sharp from 'sharp'

test('V5.3 : les cartes des deux accueils et l’entrée de diagnostic de l’Oracle ont une image', async ()=>{
  for(const c of courtCollections) assert.ok(courtArt[c.id]?.src,c.id)
  for(const c of libraryCollections) assert.ok(libraryArt[c.id]?.src,c.id)
  assert.equal(libraryTabs({oracle:false,scriptures:false}).find(t=>t.id==='oracle')?.href,'/jeu/oracle')
  assert.ok(libraryArt.oracle?.src)
  for(const slug of [...Array.from({length:10},(_,i)=>'monde-'+(i+1)),...['i','ii','iii','iv','v','vi','vii'].map(i=>'regles-'+i)]) assert.ok(volumeArt[slug]?.src,slug)
  const all=[...Object.values(courtArt),...Object.values(libraryArt),...Object.values(extraArt),...Object.values(volumeArt),...Object.values(uniformologyArt)]
  await Promise.all(all.flatMap(a=>[a.src,...(a.thumb?[a.thumb]:[])].map(src=>access('public'+src))))
})
test('V5.3 : les 31 compétences et aptitudes disposent d’une illustration, y compris les métiers de la guerre',async()=>{
  for(const skill of catalogue.skills){
    const art=skillArtwork(skill.id)
    assert.ok(art,skill.id)
    assert.ok(art.alt)
    assert.ok(!(art.thumb??art.src).endsWith('-petit.webp'),skill.id)
    await access('public'+art.src)
    if(art.thumb)await access('public'+art.thumb)
  }
  assert.equal(dedicatedSkillIds.length,25)
  assert.deepEqual(missingDedicatedSkillIds.sort(),['BALLET_DES_LAMES','BOTTES_ESCRIME','COMBAT_CONVENTIONNEL','ESCRIME','HOSPITALITE','PROTECTION'])
  assert.deepEqual(new Set([...dedicatedSkillIds,...missingDedicatedSkillIds]),new Set(catalogue.skills.map(s=>s.id)))
  assert.equal(skillArtwork('INCONNUE'),undefined)
  assert.equal(skillArtwork('COMBAT_CONVENTIONNEL')?.fit,'contain')
  assert.equal(skillArtwork('PROTECTION')?.fit,'contain')
})
test('V5.3 : 37 compositions, 37 miniatures et empreintes des fichiers vérifiées',async()=>{
  assert.equal(assets.length,74)
  assert.equal(new Set(assets.map(a=>a.path)).size,assets.length)
  for(const a of assets){
    const bytes=await readFile(a.path)
    assert.equal(bytes.length,a.size,a.path)
    assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),a.sha,a.path)
  }
})
test('V5.3 : les trois planches des Maisons restent entières à toutes les tailles',async()=>{
  assert.equal(uniformologyForJob('LEGIONNAIRE').length,2)
  assert.equal(uniformologyForJob('GARDE').length,1)
  assert.deepEqual(uniformologyForJob('OFFICIER'),[])
  for(const a of Object.values(uniformologyArt)){
    assert.equal(a.fit,'contain')
    assert.ok(a.thumb)
    const full=await sharp('public'+a.src).metadata()
    const thumb=await sharp('public'+a.thumb).metadata()
    assert.equal(full.width,1122)
    assert.equal(full.height,1402)
    assert.ok(thumb.width && thumb.height)
    assert.ok(Math.abs(thumb.width/thumb.height-1122/1402)<.005)
  }
})

test('Le nouveau chapeau du Livre du Monde a une composition indépendante et des dimensions natives',async()=>{
  const cover=libraryArt.monde
  assert.equal(cover.src,'/art/v53/bibliotheque/livres-du-monde.webp')
  assert.notEqual(cover.src,libraryArt.accueil.src)
  assert.ok(!Object.values(volumeArt).some(a=>a.src===cover.src))
  const full=await sharp('public'+cover.src).metadata()
  const thumb=await sharp('public'+cover.thumb).metadata()
  assert.deepEqual([full.width,full.height],[cover.width,cover.height])
  assert.deepEqual([thumb.width,thumb.height],[cover.thumbWidth,cover.thumbHeight])
  assert.ok(full.width!>=1280)
})
