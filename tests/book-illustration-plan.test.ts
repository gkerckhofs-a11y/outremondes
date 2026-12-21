import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderToStaticMarkup} from 'react-dom/server'
import {books,type Book} from '../lib/catalogue'
import {BookBody} from '../ui/book-body'
import {bookIllustrationPlan,illustrationAsset,illustrationAssetKey} from '../lib/book-illustration-plan'
import {illustrationFor,illustrationForBookHeading} from '../lib/world-book-art'
import {endOfSection} from '../lib/rulebook'
import {volumeArt} from '../lib/editorial-art'

function render(book:Book,start:number|null=null,links:Parameters<typeof BookBody>[0]['readings']=new Map()){
  return renderToStaticMarkup(BookBody({book,chapter:start,until:start===null?book.body.length:endOfSection(book,start),url:(book.category==='monde'?'/bibliotheque/':'/regles/')+book.slug,reviewed:true,readings:links}))
}
function figures(html:string){
  return [...html.matchAll(/<figure class="world-fresco[^"]*"[^>]*><a href="([^"]+)"/g)].map(m=>m[1])
}
function href(scene:NonNullable<ReturnType<typeof illustrationFor>>){
  return scene.planet?'/atlas/'+scene.planet:illustrationAsset(scene)
}
test('Chaque livre intégral affiche exactement les scènes distinctes, sans répétition visuelle',async()=>{
  const prior=process.env.OUTRECIEL_V51_EDITORIAL
  process.env.OUTRECIEL_V51_EDITORIAL='1'
  try{
    for(const book of await books()){
      const actual=figures(render(book))
      const plan=bookIllustrationPlan(book,0,book.body.length)
      assert.equal(new Set(actual.map(illustrationAssetKey)).size,actual.length,book.slug)
      assert.deepEqual([...actual].sort(),[...plan.values()].map(x=>href(x.scene)).sort(),book.slug)
    }
  }finally{
    if(prior===undefined)delete process.env.OUTRECIEL_V51_EDITORIAL
    else process.env.OUTRECIEL_V51_EDITORIAL=prior
  }
})
test('Le Congrès de Solance et sa fresque d’origine restent dans leur chapitre historique',async()=>{
  const book=(await books()).find(b=>b.slug==='monde-1')!
  const plan=bookIllustrationPlan(book,0,book.body.length)
  const key='/art/fresques/congres-de-solance.webp'
  const chosen=plan.get(key)!
  assert.match(book.body[chosen.index][1],/^Le Congrès de Solance/)
  const earlier=book.body.findIndex(([k,t])=>k==='h'&&t==='II. Les siècles de l’Imperium')
  const earlierScene=illustrationFor(book.slug+'/'+book.body[earlier][1])!
  assert.equal(illustrationAsset(earlierScene),key)
  assert.ok(figures(render(book,earlier)).includes(key),'La scène reste disponible sur le chapitre seul')
  const link={group:'monde' as const,label:'Renvoi conservé',href:'/bibliotheque/monde-2'}
  assert.ok(render(book,null,new Map([[book.slug+'/'+book.body[earlier][1],[link]]])).includes('Renvoi conservé'))
})
test('Chaque rubrique du Livre du Monde conserve son illustration dans sa lecture isolée',async()=>{
  const prior=process.env.OUTRECIEL_V51_EDITORIAL
  process.env.OUTRECIEL_V51_EDITORIAL='1'
  try{
    for(const book of (await books()).filter(b=>b.category==='monde')){
      for(const [i,[kind,heading]] of book.body.entries()){
        if(kind!=='h')continue
        const scene=illustrationForBookHeading(book,i)
        assert.ok(scene,book.slug+'/'+heading)
        assert.deepEqual(figures(render(book,i)),[href(scene)],book.slug+'/p'+i)
      }
    }
  }finally{
    if(prior===undefined)delete process.env.OUTRECIEL_V51_EDITORIAL
    else process.env.OUTRECIEL_V51_EDITORIAL=prior
  }
})
test('Les variantes des couvertures correspondent à la même ressource, sans confondre deux sujets',async()=>{
  assert.equal(illustrationAssetKey('/art/fresques/congres-de-solance-lecture.webp'),'/art/fresques/congres-de-solance.webp')
  assert.equal(illustrationAssetKey('/art/fresques/congres-de-solance-vignette.webp'),'/art/fresques/congres-de-solance.webp')
  assert.notEqual(illustrationAssetKey('/art/metiers/negoce.webp'),illustrationAssetKey('/art/chroniques/negoce.webp'))
  const history=(await books()).find(b=>b.slug==='monde-1')!
  assert.ok(bookIllustrationPlan(history,0,history.body.length).has(illustrationAssetKey(volumeArt[history.slug].src)))
  const rules=(await books()).find(b=>b.slug==='regles-i')!
  assert.ok(!bookIllustrationPlan(rules,0,rules.body.length).has(illustrationAssetKey(volumeArt[rules.slug].src)))
})
