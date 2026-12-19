import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {renderToStaticMarkup} from 'react-dom/server'
import sharp from 'sharp'
import {bodies,institutionPath} from '../lib/institution-life'
import {armorialGroups,CrestLink,InstitutionArmorial,InstitutionCard,shieldFile} from '../ui/institution-arms'
import {armsRegister} from '../lib/figures'

test('Armorial · chaque institution possède un écu identifiable, sa vignette et ses renvois',async()=>{
  const ids=armorialGroups.flatMap(([,group])=>[...group])
  assert.deepEqual([...ids].sort(),Object.keys(bodies).sort())
  const gallery=renderToStaticMarkup(InstitutionArmorial())
  assert.equal((gallery.match(/id="ecu-/g)||[]).length,ids.length)
  const hashes=new Set<string>()
  for(const id of ids){
    const file=shieldFile(id),thumb=shieldFile(id,true)
    const crest=renderToStaticMarkup(CrestLink({id}))
    const card=renderToStaticMarkup(InstitutionCard({id}))
    assert.ok(crest.includes('href="'+armsRegister+'#ecu-'+id+'"'),id)
    assert.ok(gallery.includes('id="ecu-'+id+'"')&&gallery.includes('href="'+file+'"'),id)
    assert.ok(gallery.includes('href="'+institutionPath(id)+'"'),id)
    for(const node of [card,crest,gallery])assert.ok(node.includes('src="'+thumb+'"'),id)
    for(const asset of [file,thumb]){
      const raw=await readFile('public'+asset)
      const metadata=await sharp(raw).metadata()
      assert.equal(metadata.format,'webp')
      assert.equal(metadata.hasAlpha,true,asset)
      if(asset===thumb)assert.deepEqual([metadata.width,metadata.height],[180,216])
      else assert.ok(metadata.width>=400&&metadata.height>metadata.width,asset)
      const digest=createHash('sha256').update(raw).digest('hex')
      assert.ok(!hashes.has(digest),'Blason en double · '+asset)
      hashes.add(digest)
    }
  }
  assert.match(gallery,/compas de cartographe/)
})
