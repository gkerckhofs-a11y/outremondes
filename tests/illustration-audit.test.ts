import {test} from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {assignmentScopes,auditScopes,compareReuses,fingerprint,imageSimilarity,repeatedAssignments,type Scope} from '../lib/illustration-audit'
import {illustrationAssetKey} from '../lib/book-illustration-plan'
import {books} from '../lib/catalogue'
import approved from '../data/iconographie-reemplois-historiques.json'

const a='/art/fresques/test.webp'
const b='/art/chroniques/autre-nom.webp'
test('Une miniature est la même scène ; le nouveau réemploi est signalé, même si le lecteur le masque',()=>{
  const existing:Scope[]=[{page:'/volume',assignments:[{ref:'Chapitre A',asset:a},{ref:'Chapitre B',asset:a}]}]
  const before=repeatedAssignments(existing)
  const after=repeatedAssignments([{page:'/volume',assignments:[...existing[0].assignments,{ref:'Chapitre C',asset:illustrationAssetKey('/art/fresques/test-vignette.webp')}]}])
  assert.equal(before.length,1)
  assert.equal(compareReuses(after,before).added.length,2)
  assert.equal(compareReuses([],before).obsolete.length,1)
})
test('Le même original sur deux pages indépendantes ne constitue pas un doublon de page',()=>{
  assert.deepEqual(repeatedAssignments([{page:'/volume-a',assignments:[{ref:'A',asset:a}]},{page:'/volume-b',assignments:[{ref:'B',asset:a}]}]),[])
})
test('Un chapeau identique à une miniature du catalogue ou une scène du corps est bien une paire',()=>{
  for(const heading of ['@chapeau','@couverture']){
    const pairs=repeatedAssignments([{page:'/livres',assignments:[{ref:heading,asset:a},{ref:'volume-1',asset:a}]}])
    assert.equal(pairs.length,1)
    assert.equal(pairs[0].first,heading)
  }
})
// Synthetic pixels for exercising the detector; no production art is altered.
async function sample(inverse=false){
  const pixels=Buffer.alloc(64*48*3)
  for(let y=0;y<48;y++)for(let x=0;x<64;x++){
    const i=(y*64+x)*3
    pixels[i]=inverse?255-x*4:x*4
    pixels[i+1]=y*5
    pixels[i+2]=inverse?240:30
  }
  return sharp(pixels,{raw:{width:64,height:48,channels:3}}).png().toBuffer()
}
test('Une copie renommée, redimensionnée ou réencodée est signalée ; une autre image ne l’est pas',async()=>{
  const original=await sample()
  const reencoded=await sharp(original).resize(128,96).webp({quality:85}).toBuffer()
  const other=await sample(true)
  const first=await fingerprint(original)
  assert.equal(imageSimilarity(first,await fingerprint(original)),'exacte')
  assert.equal(imageSimilarity(first,await fingerprint(reencoded)),'très proche')
  assert.equal(imageSimilarity(first,await fingerprint(other)),undefined)
  const result=await auditScopes([{page:'/volume',assignments:[{ref:'A',asset:a},{ref:'B',asset:b}]}],async src=>src===a?original:reencoded)
  assert.equal(result.duplicates.length,1)
  assert.equal(result.duplicates[0].second.ref,'B')
  const separated=await auditScopes([{page:'/volume-a',assignments:[{ref:'A',asset:a}]},{page:'/volume-b',assignments:[{ref:'B',asset:b}]}],async src=>src===a?original:reencoded)
  assert.equal(separated.duplicates.length,0)
})
test('Une image manquante ou corrompue est un échec et indique sa source',async()=>{
  const scope=[{page:'/volume',assignments:[{ref:'A',asset:a}]}]
  for(const loader of [async()=>{throw Error('ENOENT')},async()=>Buffer.from('not an image')]){
    await assert.rejects(auditScopes(scope,loader),/\/art\/fresques\/test\.webp/)
  }
})
test('L’inventaire historique exact correspond aux associations actuelles, y compris les chapeaux',async()=>{
  const prior=process.env.OUTRECIEL_V51_EDITORIAL
  process.env.OUTRECIEL_V51_EDITORIAL='1'
  try{
    const scopes=assignmentScopes(await books())
    assert.deepEqual(compareReuses(repeatedAssignments(scopes),approved),{added:[],obsolete:[]})
  }finally{if(prior===undefined)delete process.env.OUTRECIEL_V51_EDITORIAL;else process.env.OUTRECIEL_V51_EDITORIAL=prior}
})

test('Une miniature d’une autre scène est refusée même si le lien vers l’original est correct',async()=>{
  const original=await sample(),other=await sample(true)
  const result=await auditScopes([{page:'/volume',assignments:[{ref:'A',asset:a}]}],async src=>src===a?original:other,[{asset:a,variant:b,ref:'A'}])
  assert.deepEqual(result.mismatched,[{asset:a,variant:b,ref:'A'}])
})

test('Les marges transparentes différentes du blason et de sa miniature ne masquent pas leur identité',async()=>{
  const emblem=await sharp(await sample()).ensureAlpha().png().toBuffer()
  const margin={r:0,g:0,b:0,alpha:0}
  const large=await sharp(emblem).extend({top:4,bottom:4,left:5,right:5,background:margin}).png().toBuffer()
  const padded=await sharp(emblem).extend({top:12,bottom:20,left:22,right:3,background:margin}).webp({quality:90}).toBuffer()
  assert.equal(imageSimilarity(await fingerprint(large),await fingerprint(padded)),'très proche')
  assert.equal(imageSimilarity(await fingerprint(large),await fingerprint(await sample(true))),undefined)
})
