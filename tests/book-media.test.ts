import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToStaticMarkup} from 'react-dom/server'
import {BookIllustration} from '../ui/book-illustrations'
import {DucalPlate} from '../ui/imperial-armorial'
import {Codex} from '../ui/medical-codex'
import {Confins} from '../ui/confins'

test('Les formats visuels de lecture gardent un seul lien explicite vers leur vraie destination',()=>{
  const base={file:'example',width:1280,height:720,alt:'Une scène de lecture',caption:'Une fresque'}
  const full=renderToStaticMarkup(BookIllustration({passage:'monde-1/Exemple',scene:base}))
  assert.match(full,/book-media-fresco/)
  assert.match(full,/href="\/art\/fresques\/example\.webp"/)
  assert.match(full,/class="book-media-action" aria-hidden="true">Agrandir/)
  assert.equal((full.match(/class="book-media-link"/g)||[]).length,1)
  const portrait=renderToStaticMarkup(BookIllustration({passage:'monde-1/Exemple',scene:{...base,width:1086,height:1448}}))
  assert.match(portrait,/book-media-portrait/)
  assert.match(portrait,/14rem, 19rem/)
  const landscape=renderToStaticMarkup(BookIllustration({passage:'monde-5/Exemple',scene:{...base,planet:'meros',src:'/planche/paysage/meros'}}))
  assert.match(landscape,/book-media-landscape/)
  assert.match(landscape,/href="\/atlas\/meros"/)
  assert.match(landscape,/Voir dans l’Atlas/)
  const plate=renderToStaticMarkup(DucalPlate())
  assert.match(plate,/book-media-plate/)
  assert.match(plate,/href="\/bibliotheque\/armorial#maisons-ducales"/)
  assert.equal((plate.match(/href=/g)||[]).length,1)
})

test('Les annexes médicales et les portraits des Confins adoptent aussi le cadre de lecture',()=>{
  const codex=renderToStaticMarkup(Codex({query:'',doctor:false}))
  assert.equal((codex.match(/book-media-fresco/g)||[]).length,3)
  assert.ok(codex.includes('Le serment du Collège'))
  const captain=renderToStaticMarkup(Confins({slug:'main'}))
  assert.match(captain,/confins-portrait book-media book-media-portrait/)
  assert.match(captain,/href="\/art\/course\/capitaines\/main.webp"/)
  assert.match(captain,/href="\/art\/course\/flotte\/main.webp"/)
})
