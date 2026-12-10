import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import source from '../data/books/monde-3.json'
import { extractScriptures, findScriptures, scriptureHref, scriptureSearchResults, scriptures, traditions } from '../lib/scriptures'
import { Scriptures } from '../ui/scriptures'

test('Les Écritures réutilisent les 48 lignes du Livre du Souffle sans modification',()=>{
  assert.equal(scriptures.length,48)
  assert.equal(new Set(scriptures.map(v=>v.id)).size,48)
  assert.deepEqual(scriptures.map(v=>v.text),source.body.map(([,text])=>text)
    .filter(text=>/^(?:(?:I|II|III|IV), )?[1-4]\. /.test(text)))
  for(const tradition of traditions){
    const own=scriptures.filter(v=>v.tradition===tradition.id)
    assert.deepEqual([own.length,new Set(own.map(v=>v.chapter)).size],[16,4])
    assert.deepEqual(own.filter(v=>v.chapter===3).map(v=>v.number),[1,2,3,4])
  }
  assert.equal(scriptureHref(scriptures[0]),'/bibliotheque/ecritures#naera-1-1')
})

test('Recherche et références tolèrent les accents sans toucher au canon',()=>{
  assert.equal(findScriptures('CREATION','ilyr').length>0,true)
  assert.equal(findScriptures('création','ilyr').length,findScriptures('CREATION','ilyr').length)
  assert.equal(findScriptures('Comprendre n’est pas profaner.','ilyr','ilyr-2')[0]?.reference,'Ilyr II, 1')
  assert.equal(findScriptures('Comprendre n’est pas profaner.','naera').length,0)
  assert.throws(()=>extractScriptures(source.body.filter(([kind,text])=>
    kind!=='p'||text!=='I, 1. Ce qui t’est confié ne t’appartient pas tout entier.')),
    /Numérotation|incomplet|seize/)
})

test('L’édition demeure fermée hors recette et préserve les ancres de citation en recette',()=>{
  const previous=process.env.OUTRECIEL_V51_EDITORIAL
  try {
    delete process.env.OUTRECIEL_V51_EDITORIAL
    assert.throws(()=>Scriptures({q:{}}),/NEXT_HTTP_ERROR_FALLBACK;404/)
    assert.deepEqual(scriptureSearchResults('profaner'), [])
    process.env.OUTRECIEL_V51_EDITORIAL='1'
    assert.deepEqual(scriptureSearchResults('  '), [])
    assert.ok(scriptureSearchResults('profaner').some(item =>
      item.href === '/bibliotheque/ecritures#ilyr-2-1' && item.title.startsWith('Ilyr II, 1')))
    const markup=renderToStaticMarkup(Scriptures({q:{q:'profaner',tradition:'ilyr'}}))
    assert.match(markup,/Ilyr II, 1/)
    assert.match(markup,/id="ilyr-2-1"/)
    assert.doesNotMatch(markup,/Lien de citation|Copier le lien de citation/)
    assert.doesNotMatch(markup,/id="naera-1-1"/)
    const print=renderToStaticMarkup(Scriptures({q:{impression:'1',q:'profaner'}}))
    assert.match(print,/naera-1-1/)
    assert.match(print,/ilyr-4-4/)
    assert.doesNotMatch(print,/name="q"/)
  } finally {
    if(previous===undefined)delete process.env.OUTRECIEL_V51_EDITORIAL
    else process.env.OUTRECIEL_V51_EDITORIAL=previous
  }
})
