import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToStaticMarkup} from 'react-dom/server'
import {bookInstitutions,bookInstitution} from '../lib/book-institutions'
import {books} from '../lib/catalogue'
import {endOfSection} from '../lib/rulebook'
import {BookBody} from '../ui/book-body'
import {BookInstitutionHeading} from '../ui/book-institution'
import {Codex} from '../ui/medical-codex'
import {armorialGroups,shieldFile} from '../ui/institution-arms'
import {bodies,institutionPath} from '../lib/institution-life'
import {armsRegister} from '../lib/figures'

test('Les 22 institutions ont un chapitre canonique exact, sans écu répété dans un même ouvrage',async()=>{
  const catalogue=await books()
  const expected=armorialGroups.flatMap(([,ids])=>[...ids])
  const actual=new Set<string>()
  for(const [slug,headings] of Object.entries(bookInstitutions)){
    const book=catalogue.find(b=>b.slug===slug)!
    assert.ok(book,slug)
    const inBook=new Set<string>()
    for(const [heading,institution] of Object.entries(headings)){
      assert.equal(book.body.filter(([kind,text])=>kind==='h'&&text===heading).length,1,slug+'/'+heading)
      assert.ok(bodies[institution],institution)
      assert.ok(!inBook.has(institution),slug+'/'+institution)
      assert.equal(bookInstitution(slug,heading),institution)
      actual.add(institution);inBook.add(institution)
    }
  }
  assert.deepEqual([...actual].sort(),expected.sort())
  assert.equal(bookInstitution('monde-4','I. De la lumière et de la garde'),undefined)
  assert.equal(bookInstitution('monde-1','constructor'),undefined)
})

test('Le livre entier et chaque chapitre affichent le bon écu, les bons liens et le même ancrage',async()=>{
  for(const book of await books()){
    const mappings=bookInstitutions[book.slug as keyof typeof bookInstitutions]
    if(!mappings)continue
    const url=(book.category==='guide'?'/regles/':'/bibliotheque/')+book.slug
    const render=(chapter:number|null)=>renderToStaticMarkup(BookBody({book,chapter,until:chapter===null?book.body.length:endOfSection(book,chapter),url,reviewed:true,readings:new Map(),signedIn:true}))
    const full=render(null)
    assert.equal((full.match(/data-institution="/g)||[]).length,Object.keys(mappings).length,book.slug)
    for(const [heading,institution] of Object.entries(mappings)){
      const index=book.body.findIndex(([kind,text])=>kind==='h'&&text===heading)
      const single=render(index)
      assert.ok(full.includes('data-institution="'+institution+'"'),institution)
      assert.ok(single.includes('data-institution="'+institution+'"'),institution)
      assert.ok(single.includes('id="p'+index+'"'),heading)
      for(const path of [shieldFile(institution),institutionPath(institution),armsRegister+'#ecu-'+institution])
        assert.ok(single.includes('href="'+path+'"'),path)
      assert.ok(single.includes('src="'+shieldFile(institution,true)+'"'),institution)
      assert.equal((single.match(/data-institution="/g)||[]).length,1,institution)
    }
  }
})

test('L’écu du Codex médical est visible au serment sans élargir les droits de lecture',()=>{
  const publicEdition=renderToStaticMarkup(Codex({query:'',doctor:false}))
  assert.match(publicEdition,/data-institution="medecine"/)
  assert.match(publicEdition,/id="serment"/)
  assert.ok(publicEdition.includes('Connexion requise pour ces liens'))
  assert.ok(!publicEdition.includes('Registre professionnel'))
  const privateHeading=renderToStaticMarkup(BookInstitutionHeading({institution:'medecine',heading:'Le serment du Collège',signedIn:true}))
  assert.ok(!privateHeading.includes('Connexion requise'))
  assert.ok(privateHeading.includes('href="'+armsRegister+'#ecu-medecine"'))
})
