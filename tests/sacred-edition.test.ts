import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { scriptures } from '../lib/scriptures'
import { sacredLines, sacredChapters, supplementaryLines, expandedScriptureSearchResults, sacredDisplayText, findSacredLines } from '../lib/sacred-edition'
import { Scriptures } from '../ui/scriptures'

test('Édition intégrale : 48 versets inchangés, 288 nouveaux versets, 48 lignes liturgiques',()=>{
  const prior=process.env.OUTRECIEL_SOUFFLE_INTEGRAL
  try{
    delete process.env.OUTRECIEL_SOUFFLE_INTEGRAL
    assert.equal(sacredLines().length,48)
    process.env.OUTRECIEL_SOUFFLE_INTEGRAL='1'
    const all=sacredLines()
    assert.equal(all.length,384)
    assert.equal(sacredChapters().length,42)
    assert.equal(new Set(all.map(v=>v.id)).size,384)
    assert.deepEqual(all.filter(v=>v.foundational).map(({foundational,...v})=>v),scriptures)
    assert.equal(supplementaryLines.filter(v=>v.tradition==='commun').length,48)
    assert.equal(supplementaryLines.filter(v=>v.tradition!=='commun').length,288)
    for(const id of ['naera','eren','ilyr']){
      assert.equal(all.filter(v=>v.tradition===id).length,112)
      assert.equal(sacredChapters().filter(c=>c.tradition===id).length,12)
    }
    assert.equal(sacredDisplayText(all[0]),'Ce qui t’est confié ne t’appartient pas tout entier.')
  }finally{if(prior===undefined)delete process.env.OUTRECIEL_SOUFFLE_INTEGRAL;else process.env.OUTRECIEL_SOUFFLE_INTEGRAL=prior}
})

test('Lecture par chapitre, livre intégral, recherche et impression : aucun lien sous les versets',()=>{
  const old=process.env.OUTRECIEL_V51_EDITORIAL,prior=process.env.OUTRECIEL_SOUFFLE_INTEGRAL
  try{
    process.env.OUTRECIEL_V51_EDITORIAL='1';process.env.OUTRECIEL_SOUFFLE_INTEGRAL='1'
    const all=renderToStaticMarkup(Scriptures({q:{}}))
    for(const id of ['naera-1-1','eren-4-4','ilyr-12-12','commun-6-8'])assert.ok(all.includes(`id="${id}"`))
    assert.doesNotMatch(all,/Copier le lien de citation|Lien de citation/)
    const page=renderToStaticMarkup(Scriptures({q:{tradition:'naera',chapitre:'naera-5'}}))
    assert.match(page,/id="naera-5-12"/)
    assert.doesNotMatch(page,/id="naera-6-1"/)
    assert.match(page,/rel="next"/)
    assert.match(page,/rel="prev"/)
    assert.equal(findSacredLines('', 'commun','commun-6').length,8)
    const hits=expandedScriptureSearchResults('ligne blanche')
    assert.ok(hits.some(h=>h.href.endsWith('#ilyr-5-4')))
    const print=renderToStaticMarkup(Scriptures({q:{impression:'1',q:'profaner',tradition:'ilyr'}}))
    assert.match(print,/id="naera-1-1"/)
    assert.match(print,/id="commun-6-8"/)
    assert.doesNotMatch(print,/name="q"|Copier le lien de citation|Lien de citation/)
    delete process.env.OUTRECIEL_SOUFFLE_INTEGRAL
    assert.ok(!expandedScriptureSearchResults('ligne blanche').some(h=>h.href.endsWith('#ilyr-5-4')))
  }finally{
    if(old===undefined)delete process.env.OUTRECIEL_V51_EDITORIAL;else process.env.OUTRECIEL_V51_EDITORIAL=old
    if(prior===undefined)delete process.env.OUTRECIEL_SOUFFLE_INTEGRAL;else process.env.OUTRECIEL_SOUFFLE_INTEGRAL=prior
  }
})
